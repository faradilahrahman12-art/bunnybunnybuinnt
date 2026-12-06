import { REFUND_ALLOWED_MIME, REFUND_MAX_FILE_BYTES, REFUND_UPLOAD_CHUNK_BYTES } from '@/lib/refunds/constants'

export function validateRefundFile(file: File): string | null {
  const type = file.type === 'image/jpg' ? 'image/jpeg' : file.type
  if (!(REFUND_ALLOWED_MIME as readonly string[]).includes(type)) return 'Only JPG, PNG, or PDF files are accepted.'
  if (file.size > REFUND_MAX_FILE_BYTES) return 'Files must be 10 MB or smaller.'
  if (file.size === 0) return 'This file is empty.'
  return null
}

/** Uploads in ≤3 MB chunks so large PDFs fit under serverless request-size limits. */
export async function uploadRefundFile(
  file: File,
  auth: { kind: 'payment_proof'; token: string } | { kind: 'refund_proof'; refundId: number },
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const type = file.type === 'image/jpg' ? 'image/jpeg' : file.type
  let uploadId: string | null = null
  let offset = 0
  onProgress?.(0)

  while (offset < file.size) {
    const chunk = file.slice(offset, offset + REFUND_UPLOAD_CHUNK_BYTES)
    const headers: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
      'x-refund-kind': auth.kind,
      'x-chunk-offset': String(offset),
      'x-file-size': String(file.size),
      'x-file-type': type,
      'x-file-name': encodeURIComponent(file.name),
    }
    if (auth.kind === 'payment_proof') headers['x-refund-token'] = auth.token
    else headers['x-refund-id'] = String(auth.refundId)
    if (uploadId) headers['x-upload-id'] = uploadId

    const res = await fetch('/api/refund-files', { method: 'POST', headers, body: chunk })
    const data = (await res.json().catch(() => ({}))) as { uploadId?: string; error?: string }
    if (!res.ok || !data.uploadId) throw new Error(data.error || 'Upload failed. Please try again.')
    uploadId = data.uploadId
    offset += chunk.size
    onProgress?.(offset / file.size)
  }

  if (!uploadId) throw new Error('Upload failed. Please try again.')
  return uploadId
}

export function refundFileUrl(id: string, download = false) {
  return `/api/refund-files/${encodeURIComponent(id)}${download ? '?download=1' : ''}`
}
