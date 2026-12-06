'use client'

import { useRef, useState } from 'react'
import { Download, Eye, FileText, Loader2, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { updateRefundStatus } from '@/app/actions/refunds'
import { formatRefundMoney, REFUND_ACCEPT_ATTR, REFUND_STATUSES, refundStatusLabel } from '@/lib/refunds/constants'
import { refundFileUrl, uploadRefundFile, validateRefundFile } from '@/lib/refunds/upload-client'
import type { AdminRefund, RefundFileRef } from '@/lib/refunds/types'
import { RefundStatusBadge } from '@/components/admin/refund-status-badge'

function formatDate(value: string) {
  return new Date(value).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={`break-words text-sm font-semibold text-foreground ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  )
}

function FileLinks({ file }: { file: RefundFileRef }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background p-2">
      <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-xs font-medium">{file.name}</span>
      <Button variant="outline" size="sm" className="gap-1 text-xs" render={<a href={refundFileUrl(file.id)} target="_blank" rel="noopener noreferrer" />}>
        <Eye className="size-3" aria-hidden="true" />
        View
      </Button>
      <Button variant="outline" size="sm" className="gap-1 text-xs" render={<a href={refundFileUrl(file.id, true)} />}>
        <Download className="size-3" aria-hidden="true" />
        Download
      </Button>
    </div>
  )
}

export function RefundDetails({ refund, onUpdated }: { refund: AdminRefund; onUpdated: (refund: AdminRefund) => void }) {
  const [status, setStatus] = useState(refund.status)
  const [adminNotes, setAdminNotes] = useState(refund.adminNotes ?? '')
  const [customerMessage, setCustomerMessage] = useState(refund.customerMessage ?? '')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const id = `refund-${refund.id}`

  async function save() {
    if (status === 'refund_rejected' && !customerMessage.trim()) {
      toast.error('Add a message explaining why the refund was rejected.')
      return
    }
    setSaving(true)
    try {
      let proofRefundFileId: string | null = null
      if (proofFile) {
        proofRefundFileId = await uploadRefundFile(proofFile, { kind: 'refund_proof', refundId: refund.id }, setProgress)
      }
      const result = await updateRefundStatus({ refundId: refund.id, status, adminNotes, customerMessage, proofRefundFileId })
      if ('error' in result) {
        toast.error(result.error)
        return
      }
      setProofFile(null)
      onUpdated(result.refund)
      toast.success('Refund status saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the refund status.')
    } finally {
      setSaving(false)
      setProgress(null)
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="mt-4 flex flex-col gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${id}-title`} className="text-sm font-extrabold text-foreground">
          Refund Details
        </h3>
        <RefundStatusBadge status={refund.status} />
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Detail label="Refund Reference ID" value={refund.reference} mono />
        <Detail label="Original Order ID" value={refund.orderReference} mono />
        <Detail label="Customer Name" value={refund.customerName || '—'} />
        <Detail label="Customer Email" value={refund.customerEmail || '—'} />
        <Detail label="Event Name" value={refund.eventTitle} />
        <Detail
          label="Original Order Amount"
          value={refund.originalAmount !== null ? formatRefundMoney(refund.originalAmount, refund.currency) : '—'}
        />
        <Detail label="Requested Refund Amount" value={formatRefundMoney(refund.amount, refund.currency)} />
        <Detail label="Bank Name" value={refund.bankName ?? '—'} />
        <Detail label="Account Number" value={refund.accountNumber} mono />
        <Detail label="Account Name" value={refund.accountName} />
        <Detail label="Submitted" value={formatDate(refund.createdAt)} />
        <Detail label="Current Refund Status" value={refundStatusLabel(refund.status)} />
        <Detail label="Verified Via" value={refund.verificationMethod === 'account' ? 'Signed-in account' : 'Email code'} />
      </dl>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-bold text-foreground">Proof of Payment</p>
        {refund.proofOfPayment ? <FileLinks file={refund.proofOfPayment} /> : <p className="text-xs text-muted-foreground">No file uploaded.</p>}
      </div>

      {refund.proofOfRefund && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-bold text-foreground">Proof of Refund (visible to customer)</p>
          <FileLinks file={refund.proofOfRefund} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 md:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
          Refund Status
          <select
            value={status}
            disabled={saving}
            onChange={(event) => setStatus(event.target.value)}
            className="h-10 rounded-lg border border-border bg-background px-2 text-sm font-medium text-foreground outline-none focus:ring-2 focus:ring-primary/30"
          >
            {REFUND_STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-foreground">Proof of Refund Payment</span>
          <input
            ref={inputRef}
            type="file"
            accept={REFUND_ACCEPT_ATTR}
            className="sr-only"
            aria-label="Upload proof of refund payment"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              const problem = validateRefundFile(file)
              if (problem) toast.error(problem)
              else setProofFile(file)
            }}
          />
          {proofFile ? (
            <div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-2">
              <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-xs font-medium">{proofFile.name}</span>
              <button type="button" disabled={saving} onClick={() => setProofFile(null)} aria-label="Remove selected file" className="text-muted-foreground hover:text-destructive">
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <Button type="button" variant="outline" disabled={saving} onClick={() => inputRef.current?.click()} className="h-10 gap-1.5 text-xs">
              <Upload className="size-3.5" aria-hidden="true" />
              {refund.proofOfRefund ? 'Replace proof of refund' : 'Upload proof of refund'}
            </Button>
          )}
        </div>

        <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground md:col-span-2">
          <span>
            Message to Customer <span className="font-normal text-muted-foreground">(optional, required when rejecting)</span>
          </span>
          <textarea
            value={customerMessage}
            disabled={saving}
            onChange={(event) => setCustomerMessage(event.target.value.slice(0, 2000))}
            rows={2}
            placeholder="Shown on the customer's dashboard"
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal leading-relaxed text-foreground outline-none focus:ring-2 focus:ring-primary/30"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground md:col-span-2">
          <span>
            Internal Admin Notes <span className="font-normal text-muted-foreground">(never shown to the customer)</span>
          </span>
          <textarea
            value={adminNotes}
            disabled={saving}
            onChange={(event) => setAdminNotes(event.target.value.slice(0, 4000))}
            rows={2}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal leading-relaxed text-foreground outline-none focus:ring-2 focus:ring-primary/30"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {refund.history.length > 0 ? (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer font-semibold text-foreground">Status history ({refund.history.length})</summary>
            <ol className="mt-2 flex flex-col gap-1">
              {refund.history.map((entry, index) => (
                <li key={index}>
                  {formatDate(entry.createdAt)} · {entry.actor}:{' '}
                  {entry.fromStatus ? `${refundStatusLabel(entry.fromStatus)} → ` : ''}
                  {refundStatusLabel(entry.toStatus)}
                  {entry.note ? ` (${entry.note})` : ''}
                </li>
              ))}
            </ol>
          </details>
        ) : (
          <span />
        )}
        <Button type="button" onClick={save} disabled={saving} className="gap-1.5">
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {saving && progress !== null && progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : 'Save Refund Status'}
        </Button>
      </div>
    </section>
  )
}
