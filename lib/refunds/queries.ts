import 'server-only'

import type { PoolClient } from 'pg'
import { pool } from '@/lib/db'
import { ensureRefundTables, originalOrderAmount } from '@/lib/refunds/server'
import type { AdminRefund, CustomerRefund, RefundHistoryEntry } from '@/lib/refunds/types'

type Queryable = Pick<PoolClient, 'query'>

const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null)

/** Amount already committed to refunds (open or paid out); rejected requests don't count. */
export async function committedRefundTotal(db: Queryable, orderId: number) {
  const { rows } = await db.query<{ total: string }>(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM refund_requests
     WHERE order_id = $1 AND status IN ('refund_requested', 'refund_processing', 'refunded')`,
    [orderId],
  )
  return Number(rows[0].total)
}

export async function activeRefundReference(db: Queryable, orderId: number) {
  const { rows } = await db.query<{ reference: string }>(
    `SELECT reference FROM refund_requests
     WHERE order_id = $1 AND status IN ('refund_requested', 'refund_processing') LIMIT 1`,
    [orderId],
  )
  return rows[0]?.reference ?? null
}

type AdminRow = {
  id: number
  reference: string
  order_reference: string
  event_title: string
  holder_name: string
  account_email: string
  user_name: string | null
  user_email: string | null
  amount_sent: string | null
  total_amount: string | null
  amount: string
  currency: string
  account_number: string
  account_name: string
  bank_name: string | null
  pf_id: string | null
  pf_name: string | null
  pf_mime: string | null
  rf_id: string | null
  rf_name: string | null
  rf_mime: string | null
  status: string
  admin_notes: string | null
  customer_message: string | null
  verification_method: string
  created_at: Date
  updated_at: Date
  refunded_at: Date | null
}

export async function selectAdminRefunds(refundId?: number): Promise<AdminRefund[]> {
  await ensureRefundTables()
  const { rows } = await pool.query<AdminRow>(
    `SELECT r.id, r.reference, o.reference AS order_reference, o.event_title, o.holder_name, o.account_email,
            u.name AS user_name, u.email AS user_email, o.amount_sent, o.total_amount,
            r.amount, r.currency, r.account_number, r.account_name, r.bank_name,
            pf.public_id AS pf_id, pf.file_name AS pf_name, pf.mime_type AS pf_mime,
            rf.public_id AS rf_id, rf.file_name AS rf_name, rf.mime_type AS rf_mime,
            r.status, r.admin_notes, r.customer_message, r.verification_method,
            r.created_at, r.updated_at, r.refunded_at
     FROM refund_requests r
     JOIN orders o ON o.id = r.order_id
     LEFT JOIN public."user" u ON u.id = o.user_id
     LEFT JOIN refund_files pf ON pf.id = r.proof_payment_file_id
     LEFT JOIN refund_files rf ON rf.id = r.proof_refund_file_id
     ${refundId ? 'WHERE r.id = $1' : ''}
     ORDER BY r.created_at DESC`,
    refundId ? [refundId] : [],
  )
  if (rows.length === 0) return []

  const history = await pool.query<{
    refund_id: number
    from_status: string | null
    to_status: string
    actor: string
    note: string | null
    created_at: Date
  }>(
    `SELECT refund_id, from_status, to_status, actor, note, created_at
     FROM refund_status_history WHERE refund_id = ANY($1::int[]) ORDER BY created_at ASC`,
    [rows.map((r) => r.id)],
  )
  const historyById = new Map<number, RefundHistoryEntry[]>()
  for (const h of history.rows) {
    const list = historyById.get(h.refund_id) ?? []
    list.push({ fromStatus: h.from_status, toStatus: h.to_status, actor: h.actor, note: h.note, createdAt: iso(h.created_at)! })
    historyById.set(h.refund_id, list)
  }

  return rows.map((r) => ({
    id: r.id,
    reference: r.reference,
    orderReference: r.order_reference,
    customerName: r.user_name || r.holder_name,
    customerEmail: r.user_email || r.account_email,
    eventTitle: r.event_title,
    originalAmount: originalOrderAmount(r),
    amount: Number(r.amount),
    currency: r.currency,
    accountNumber: r.account_number,
    accountName: r.account_name,
    bankName: r.bank_name,
    proofOfPayment: r.pf_id ? { id: r.pf_id, name: r.pf_name ?? 'proof', mimeType: r.pf_mime ?? '' } : null,
    proofOfRefund: r.rf_id ? { id: r.rf_id, name: r.rf_name ?? 'proof', mimeType: r.rf_mime ?? '' } : null,
    status: r.status,
    adminNotes: r.admin_notes,
    customerMessage: r.customer_message,
    verificationMethod: r.verification_method,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
    refundedAt: iso(r.refunded_at),
    history: historyById.get(r.id) ?? [],
  }))
}

/** Latest refund per order, only for orders owned by this customer. Never exposes bank details. */
export async function selectCustomerRefunds(userId: string): Promise<Map<string, CustomerRefund>> {
  await ensureRefundTables()
  const { rows } = await pool.query<{
    reference: string
    order_reference: string
    amount: string
    currency: string
    status: string
    created_at: Date
    updated_at: Date
    refunded_at: Date | null
    customer_message: string | null
    rf_id: string | null
    rf_name: string | null
    rf_mime: string | null
  }>(
    `SELECT DISTINCT ON (r.order_id)
            r.reference, o.reference AS order_reference, r.amount, r.currency, r.status,
            r.created_at, r.updated_at, r.refunded_at, r.customer_message,
            rf.public_id AS rf_id, rf.file_name AS rf_name, rf.mime_type AS rf_mime
     FROM refund_requests r
     JOIN orders o ON o.id = r.order_id
     LEFT JOIN refund_files rf ON rf.id = r.proof_refund_file_id
     WHERE o.user_id = $1
     ORDER BY r.order_id, r.created_at DESC`,
    [userId],
  )
  return new Map(
    rows.map((r) => [
      r.order_reference,
      {
        reference: r.reference,
        orderReference: r.order_reference,
        amount: Number(r.amount),
        currency: r.currency,
        status: r.status,
        createdAt: iso(r.created_at)!,
        updatedAt: iso(r.updated_at)!,
        refundedAt: iso(r.refunded_at),
        customerMessage: r.customer_message,
        proofOfRefund: r.rf_id ? { id: r.rf_id, name: r.rf_name ?? 'proof', mimeType: r.rf_mime ?? '' } : null,
      },
    ]),
  )
}
