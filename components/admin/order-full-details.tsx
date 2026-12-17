'use client'

import { useState, useTransition } from 'react'
import { CalendarDays, Copy, CreditCard, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react'
import { toast } from 'sonner'
import { revealOrderPassword, type TrackedOrder } from '@/app/actions/orders'
import { pesos } from '@/components/submit/types'
import { serviceTypeLabel } from '@/lib/service-type'

const DELIVERY_LABELS: Record<string, string> = {
  flexible: 'Flexible',
  change_account_details: 'Change Account Details',
  enter_together: 'Enter Together at Venue',
  wristband_transfer: 'Wristband Transfer',
  eticket_transfer: 'E-Ticket Transfer',
}

function deliveryLabel(value: string | null) {
  if (!value) return null
  return DELIVERY_LABELS[value] ?? value
}

function formatTimestamp(value: string | null) {
  if (!value) return null
  return new Date(value).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })
}

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} copied`)
  } catch {
    toast.error('Could not copy to clipboard')
  }
}

export function OrderFullDetails({ order }: { order: TrackedOrder }) {
  const isResale = order.serviceType === 'resale'
  const memberships = order.memberships.filter((m) => m.trim().length > 0)
  const editedAt = formatTimestamp(order.editedAt)

  return (
    <div className="mt-4 grid gap-3 rounded-xl border border-border bg-muted/30 p-3 md:grid-cols-2">
      <Section icon={<CalendarDays className="size-4 text-primary" aria-hidden="true" />} title="Event & Tickets">
        <Row label="Event" value={order.eventTitle} />
        {order.eventId !== null && <Row label="Event ID" value={String(order.eventId)} />}
        <Row label="Service" value={serviceTypeLabel(order.serviceType)} />
        {order.serviceTier && (
          <Row label="Service option" value={order.serviceTier === 'premium_bots' ? 'Premium Service (Bots)' : 'Manual Service'} />
        )}
        {order.country && <Row label="Country" value={order.country} />}
        <Row label="Date(s)" value={order.dates.length ? order.dates.join(', ') : '—'} />
        <Row label="Qty per date" value={String(order.quantityPerDate)} />
        {order.dates.map((date) => {
          const sel = order.sections[date]
          if (!sel) return null
          const sections = sel.priority ? (sel.backup ? `${sel.priority} · backup: ${sel.backup}` : sel.priority) : 'No sections'
          return <Row key={date} label={`${date} · ${sel.quantity ?? order.quantityPerDate} qty`} value={sections} />
        })}
        {deliveryLabel(order.deliveryMethod) && <Row label="Delivery" value={deliveryLabel(order.deliveryMethod)!} />}
        {deliveryLabel(order.priorityDeliveryMethod) && (
          <Row label="Priority delivery" value={deliveryLabel(order.priorityDeliveryMethod)!} />
        )}
        {deliveryLabel(order.actualDeliveryMethod) && (
          <Row label="Final delivery" value={deliveryLabel(order.actualDeliveryMethod)!} />
        )}
        <Row label="Total" value={order.totalAmount !== null ? pesos(order.totalAmount) : 'To be quoted'} highlight />
        {editedAt && <Row label="Last edited by customer" value={editedAt} />}
      </Section>

      <Section
        icon={<User className="size-4 text-primary" aria-hidden="true" />}
        title={isResale ? 'Contact Information' : 'Account Holder'}
      >
        <Row label="Full name" value={order.holderName || '—'} copyable />
        {!isResale && <Row label="Date of birth" value={order.holderDob || '—'} copyable />}
        <Row label="Email" value={order.accountEmail || '—'} copyable />
        <Row label="Contact number" value={order.contactNumber || '—'} copyable />
        <Row label="Telegram" value={order.telegram || '—'} copyable />
        <Row label="Instagram" value={order.instagram || '—'} copyable />
      </Section>

      {!isResale && (
        <Section icon={<Lock className="size-4 text-primary" aria-hidden="true" />} title="Ticketing Account">
          <Row label="Login email" value={order.accountEmail || '—'} copyable />
          <PasswordRow reference={order.reference} hasPassword={order.hasPassword} />
          <Row label="Membership(s)" value={memberships.length ? memberships.join(', ') : '—'} />
        </Section>
      )}

      <Section icon={<CreditCard className="size-4 text-primary" aria-hidden="true" />} title="Payment">
        <Row label="Method" value={order.paymentMethod || 'QRPH'} />
        <Row label="Merchant" value={order.paymentMerchant || '—'} />
        <Row label="Reference no." value={order.paymentReference || 'Not provided'} copyable />
        <Row label="Date paid" value={order.datePaid || '—'} />
        <Row label="Time paid" value={order.timePaid || '—'} />
        <Row label="Amount sent" value={order.amountSent !== null ? pesos(order.amountSent) : '—'} highlight />
        {order.amountSent !== null && order.totalAmount !== null && order.amountSent !== order.totalAmount && (
          <p className="rounded-lg bg-destructive/10 px-2 py-1 text-xs font-semibold text-destructive">
            Amount sent differs from order total by {pesos(Math.abs(order.totalAmount - order.amountSent))}
          </p>
        )}
        <div className="mt-2">
          <p className="text-xs font-medium text-muted-foreground">
            Proof of payment ({order.screenshots.length})
          </p>
          {order.screenshots.length > 0 ? (
            <div className="mt-2 grid grid-cols-3 gap-2">
              {order.screenshots.map((src, i) => (
                <a
                  key={i}
                  href={src}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src || '/placeholder.svg'}
                    alt={`Proof of payment ${i + 1} for ${order.reference}`}
                    className="size-full object-cover transition-transform group-hover:scale-105"
                  />
                </a>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-sm">No screenshots uploaded</p>
          )}
        </div>
      </Section>
    </div>
  )
}

function PasswordRow({ reference, hasPassword }: { reference: string; hasPassword: boolean }) {
  const [password, setPassword] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)
  const [pending, startTransition] = useTransition()

  if (!hasPassword) return <Row label="Password" value="—" />

  function toggle() {
    if (password !== null) {
      setVisible((v) => !v)
      return
    }
    startTransition(async () => {
      const res = await revealOrderPassword(reference)
      if (res.error || res.password === undefined) {
        toast.error(res.error ?? 'Could not load password')
        return
      }
      setPassword(res.password)
      setVisible(true)
    })
  }

  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <dt className="text-muted-foreground">Password</dt>
      <dd className="flex items-center gap-1.5 font-medium">
        <span className="break-all font-mono">{visible && password !== null ? password : '••••••••'}</span>
        <button
          type="button"
          onClick={toggle}
          disabled={pending}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          {pending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : visible ? (
            <EyeOff className="size-3.5" />
          ) : (
            <Eye className="size-3.5" />
          )}
        </button>
        {visible && password && (
          <button
            type="button"
            onClick={() => copyText(password, 'Password')}
            aria-label="Copy password"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Copy className="size-3.5" />
          </button>
        )}
      </dd>
    </div>
  )
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        {icon}
        {title}
      </h3>
      <dl className="mt-3 flex flex-col gap-1.5">{children}</dl>
    </section>
  )
}

function Row({
  label,
  value,
  highlight,
  copyable,
}: {
  label: string
  value: string
  highlight?: boolean
  copyable?: boolean
}) {
  const canCopy = copyable && value !== '—' && value !== 'Not provided'
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={`flex min-w-0 items-center gap-1 text-right font-medium ${highlight ? 'font-bold text-primary' : ''}`}
      >
        <span className="break-words">{value}</span>
        {canCopy && (
          <button
            type="button"
            onClick={() => copyText(value, label)}
            aria-label={`Copy ${label}`}
            className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Copy className="size-3" />
          </button>
        )}
      </dd>
    </div>
  )
}
