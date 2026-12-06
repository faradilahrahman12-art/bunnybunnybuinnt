import { pool } from '@/lib/db'
import { isAdmin } from '@/lib/admin-auth'
import { getCustomerSession } from '@/lib/customer-session'
import { isUserBlocked } from '@/lib/user-block'
import { ensureRefundTables } from '@/lib/refunds/server'

export const runtime = 'nodejs'

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(id)) return notFound()
  await ensureRefundTables()

  let allowed = await isAdmin()
  if (!allowed) {
    const session = await getCustomerSession()
    const userId = session?.user?.id
    if (!userId || (await isUserBlocked(userId))) return notFound()
    const { rowCount } = await pool.query(
      `SELECT 1 FROM refund_files f
       JOIN refund_requests r ON r.proof_payment_file_id = f.id OR r.proof_refund_file_id = f.id
       JOIN orders o ON o.id = r.order_id
       WHERE f.public_id = $1 AND o.user_id = $2 LIMIT 1`,
      [id, userId],
    )
    allowed = (rowCount ?? 0) > 0
  }
  if (!allowed) return notFound()

  const { rows } = await pool.query<{ data: Buffer; mime_type: string; file_name: string }>(
    'SELECT data, mime_type, file_name FROM refund_files WHERE public_id = $1 AND complete LIMIT 1',
    [id],
  )
  const file = rows[0]
  if (!file) return notFound()

  const download = new URL(req.url).searchParams.get('download') === '1'
  return new Response(new Uint8Array(file.data), {
    headers: {
      'Content-Type': file.mime_type,
      'Content-Length': String(file.data.length),
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
