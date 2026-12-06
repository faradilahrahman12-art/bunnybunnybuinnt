import Link from 'next/link'
import { formatRefundMoney, REFUND_PROCESSING_TIME, refundStatusLabel } from '@/lib/refunds/constants'
import type { SubmittedRefund } from '@/lib/refunds/types'

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={`text-right text-sm ${strong ? 'font-extrabold text-primary' : 'font-semibold text-foreground'}`}>{value}</dd>
    </div>
  )
}

export function RefundSuccess({ refund }: { refund: SubmittedRefund }) {
  const submitted = new Date(refund.createdAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })

  return (
    <section aria-labelledby="refund-success-title" className="flex w-full max-w-lg flex-col items-center gap-6 pt-4">
      <div className="refund-pop flex size-24 items-center justify-center rounded-full bg-primary shadow-xl shadow-primary/30">
        <svg viewBox="0 0 32 32" className="size-12" fill="none" aria-hidden="true">
          <path d="M8 16.5 13.5 22 24 10.5" className="refund-check stroke-primary-foreground" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      <div className="refund-rise flex flex-col items-center gap-2 text-center">
        <h1 id="refund-success-title" className="text-balance text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
          Refund Request Submitted
        </h1>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          Your refund request has been received and is now being reviewed by the BunnyTicket team. Refunds are processed within{' '}
          {REFUND_PROCESSING_TIME}.
        </p>
      </div>

      {/* Ticket-stub receipt */}
      <div className="refund-rise relative w-full overflow-hidden rounded-3xl border border-border bg-card shadow-xl shadow-primary/10" style={{ animationDelay: '120ms' }}>
        <div className="flex flex-col items-center gap-1 bg-accent/70 px-5 py-5">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Refund Reference</span>
          <span className="font-mono text-2xl font-extrabold tracking-wider text-primary">{refund.reference}</span>
        </div>
        <div className="relative flex items-center" aria-hidden="true">
          <span className="absolute -left-3 size-6 rounded-full border border-border bg-background" />
          <span className="mx-5 w-full border-t-2 border-dashed border-border" />
          <span className="absolute -right-3 size-6 rounded-full border border-border bg-background" />
        </div>
        <dl className="flex flex-col divide-y divide-border px-5 py-2">
          <Row label="Order ID" value={refund.orderReference} />
          <Row label="Refund Amount" value={formatRefundMoney(refund.amount, refund.currency)} strong />
          <Row label="Submitted" value={submitted} />
          <Row label="Status" value={refundStatusLabel(refund.status)} />
          <Row label="Processing Time" value={REFUND_PROCESSING_TIME} />
        </dl>
      </div>

      <Link
        href="/orders"
        className="refund-rise flex h-13 w-full items-center justify-center rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        style={{ animationDelay: '220ms' }}
      >
        Go to My Dashboard
      </Link>
    </section>
  )
}
