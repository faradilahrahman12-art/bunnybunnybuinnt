'use server'

import { pool } from '@/lib/db'
import { getAdminAccount } from '@/lib/admin-auth'
import { getCustomerSession } from '@/lib/customer-session'
import { isUserBlocked } from '@/lib/user-block'
import { sendEmail } from '@/lib/send-email'
import { isRefundStatus, formatRefundMoney } from '@/lib/refunds/constants'
import {
  ORDER_CURRENCY,
  clientFingerprint,
  consumeRateLimit,
  ensureRefundTables,
  findValidVerification,
  hashSecret,
  makeRefundReference,
  maskEmail,
  normalizeOrderReference,
  originalOrderAmount,
  randomCode,
  randomToken,
  safeEqualHex,
} from '@/lib/refunds/server'
import { activeRefundReference, committedRefundTotal, selectAdminRefunds, selectCustomerRefunds } from '@/lib/refunds/queries'
import type { AdminRefund, CustomerRefund, SubmittedRefund, VerifiedRefundOrder } from '@/lib/refunds/types'

const TOKEN_TTL_MINUTES = 30
const CODE_TTL_MINUTES = 10
const MAX_CODE_ATTEMPTS = 5
const TOO_MANY = 'Too many attempts. Please wait a few minutes and try again.'

type OrderRow = {
  id: number
  reference: string
  user_id: string | null
  account_email: string
  event_title: string
  amount_sent: string | null
  total_amount: string | null
}

async function findOrder(reference: string) {
  const { rows } = await pool.query<OrderRow>(
    `SELECT id, reference, user_id, account_email, event_title, amount_sent, total_amount
     FROM orders WHERE reference = $1 LIMIT 1`,
    [reference],
  )
  return rows[0] ?? null
}

async function summarize(order: OrderRow): Promise<VerifiedRefundOrder> {
  const original = originalOrderAmount(order)
  const committed = await committedRefundTotal(pool, order.id)
  return {
    orderReference: order.reference,
    eventTitle: order.event_title,
    currency: ORDER_CURRENCY,
    originalAmount: original,
    refundableAmount: original === null ? 0 : Math.max(0, Math.round((original - committed) * 100) / 100),
    activeRefundReference: await activeRefundReference(pool, order.id),
  }
}

async function issueToken(verificationId: number) {
  const token = randomToken()
  await pool.query(
    `UPDATE refund_verifications
     SET token_hash = $1, verified_at = now(), expires_at = now() + make_interval(mins => $2)
     WHERE id = $3`,
    [hashSecret(`token:${token}`), TOKEN_TTL_MINUTES, verificationId],
  )
  return token
}

export type RefundLookupResult =
  | { status: 'invalid' }
  | { status: 'verified'; token: string; order: VerifiedRefundOrder }
  | { status: 'code_sent'; challenge: string; maskedEmail: string }
  | { status: 'error'; message: string }

export async function lookupRefundOrder(orderId: string): Promise<RefundLookupResult> {
  await ensureRefundTables()
  const fp = await clientFingerprint()
  if (!(await consumeRateLimit(`lookup:${fp}`, 15, 15 * 60))) return { status: 'error', message: TOO_MANY }

  const reference = normalizeOrderReference(String(orderId ?? ''))
  const order = reference ? await findOrder(reference) : null
  if (!order) {
    // Unknown IDs get a tighter budget so the field can't be used to enumerate orders.
    if (!(await consumeRateLimit(`miss:${fp}`, 8, 15 * 60))) return { status: 'error', message: TOO_MANY }
    return { status: 'invalid' }
  }

  const session = await getCustomerSession()
  const userId = session?.user?.id
  if (userId && order.user_id === userId && !(await isUserBlocked(userId))) {
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO refund_verifications (order_id, method, expires_at) VALUES ($1, 'account', now()) RETURNING id`,
      [order.id],
    )
    const token = await issueToken(rows[0].id)
    return { status: 'verified', token, order: await summarize(order) }
  }

  if (!(await consumeRateLimit(`code:${order.id}`, 3, 60 * 60))) {
    return { status: 'error', message: 'A verification code was sent recently. Please check your email or try again in an hour.' }
  }

  const code = randomCode()
  const challenge = randomToken()
  await pool.query(
    `INSERT INTO refund_verifications (order_id, method, challenge_hash, code_hash, expires_at)
     VALUES ($1, 'email', $2, $3, now() + make_interval(mins => $4))`,
    [order.id, hashSecret(`challenge:${challenge}`), hashSecret(`code:${challenge}:${code}`), CODE_TTL_MINUTES],
  )

  try {
    await sendEmail({
      to: order.account_email,
      subject: `Your BunnyTicket refund verification code: ${code}`,
      text: `Your verification code for a refund request on order ${order.reference} is ${code}.\n\nIt expires in ${CODE_TTL_MINUTES} minutes. If you did not request this, you can ignore this email.\n\n— BunnyTicket Team`,
      html: `<div style="font-family:Arial,sans-serif;color:#2b2140;max-width:480px;margin:auto;padding:24px">
        <h2 style="color:#6d28d9;margin:0 0 12px">Refund verification code</h2>
        <p>Use this code to verify order <strong>${order.reference}</strong>:</p>
        <p style="font-size:32px;letter-spacing:8px;font-weight:700;color:#6d28d9;margin:16px 0">${code}</p>
        <p style="font-size:13px;color:#6b6280">It expires in ${CODE_TTL_MINUTES} minutes. If you did not request this, you can ignore this email.</p>
        <p style="font-size:13px;color:#6b6280">— BunnyTicket Team</p>
      </div>`,
    })
  } catch (error) {
    if (process.env.NODE_ENV !== 'development') {
      console.error('Refund verification email failed', { reference: order.reference, error })
      return { status: 'error', message: 'We could not send the verification code. Please try again later.' }
    }
  }
  if (process.env.NODE_ENV === 'development') {
    // Dev-only aid: the workspace dev database has test orders with unreachable inboxes.
    console.log(`[refund] dev verification code for ${order.reference}: ${code}`)
  }

  return { status: 'code_sent', challenge, maskedEmail: maskEmail(order.account_email) }
}

export async function confirmRefundCode(
  challenge: string,
  code: string,
): Promise<{ token: string; order: VerifiedRefundOrder } | { error: string }> {
  await ensureRefundTables()
  const fp = await clientFingerprint()
  if (!(await consumeRateLimit(`confirm:${fp}`, 20, 15 * 60))) return { error: TOO_MANY }

  const cleanCode = String(code ?? '').replace(/\D/g, '')
  if (typeof challenge !== 'string' || challenge.length > 100 || cleanCode.length !== 6) {
    return { error: 'Enter the 6-digit code from your email.' }
  }

  const { rows } = await pool.query<{ id: number; order_id: number; code_hash: string; attempts: number }>(
    `UPDATE refund_verifications SET attempts = attempts + 1
     WHERE challenge_hash = $1 AND method = 'email' AND verified_at IS NULL AND expires_at > now()
       AND attempts < $2
     RETURNING id, order_id, code_hash, attempts`,
    [hashSecret(`challenge:${challenge}`), MAX_CODE_ATTEMPTS],
  )
  const row = rows[0]
  if (!row) return { error: 'This code has expired or was tried too many times. Please verify your Order ID again.' }

  if (!safeEqualHex(row.code_hash, hashSecret(`code:${challenge}:${cleanCode}`))) {
    const left = MAX_CODE_ATTEMPTS - row.attempts
    return { error: left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many incorrect codes. Please verify your Order ID again.' }
  }

  const token = await issueToken(row.id)
  const { rows: orderRows } = await pool.query<OrderRow>(
    `SELECT id, reference, user_id, account_email, event_title, amount_sent, total_amount FROM orders WHERE id = $1`,
    [row.order_id],
  )
  return { token, order: await summarize(orderRows[0]) }
}

export type SubmitRefundInput = {
  token: string
  proofFileId: string
  amount: string
  bankName: string
  accountNumber: string
  accountName: string
  confirmed: boolean
}

export async function submitRefundRequest(
  input: SubmitRefundInput,
): Promise<{ refund: SubmittedRefund } | { error: string; field?: string }> {
  await ensureRefundTables()
  const fp = await clientFingerprint()
  if (!(await consumeRateLimit(`submit:${fp}`, 10, 60 * 60))) return { error: TOO_MANY }

  if (input?.confirmed !== true) return { error: 'Please confirm that your information is accurate.', field: 'confirm' }

  const accountName = String(input.accountName ?? '').trim().replace(/\s+/g, ' ')
  if (accountName.length < 2 || accountName.length > 100 || !/^[\p{L}\p{M} .,'-]+$/u.test(accountName)) {
    return { error: 'Enter the account name exactly as registered (letters only).', field: 'accountName' }
  }

  const bankName = String(input.bankName ?? '').trim().replace(/\s+/g, ' ')
  if (bankName.length < 2 || bankName.length > 80 || !/^[\p{L}\p{M}\p{N} .,&'()-]+$/u.test(bankName)) {
    return { error: 'Enter your bank or e-wallet name, e.g. BDO or GCash.', field: 'bankName' }
  }

  const accountNumber = String(input.accountNumber ?? '').replace(/[\s-]/g, '')
  if (!/^[A-Za-z0-9]{4,34}$/.test(accountNumber)) {
    return { error: 'Enter a valid account number (4–34 letters or digits).', field: 'accountNumber' }
  }

  const amountText = String(input.amount ?? '').trim().replace(/,/g, '')
  const amount = /^\d{1,8}(\.\d{1,2})?$/.test(amountText) ? Number(amountText) : NaN
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Enter a valid refund amount greater than zero.', field: 'amount' }
  }

  const verification = await findValidVerification(String(input.token ?? ''))
  if (!verification) {
    return { error: 'Your Order ID verification has expired. Please verify your Order ID again.', field: 'orderId' }
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows: orderRows } = await client.query<OrderRow>(
      `SELECT id, reference, user_id, account_email, event_title, amount_sent, total_amount
       FROM orders WHERE id = $1 FOR UPDATE`,
      [verification.orderId],
    )
    const order = orderRows[0]
    if (!order) {
      await client.query('ROLLBACK')
      return { error: 'Order not found.', field: 'orderId' }
    }

    const existing = await activeRefundReference(client, order.id)
    if (existing) {
      await client.query('ROLLBACK')
      return { error: `A refund request (${existing}) is already in progress for this order.`, field: 'orderId' }
    }

    const original = originalOrderAmount(order)
    if (original === null) {
      await client.query('ROLLBACK')
      return { error: 'This order has no recorded payment amount. Please contact support.', field: 'amount' }
    }
    const refundable = Math.round((original - (await committedRefundTotal(client, order.id))) * 100) / 100
    if (amount > refundable) {
      await client.query('ROLLBACK')
      return {
        error: `The refund amount cannot exceed the refundable balance of ${formatRefundMoney(refundable, ORDER_CURRENCY)}.`,
        field: 'amount',
      }
    }

    const { rows: fileRows } = await client.query<{ id: number }>(
      `SELECT f.id FROM refund_files f
       WHERE f.public_id = $1 AND f.verification_id = $2 AND f.order_id = $3 AND f.kind = 'payment_proof' AND f.complete
         AND NOT EXISTS (SELECT 1 FROM refund_requests r WHERE r.proof_payment_file_id = f.id)`,
      [String(input.proofFileId ?? ''), verification.id, order.id],
    )
    if (!fileRows[0]) {
      await client.query('ROLLBACK')
      return { error: 'Please upload your proof of payment again.', field: 'proof' }
    }

    const used = await client.query(
      `UPDATE refund_verifications SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id`,
      [verification.id],
    )
    if (used.rowCount === 0) {
      await client.query('ROLLBACK')
      return { error: 'This verification was already used. Please verify your Order ID again.', field: 'orderId' }
    }

    let inserted: { id: number; reference: string; created_at: Date } | undefined
    for (let attempt = 0; attempt < 5 && !inserted; attempt++) {
      const { rows } = await client.query<{ id: number; reference: string; created_at: Date }>(
        `INSERT INTO refund_requests
           (reference, order_id, customer_id, amount, currency, account_number, account_name,
            proof_payment_file_id, verification_method, bank_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (reference) DO NOTHING
         RETURNING id, reference, created_at`,
        [makeRefundReference(), order.id, order.user_id, amount, ORDER_CURRENCY, accountNumber, accountName, fileRows[0].id, verification.method, bankName],
      )
      inserted = rows[0]
    }
    if (!inserted) throw new Error('Could not allocate a refund reference')

    await client.query(
      `INSERT INTO refund_status_history (refund_id, from_status, to_status, actor, note)
       VALUES ($1, NULL, 'refund_requested', 'customer', $2)`,
      [inserted.id, `Submitted via ${verification.method === 'account' ? 'signed-in account' : 'email code'} verification`],
    )
    await client.query('COMMIT')

    pool
      .query(`DELETE FROM refund_files f WHERE f.created_at < now() - interval '1 day'
              AND NOT EXISTS (SELECT 1 FROM refund_requests r WHERE r.proof_payment_file_id = f.id OR r.proof_refund_file_id = f.id)`)
      .catch(() => {})

    return {
      refund: {
        reference: inserted.reference,
        orderReference: order.reference,
        amount,
        currency: ORDER_CURRENCY,
        createdAt: new Date(inserted.created_at).toISOString(),
        status: 'refund_requested',
      },
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if ((error as { code?: string }).code === '23505') {
      return { error: 'A refund request is already in progress for this order.', field: 'orderId' }
    }
    console.error('Refund submission failed', error)
    return { error: 'We could not save your refund request. Please try again.' }
  } finally {
    client.release()
  }
}

export async function getMyRefunds(): Promise<CustomerRefund[]> {
  const session = await getCustomerSession()
  const userId = session?.user?.id
  if (!userId) return []
  try {
    return [...(await selectCustomerRefunds(userId)).values()]
  } catch (error) {
    console.error('Failed to load customer refunds', error)
    return []
  }
}

export async function getAdminRefunds(): Promise<AdminRefund[]> {
  if (!(await getAdminAccount())) throw new Error('Unauthorized')
  return selectAdminRefunds()
}

export type UpdateRefundInput = {
  refundId: number
  status: string
  adminNotes: string
  customerMessage: string
  proofRefundFileId: string | null
}

export async function updateRefundStatus(input: UpdateRefundInput): Promise<{ refund: AdminRefund } | { error: string }> {
  const account = await getAdminAccount()
  if (!account) return { error: 'Unauthorized' }

  const refundId = Number(input?.refundId)
  if (!Number.isInteger(refundId) || refundId <= 0) return { error: 'Invalid refund.' }
  if (!isRefundStatus(String(input.status))) return { error: 'Invalid refund status.' }

  const adminNotes = String(input.adminNotes ?? '').trim().slice(0, 4000) || null
  const customerMessage = String(input.customerMessage ?? '').trim().slice(0, 2000) || null
  if (input.status === 'refund_rejected' && !customerMessage) {
    return { error: 'Add a message explaining why the refund was rejected. The customer will see it.' }
  }

  await ensureRefundTables()
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query<{ id: number; order_id: number; status: string }>(
      `SELECT id, order_id, status FROM refund_requests WHERE id = $1 FOR UPDATE`,
      [refundId],
    )
    const current = rows[0]
    if (!current) {
      await client.query('ROLLBACK')
      return { error: 'Refund not found.' }
    }

    let proofId: number | null = null
    if (input.proofRefundFileId) {
      const file = await client.query<{ id: number }>(
        `SELECT id FROM refund_files WHERE public_id = $1 AND kind = 'refund_proof' AND order_id = $2 AND complete`,
        [String(input.proofRefundFileId), current.order_id],
      )
      if (!file.rows[0]) {
        await client.query('ROLLBACK')
        return { error: 'The proof of refund upload was not found. Please upload it again.' }
      }
      proofId = file.rows[0].id
    }

    await client.query(
      `UPDATE refund_requests SET
         status = $2,
         admin_notes = $3,
         customer_message = $4,
         proof_refund_file_id = COALESCE($5, proof_refund_file_id),
         refunded_at = CASE WHEN $2 = 'refunded' THEN COALESCE(refunded_at, now()) ELSE NULL END,
         updated_at = now()
       WHERE id = $1`,
      [refundId, input.status, adminNotes, customerMessage, proofId],
    )

    const notes: string[] = []
    if (proofId) notes.push('Proof of refund uploaded')
    if (current.status !== input.status || notes.length > 0) {
      await client.query(
        `INSERT INTO refund_status_history (refund_id, from_status, to_status, actor, note) VALUES ($1, $2, $3, $4, $5)`,
        [refundId, current.status, input.status, account.name || account.username, notes.join('; ') || null],
      )
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if ((error as { code?: string }).code === '23505') {
      return { error: 'Another refund for this order is already open. Close it before reopening this one.' }
    }
    console.error('Refund status update failed', error)
    return { error: 'Could not save the refund status.' }
  } finally {
    client.release()
  }

  const [refund] = await selectAdminRefunds(refundId)
  return { refund }
}
