export const REFUND_STATUSES = [
  { value: 'refund_requested', label: 'Refund Requested' },
  { value: 'refund_processing', label: 'Refund Processing' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'refund_rejected', label: 'Refund Rejected' },
] as const

export type RefundStatus = (typeof REFUND_STATUSES)[number]['value']

export const ACTIVE_REFUND_STATUSES: RefundStatus[] = ['refund_requested', 'refund_processing']

export function refundStatusLabel(status: string) {
  return REFUND_STATUSES.find((s) => s.value === status)?.label ?? status
}

export function isRefundStatus(value: string): value is RefundStatus {
  return REFUND_STATUSES.some((s) => s.value === value)
}

export const REFUND_PROCESSING_TIME = '1–7 Banking Days'

export const REFUND_MAX_FILE_BYTES = 10 * 1024 * 1024
export const REFUND_UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024
export const REFUND_ALLOWED_MIME = ['image/jpeg', 'image/png', 'application/pdf'] as const
export const REFUND_ACCEPT_ATTR = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf'

export function formatRefundMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-PH', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}
