import { CheckCircle2, Clock, Download, Eye, Loader2, XCircle } from 'lucide-react'
import { formatRefundMoney, REFUND_PROCESSING_TIME, refundStatusLabel } from '@/lib/refunds/constants'
import { refundFileUrl } from '@/lib/refunds/upload-client'
import type { CustomerRefund } from '@/lib/refunds/types'

const STATUS_COPY: Record<string, string> = {
  refund_requested: `We received your request. Refunds are processed within ${REFUND_PROCESSING_TIME}.`,
  refund_processing: 'Your refund is being processed by our team.',
  refunded: 'Your refund has been sent. You can view the proof of payment below.',
  refund_rejected: 'Your refund request was not approved.',
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'refunded') return <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
  if (status === 'refund_rejected') return <XCircle className="size-4 text-destructive" aria-hidden="true" />
  if (status === 'refund_processing') return <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
  return <Clock className="size-4 text-primary" aria-hidden="true" />
}

export function OrderRefundStatus({ refund }: { refund: CustomerRefund }) {
  const rejected = refund.status === 'refund_rejected'
  return (
    <section
      aria-label="Refund status"
      className={`flex flex-col gap-2 rounded-xl border p-3 ${rejected ? 'border-destructive/30 bg-destructive/5' : 'border-primary/30 bg-primary/5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
          <StatusIcon status={refund.status} />
          {refundStatusLabel(refund.status)}
        </p>
        <span className="font-mono text-xs text-muted-foreground">{refund.reference}</span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {formatRefundMoney(refund.amount, refund.currency)} · {STATUS_COPY[refund.status] ?? ''}
      </p>
      {refund.customerMessage && (
        <p className="rounded-lg bg-background px-3 py-2 text-xs leading-relaxed text-foreground">
          <span className="font-semibold">Message from our team: </span>
          {refund.customerMessage}
        </p>
      )}
      {refund.status === 'refunded' && refund.proofOfRefund && (
        <div className="flex flex-wrap gap-2">
          <a
            href={refundFileUrl(refund.proofOfRefund.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground hover:border-primary"
          >
            <Eye className="size-3" aria-hidden="true" />
            View proof of refund
          </a>
          <a
            href={refundFileUrl(refund.proofOfRefund.id, true)}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground hover:border-primary"
          >
            <Download className="size-3" aria-hidden="true" />
            Download
          </a>
        </div>
      )}
    </section>
  )
}
