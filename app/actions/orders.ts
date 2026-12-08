'use server'

import { buildOrderStatusEmail } from '@/lib/order-status-email'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getCustomerSession, isPreviewCustomer } from '@/lib/customer-session'
import { db, pool } from '@/lib/db'
import { events, orders } from '@/lib/db/schema'
import { resolveOrderDelivery } from '@/lib/delivery'
import { isAdmin } from '@/lib/admin-auth'
import { isUserBlocked } from '@/lib/user-block'
import { sendEmail } from '@/lib/send-email'
import { ADMIN_STATUS_OPTIONS } from '@/lib/order-status'
import { cancelOrderHold, confirmOrderHold, withTransaction } from '@/lib/seat-map/inventory'
import { isAuthorizedTester, isTestEvent, TEST_EVENT_DENIED } from '@/lib/seat-map/test-mode'

let ensured = false
async function ensureOrdersTable() {
  if (ensured) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id serial PRIMARY KEY,
      reference text NOT NULL UNIQUE,
      event_id integer,
      event_title text NOT NULL,
      service_type text NOT NULL,
      country text,
      dates text NOT NULL,
      quantity_per_date integer NOT NULL DEFAULT 1,
      sections text,
      total_amount numeric(10,2),
      account_email text NOT NULL,
      account_password text,
      holder_name text NOT NULL,
      holder_dob text,
      contact_number text NOT NULL,
      telegram text,
      instagram text,
      memberships text,
      payment_method text,
      payment_reference text,
      amount_sent numeric(10,2),
      status text NOT NULL DEFAULT 'pending',
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `)
  // Columns added after the table's first version — safe to run every time.
  await pool.query(`
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_merchant text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS date_paid text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS time_paid text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS screenshots text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_tier text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_method text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS priority_delivery_method text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS actual_delivery_method text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id text;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS edited_at timestamptz;
  `)
  ensured = true
}

async function getSessionUserId() {
  const session = await getCustomerSession()
  const userId = session?.user?.id
  if (!userId || (await isUserBlocked(userId))) return null
  return userId
}

export type SubmitOrderInput = {
  eventId: number | null
  eventTitle: string
  serviceType: 'resale' | 'help_to_buy'
  serviceTier: 'manual' | 'premium_bots' | null
  deliveryMethod: 'flexible' | null
  priorityDeliveryMethod: 'change_account_details' | null
  actualDeliveryMethod: null
  country: string | null
  dates: string[]
  quantityPerDate: number
  sections: Record<string, { priority: string; backup?: string }>
  totalAmount: number | null
  accountEmail: string
  accountPassword: string
  holderName: string
  holderDob: string
  contactNumber: string
  telegram: string | null
  instagram: string | null
  memberships: string[]
  paymentMethod: string | null
  paymentMerchant: string | null
  paymentReference: string | null
  datePaid: string | null
  timePaid: string | null
  amountSent: number | null
  screenshots: string[]
}

function makeReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)]
  return `NP-${s}`
}

export async function submitOrder(input: SubmitOrderInput) {
  const userId = await getSessionUserId()
  if (!userId) return { error: 'Please sign in to place an order.' }

  if (!input.accountEmail.trim() || !input.holderName.trim() || !input.contactNumber.trim()) {
    return { error: 'Missing required order details.' }
  }
  if (!Array.isArray(input.dates) || input.dates.length === 0) {
    return { error: 'Please select at least one concert date.' }
  }
  const qty = Number.isFinite(input.quantityPerDate)
    ? Math.min(Math.max(Math.floor(input.quantityPerDate), 1), 10)
    : 1

  await ensureOrdersTable()

  const testOrder = isTestEvent(input.eventId)
  if (testOrder) {
    const session = await getCustomerSession()
    if (!isAuthorizedTester(session?.user)) return { error: TEST_EVENT_DENIED }
  }

  const [eventRecord] = input.eventId
    ? await db
        .select({ type: events.type, country: events.country, platform: events.platform })
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1)
    : []
  const delivery = resolveOrderDelivery(eventRecord ?? null, input.deliveryMethod)

  const reference = makeReference()
  await db.insert(orders).values({
    reference,
    userId,
    eventId: input.eventId,
    eventTitle: input.eventTitle,
    serviceType: input.serviceType,
    serviceTier: input.serviceTier,
    deliveryMethod: delivery.deliveryMethod,
    priorityDeliveryMethod: delivery.priorityDeliveryMethod,
    actualDeliveryMethod: delivery.actualDeliveryMethod,
    country: input.country,
    dates: JSON.stringify(input.dates),
    quantityPerDate: qty,
    sections: JSON.stringify(input.sections ?? {}),
    totalAmount: input.totalAmount ?? null,
    accountEmail: input.accountEmail.trim(),
    accountPassword: input.accountPassword,
    holderName: input.holderName.trim(),
    holderDob: input.holderDob,
    contactNumber: input.contactNumber.trim(),
    telegram: input.telegram?.trim() || null,
    instagram: input.instagram?.trim() || null,
    memberships: JSON.stringify(input.memberships ?? []),
    paymentMethod: input.paymentMethod,
    paymentMerchant: input.paymentMerchant?.trim() || null,
    paymentReference: input.paymentReference?.trim() || null,
    datePaid: input.datePaid?.trim() || null,
    timePaid: input.timePaid?.trim() || null,
    amountSent: input.amountSent ?? null,
    screenshots: JSON.stringify(Array.isArray(input.screenshots) ? input.screenshots : []),
  })

  
  // Send confirmation only after the order is saved.
  // Use the customer's registered BUNNY TICKET email.
  try {
    const session = await getCustomerSession()

    const customerEmail = isPreviewCustomer(session?.user) ? null : session?.user?.email

    if (customerEmail && !testOrder) {
      await sendEmail({
        to: customerEmail,
        subject: `BUNNY TICKET — Order Received (${reference})`,
        text: [
          'Hello!',
          '',
          'Thank you for placing your order with BUNNY TICKET.',
          '',
          `Order Reference: ${reference}`,
          `Event: ${input.eventTitle}`,
          `Selected Date(s): ${input.dates.join(', ')}`,
          'Order Status: Pending Review',
          '',
          'Your order has been successfully submitted.',
          'Our team will review your order details and payment information.',
          '',
          'You can track your order status through your BUNNY TICKET dashboard.',
          '',
          'Please note: This email does not confirm payment approval or ticket availability.',
          '',
          'Thank you for choosing BUNNY TICKET!',
        ].join('\n'),
      })
    }
  } catch (error) {
    console.error('Order confirmation email failed', {
      reference,
    })
  }

  return { success: true, reference, editableUntil: new Date(Date.now() + EDIT_WINDOW_MS).toISOString() }
}


const EDIT_WINDOW_MS = 5 * 60 * 60 * 1000

export type EditableOrder = {
  reference: string
  eventId: number | null
  createdAt: string
  editableUntil: string
  serviceTier: 'manual' | 'premium_bots' | null
  dates: string[]
  quantityPerDate: number
  sections: Record<string, { priority?: string; backup?: string; quantity?: number }>
  accountEmail: string
  accountPassword: string
  holderName: string
  holderDob: string
  contactNumber: string
  telegram: string
  instagram: string
  memberships: string[]
  paymentMethod: string
  paymentMerchant: string
  paymentReference: string
  datePaid: string
  timePaid: string
  amountSent: string
  screenshots: string[]
}

async function findOwnedEditableRow(reference: string, userId: string) {
  const ref = reference.trim().toUpperCase()
  if (!ref) return { error: 'Missing order reference.' as const }
  await ensureOrdersTable()
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.reference, ref), eq(orders.userId, userId)))
    .limit(1)
  const row = rows[0]
  if (!row) return { error: 'Order not found on your account.' as const }
  if (row.editedAt) {
    return { error: 'Your edit has already been submitted — admin will review shortly.' as const }
  }
  const created = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt)
  const editableUntil = new Date(created.getTime() + EDIT_WINDOW_MS)
  if (Date.now() > editableUntil.getTime()) {
    return { error: 'The 5-hour edit window for this order has ended. Your order is now locked.' as const }
  }
  return { row, created, editableUntil }
}

// Load the signed-in customer's saved order so the wizard can be prefilled for editing.
export async function getEditableOrder(
  reference: string,
): Promise<{ order?: EditableOrder; error?: string }> {
  const userId = await getSessionUserId()
  if (!userId) return { error: 'Please sign in to edit your order.' }
  const found = await findOwnedEditableRow(reference, userId)
  if ('error' in found) return { error: found.error }
  const { row, created, editableUntil } = found
  return {
    order: {
      reference: row.reference,
      eventId: row.eventId ?? null,
      createdAt: created.toISOString(),
      editableUntil: editableUntil.toISOString(),
      serviceTier: (row.serviceTier as 'manual' | 'premium_bots' | null) ?? null,
      dates: safeParse<string[]>(row.dates, []),
      quantityPerDate: row.quantityPerDate,
      sections: safeParse(row.sections, {}),
      accountEmail: row.accountEmail,
      accountPassword: row.accountPassword ?? '',
      holderName: row.holderName,
      holderDob: row.holderDob ?? '',
      contactNumber: row.contactNumber,
      telegram: row.telegram ?? '',
      instagram: row.instagram ?? '',
      memberships: safeParse<string[]>(row.memberships, []),
      paymentMethod: row.paymentMethod ?? '',
      paymentMerchant: row.paymentMerchant ?? '',
      paymentReference: row.paymentReference ?? '',
      datePaid: row.datePaid ?? '',
      timePaid: row.timePaid ?? '',
      amountSent: row.amountSent != null ? String(row.amountSent) : '',
      screenshots: safeParse<string[]>(row.screenshots, []),
    },
  }
}

// Save edits to an existing order. Only the owner can edit, and only within the 5-hour window.
export async function updateOrder(reference: string, input: SubmitOrderInput) {
  const userId = await getSessionUserId()
  if (!userId) return { error: 'Please sign in to edit your order.' }

  if (!input.accountEmail.trim() || !input.holderName.trim() || !input.contactNumber.trim()) {
    return { error: 'Missing required order details.' }
  }
  if (!Array.isArray(input.dates) || input.dates.length === 0) {
    return { error: 'Please select at least one concert date.' }
  }

  const found = await findOwnedEditableRow(reference, userId)
  if ('error' in found) return { error: found.error }
  const { row, editableUntil } = found
  if (input.eventId !== row.eventId) return { error: 'This order belongs to a different event.' }

  const qty = Number.isFinite(input.quantityPerDate)
    ? Math.min(Math.max(Math.floor(input.quantityPerDate), 1), 10)
    : 1

  await db
    .update(orders)
    .set({
      serviceTier: input.serviceTier,
      deliveryMethod: input.deliveryMethod,
      priorityDeliveryMethod: input.priorityDeliveryMethod,
      dates: JSON.stringify(input.dates),
      quantityPerDate: qty,
      sections: JSON.stringify(input.sections ?? {}),
      totalAmount: input.totalAmount ?? null,
      accountEmail: input.accountEmail.trim(),
      accountPassword: input.accountPassword,
      holderName: input.holderName.trim(),
      holderDob: input.holderDob,
      contactNumber: input.contactNumber.trim(),
      telegram: input.telegram?.trim() || null,
      instagram: input.instagram?.trim() || null,
      memberships: JSON.stringify(input.memberships ?? []),
      paymentMethod: input.paymentMethod,
      paymentMerchant: input.paymentMerchant?.trim() || null,
      paymentReference: input.paymentReference?.trim() || null,
      datePaid: input.datePaid?.trim() || null,
      timePaid: input.timePaid?.trim() || null,
      amountSent: input.amountSent ?? null,
      screenshots: JSON.stringify(Array.isArray(input.screenshots) ? input.screenshots : []),
      editedAt: new Date(),
    })
    .where(and(eq(orders.id, row.id), eq(orders.userId, userId), isNull(orders.editedAt)))

  return { success: true, reference: row.reference, editableUntil: editableUntil.toISOString() }
}

export type TrackedOrder = {
  reference: string
  status: string
  createdAt: string
  editedAt: string | null
  eventTitle: string
  eventId: number | null
  serviceType: 'resale' | 'help_to_buy'
  serviceTier: 'manual' | 'premium_bots' | null
  deliveryMethod: string | null
  priorityDeliveryMethod: string | null
  actualDeliveryMethod: string | null
  country: string | null
  dates: string[]
  quantityPerDate: number
  sections: Record<string, { priority?: string; backup?: string; quantity?: number }>
  totalAmount: number | null
  accountEmail: string
  hasPassword: boolean
  holderName: string
  holderDob: string | null
  contactNumber: string
  telegram: string | null
  instagram: string | null
  memberships: string[]
  paymentMethod: string | null
  paymentMerchant: string | null
  paymentReference: string | null
  datePaid: string | null
  timePaid: string | null
  amountSent: number | null
  screenshots: string[]
}

function safeParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}


export async function getOrderByReference(
  reference: string,
): Promise<{ order?: TrackedOrder; error?: string }> {
  const userId = await getSessionUserId()

  if (!userId) {
    return { error: 'Please sign in to track your order.' }
  }

  const ref = reference.trim().toUpperCase()

  if (!ref) {
    return { error: 'Please enter your order reference.' }
  }

  await ensureOrdersTable()

  const rows = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.reference, ref),
        eq(orders.userId, userId)
      )
    )
    .limit(1)

  const row = rows[0]

  if (!row) {
    return { error: 'Order not found on your account.' }
  }

  return { order: mapOrderRow(row) }
}


function mapOrderRow(row: typeof orders.$inferSelect): TrackedOrder {
  const screenshots = safeParse<string[]>(row.screenshots, [])
  return {
    reference: row.reference,
    status: row.status,
    createdAt: (row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt)).toISOString(),
    editedAt: row.editedAt ? new Date(row.editedAt).toISOString() : null,
    eventTitle: row.eventTitle,
    eventId: row.eventId ?? null,
    serviceType: row.serviceType as 'resale' | 'help_to_buy',
    serviceTier: (row.serviceTier as 'manual' | 'premium_bots' | null) ?? null,
    deliveryMethod: row.deliveryMethod ?? null,
    priorityDeliveryMethod: row.priorityDeliveryMethod ?? null,
    actualDeliveryMethod: row.actualDeliveryMethod ?? null,
    country: row.country,
    dates: safeParse<string[]>(row.dates, []),
    quantityPerDate: row.quantityPerDate,
    sections: safeParse(row.sections, {}),
    totalAmount: row.totalAmount ?? null,
    accountEmail: row.accountEmail,
    hasPassword: Boolean(row.accountPassword),
    holderName: row.holderName,
    holderDob: row.holderDob ?? null,
    contactNumber: row.contactNumber,
    telegram: row.telegram ?? null,
    instagram: row.instagram ?? null,
    memberships: safeParse<string[]>(row.memberships, []),
    paymentMethod: row.paymentMethod ?? null,
    paymentMerchant: row.paymentMerchant ?? null,
    paymentReference: row.paymentReference ?? null,
    datePaid: row.datePaid ?? null,
    timePaid: row.timePaid ?? null,
    amountSent: row.amountSent ?? null,
    screenshots: Array.isArray(screenshots) ? screenshots : [],
  }
}

// Orders belonging to the signed-in customer — powers the "My Orders" dashboard.
export async function getMyOrders(): Promise<TrackedOrder[]> {
  const userId = await getSessionUserId()
  if (!userId) throw new Error('Unauthorized')

  await ensureOrdersTable()

  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))

  return rows.map(mapOrderRow)
}

// Attach an order placed before accounts existed. Requires both the reference and the
// email on the order, and only works for orders not already linked to an account.

export async function claimOrder(
  reference: string,
  email: string,
): Promise<{ success?: true; error?: string }> {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  const userId = session?.user?.id
  const verifiedEmail = session?.user?.email?.trim().toLowerCase()

  if (!userId || (await isUserBlocked(userId))) {
    return { error: 'Please sign in first.' }
  }

  if (!session.user.emailVerified || !verifiedEmail) {
    return { error: 'Please verify your account email first.' }
  }

  const ref = reference.trim().toUpperCase()
  const value = email.trim().toLowerCase()

  if (!ref || !value || value !== verifiedEmail) {
    return {
      error: 'The order email must match your verified account email. Contact support if you used a different email.',
    }
  }

  await ensureOrdersTable()

  const linked = await db
    .update(orders)
    .set({ userId })
    .where(
      and(
        eq(orders.reference, ref),
        sql`lower(${orders.accountEmail}) = ${verifiedEmail}`,
        isNull(orders.userId),
      ),
    )
    .returning({ reference: orders.reference })

  if (linked.length === 0) {
    return {
      error: 'Unable to claim this order. Check the reference or contact support.',
    }
  }

  return { success: true }
}

 
// Admin: full order list for the management dashboard.
export async function getAllOrders(): Promise<TrackedOrder[]> {
  if (!(await isAdmin())) throw new Error('Unauthorized')

  await ensureOrdersTable()

  const rows = await db
    .select()
    .from(orders)
    .orderBy(desc(orders.createdAt))

  return rows.map(mapOrderRow)
}

// Admin: advance an order through the Submitted → Confirmed → In Progress → Complete pipeline.

export async function updateOrderStatus(
  reference: string,
  status: string
) {
  if (!(await isAdmin())) {
    throw new Error('Unauthorized')
  }

  const allowed = ADMIN_STATUS_OPTIONS.map(
    (option) => option.value
  )

  if (!allowed.includes(status)) {
    return { error: 'Invalid status.' }
  }

  await ensureOrdersTable()

  const normalizedReference = reference.trim().toUpperCase()

  // Only update when the status has changed.
  // RETURNING provides the saved order details.
  const [updatedOrder] = await db
    .update(orders)
    .set({ status })
    .where(
      and(
        eq(orders.reference, normalizedReference),
        sql`${orders.status} IS DISTINCT FROM ${status}`
      )
    )
    .returning()

  if (!updatedOrder) {
    const [existingOrder] = await db
      .select({
        reference: orders.reference,
      })
      .from(orders)
      .where(eq(orders.reference, normalizedReference))
      .limit(1)

    if (!existingOrder) {
      return { error: 'Order not found.' }
    }

    return {
      success: true,
      emailSent: false,
      reason: 'Status unchanged',
    }
  }

  // Seat-map orders: confirming sells the held seats, cancelling returns them to inventory.
  try {
    if (status === 'cancelled') {
      await withTransaction(pool, (client) => cancelOrderHold(client, { orderId: updatedOrder.id, actor: 'admin' }))
    } else if (status !== 'submitted') {
      await withTransaction(pool, (client) => confirmOrderHold(client, { orderId: updatedOrder.id, actor: 'admin' }))
    }
  } catch (error) {
    console.error('Seat hold update failed for order', normalizedReference, error)
  }

  // An order without a registered user cannot receive
  // an account-linked status notification.
  if (!updatedOrder.userId) {
    return {
      success: true,
      emailSent: false,
      reason: 'Order has no registered customer',
    }
  }

  if (isTestEvent(updatedOrder.eventId)) {
    return {
      success: true,
      emailSent: false,
      reason: 'Test event: notifications disabled',
    }
  }

  try {
    // Better Auth stores registered customer emails
    // in the user table, not orders.accountEmail.
    const customerResult = await pool.query(
      `
      SELECT name, email
      FROM public."user"
      WHERE id = $1
      LIMIT 1
      `,
      [updatedOrder.userId]
    )

    const customer = customerResult.rows[0]

    if (!customer?.email) {
      return {
        success: true,
        emailSent: false,
        reason: 'Registered customer not found',
      }
    }

    const email = buildOrderStatusEmail({
      order: updatedOrder,
      customerName: customer.name || 'Customer',
    })

    await sendEmail({
      to: customer.email,
      subject: email.subject,
      text: email.text,
      html: email.html,
    })

    return {
      success: true,
      emailSent: true,
    }
  } catch (error) {
    console.error('Order status email failed', {
      reference: normalizedReference,
      error,
    })

    return {
      success: true,
      emailSent: false,
      reason: 'Email delivery failed',
    }
  }
}

const ACTUAL_DELIVERY_METHODS = new Set([
  'change_account_details',
  'enter_together',
  'wristband_transfer',
  'eticket_transfer',
])

export async function updateOrderDelivery(reference: string, actualDeliveryMethod: string | null) {
  if (!(await isAdmin())) throw new Error('Unauthorized')
  if (actualDeliveryMethod !== null && !ACTUAL_DELIVERY_METHODS.has(actualDeliveryMethod)) {
    return { error: 'Invalid delivery method.' }
  }

  await ensureOrdersTable()
  const normalizedReference = reference.trim().toUpperCase()
  const [updated] = await db
    .update(orders)
    .set({ actualDeliveryMethod })
    .where(eq(orders.reference, normalizedReference))
    .returning({ reference: orders.reference })

  if (!updated) return { error: 'Order not found.' }
  return { success: true }
}


// Admin: reveal a help-to-buy account password on demand instead of shipping it with the order list.
export async function revealOrderPassword(reference: string): Promise<{ password?: string; error?: string }> {
  if (!(await isAdmin())) return { error: 'Unauthorized' }

  const ref = reference.trim().toUpperCase()
  if (!ref) return { error: 'Missing order reference.' }

  await ensureOrdersTable()

  const rows = await db
    .select({ accountPassword: orders.accountPassword })
    .from(orders)
    .where(eq(orders.reference, ref))
    .limit(1)

  if (!rows[0]) return { error: 'Order not found.' }
  return { password: rows[0].accountPassword ?? '' }
}
