import { pool } from '@/lib/db'
import { getAdminAccount } from '@/lib/admin-auth'
import { REFUND_ALLOWED_MIME, REFUND_MAX_FILE_BYTES, REFUND_UPLOAD_CHUNK_BYTES } from '@/lib/refunds/constants'
import {
  clientFingerprint,
  consumeRateLimit,
  ensureRefundTables,
  findValidVerification,
  randomToken,
  sniffMime,
} from '@/lib/refunds/server'

export const runtime = 'nodejs'

const MAX_FILES_PER_VERIFICATION = 10

function fail(message: string, status = 400) {
  return Response.json({ error: message }, { status })
}

function cleanFileName(raw: string | null) {
  let name = 'upload'
  try {
    name = decodeURIComponent(raw ?? '') || 'upload'
  } catch {}
  return name.replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 120)
}

type Owner =
  | { kind: 'payment_proof'; orderId: number; verificationId: number; uploadedBy: 'customer' }
  | { kind: 'refund_proof'; orderId: number; verificationId: null; uploadedBy: string }

async function resolveOwner(req: Request): Promise<Owner | Response> {
  const kind = req.headers.get('x-refund-kind')
  if (kind === 'payment_proof') {
    const verification = await findValidVerification(req.headers.get('x-refund-token') ?? '')
    if (!verification) return fail('Your Order ID verification has expired. Please verify again.', 401)
    return { kind, orderId: verification.orderId, verificationId: verification.id, uploadedBy: 'customer' }
  }
  if (kind === 'refund_proof') {
    const account = await getAdminAccount()
    if (!account) return fail('Unauthorized', 401)
    const refundId = Number(req.headers.get('x-refund-id'))
    if (!Number.isInteger(refundId) || refundId <= 0) return fail('Invalid refund.')
    const { rows } = await pool.query<{ order_id: number }>('SELECT order_id FROM refund_requests WHERE id = $1', [refundId])
    if (!rows[0]) return fail('Refund not found.', 404)
    return { kind, orderId: rows[0].order_id, verificationId: null, uploadedBy: account.username }
  }
  return fail('Invalid upload type.')
}

export async function POST(req: Request) {
  await ensureRefundTables()

  if (!(await consumeRateLimit(`upload:${await clientFingerprint()}`, 60, 10 * 60))) {
    return fail('Too many uploads. Please wait a few minutes and try again.', 429)
  }

  const owner = await resolveOwner(req)
  if (owner instanceof Response) return owner

  const bytes = new Uint8Array(await req.arrayBuffer())
  if (bytes.length === 0 || bytes.length > REFUND_UPLOAD_CHUNK_BYTES) return fail('Invalid upload chunk.', 413)

  const offset = Number(req.headers.get('x-chunk-offset') ?? '0')
  const uploadId = req.headers.get('x-upload-id')

  if (!uploadId) {
    if (offset !== 0) return fail('Upload must start at the beginning of the file.')
    const size = Number(req.headers.get('x-file-size'))
    if (!Number.isInteger(size) || size <= 0) return fail('Invalid file.')
    if (size > REFUND_MAX_FILE_BYTES) return fail('Files must be 10 MB or smaller.', 413)
    if (bytes.length > size) return fail('Invalid upload chunk.')

    const declared = req.headers.get('x-file-type') ?? ''
    const sniffed = sniffMime(bytes)
    if (!sniffed || !(REFUND_ALLOWED_MIME as readonly string[]).includes(declared) || sniffed !== declared) {
      return fail('Only JPG, PNG, or PDF files are accepted.', 415)
    }

    if (owner.verificationId !== null) {
      const { rows } = await pool.query<{ n: string }>(
        'SELECT count(*) AS n FROM refund_files WHERE verification_id = $1',
        [owner.verificationId],
      )
      if (Number(rows[0].n) >= MAX_FILES_PER_VERIFICATION) return fail('Too many uploads for this request.', 429)
    }

    const publicId = randomToken()
    await pool.query(
      `INSERT INTO refund_files
         (public_id, kind, order_id, verification_id, uploaded_by, file_name, mime_type, size_bytes, received_bytes, data, complete)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [publicId, owner.kind, owner.orderId, owner.verificationId, owner.uploadedBy, cleanFileName(req.headers.get('x-file-name')),
        sniffed, size, bytes.length, Buffer.from(bytes), bytes.length === size],
    )
    return Response.json({ uploadId: publicId, complete: bytes.length === size })
  }

  if (!Number.isInteger(offset) || offset <= 0) return fail('Invalid chunk offset.')
  const { rows } = await pool.query<{ complete: boolean }>(
    `UPDATE refund_files SET
       data = data || $1,
       received_bytes = received_bytes + $2,
       complete = (received_bytes + $2 = size_bytes)
     WHERE public_id = $3 AND kind = $4 AND order_id = $5
       AND verification_id IS NOT DISTINCT FROM $6
       AND NOT complete AND received_bytes = $7 AND received_bytes + $2 <= size_bytes
     RETURNING complete`,
    [Buffer.from(bytes), bytes.length, uploadId, owner.kind, owner.orderId, owner.verificationId, offset],
  )
  if (!rows[0]) return fail('Upload could not be continued. Please choose the file again.', 409)
  return Response.json({ uploadId, complete: rows[0].complete })
}
