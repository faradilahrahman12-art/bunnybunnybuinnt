import { refundStatusLabel } from '@/lib/refunds/constants'

const TONES: Record<string, string> = {
  refund_requested: 'border-primary/40 bg-primary/10 text-primary',
  refund_processing: 'border-primary bg-primary text-primary-foreground',
  refunded: 'border-border bg-muted text-foreground',
  refund_rejected: 'border-destructive/40 bg-destructive/10 text-destructive',
}

export function RefundStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${TONES[status] ?? TONES.refund_requested}`}>
      {refundStatusLabel(status)}
    </span>
  )
}
