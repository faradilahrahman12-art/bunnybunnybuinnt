import 'server-only'

import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { headers } from 'next/headers'
import { pool } from '@/lib/db'
import { REFUND_MIGRATION_SQL } from '@/lib/refunds/migration'

let tablesReady: Promise<void> | null = null

export function ensureRefundTables() {
  tablesReady ??= pool
    .query(REFUND_MIGRATION_SQL)
    .then(() => undefined)
    .catch((error) => {
      tablesReady = null
      throw error
    })
  return tablesReady
}

function secret() {
  const value = process.env.BETTER_AUTH_SECRET
  if (!value) throw new Error('BETTER_AUTH_SECRET is not configured')
  return value
}

export function hashSecret(value: string) {
  return createHash('sha256').update(`${secret()}:${value}`).digest('hex')
}

export function safeEqualHex(a: string, b: string) {
  const left = Buffer.from(a, 'hex')
  const right = Buffer.from(b, 'hex')
  return left.length === right.length && timingSafeEqual(left, right)
}

export function randomToken() {
  return randomBytes(32).toString('base64url')
}

export function randomCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

export function makeRefundReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < 8; i++) s += chars[randomInt(0, chars.length)]
  return `RF-${s}`
}

export async function clientFingerprint() {
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  return hashSecret(`ip:${ip}`).slice(0, 32)
}

/** Fixed-window counter. Returns true when the call is allowed. */
export async function consumeRateLimit(bucket: string, limit: number, windowSeconds: number) {
  await ensureRefundTables()
  const { rows } = await pool.query<{ hits: number }>(
    `INSERT INTO refund_rate_limits (bucket, window_start, hits) VALUES ($1, now(), 1)
     ON CONFLICT (bucket) DO UPDATE SET
       hits = CASE WHEN refund_rate_limits.window_start < now() - make_interval(secs => $2) THEN 1 ELSE refund_rate_limits.hits + 1 END,
       window_start = CASE WHEN refund_rate_limits.window_start < now() - make_interval(secs => $2) THEN now() ELSE refund_rate_limits.window_start END
     RETURNING hits`,
    [bucket, windowSeconds],
  )
  return rows[0].hits <= limit
}

export function normalizeOrderReference(value: string) {
  const ref = value.trim().toUpperCase()
  return /^[A-Z0-9-]{3,40}$/.test(ref) ? ref : null
}

export function maskEmail(email: string) {
  const [user, domain] = email.split('@')
  if (!domain) return '***'
  const visible = user.slice(0, Math.min(2, user.length))
  return `${visible}${'*'.repeat(Math.max(1, user.length - visible.length))}@${domain}`
}

/** Original paid amount: what the customer reported sending, else the order total. */
export function originalOrderAmount(row: { amount_sent: string | number | null; total_amount: string | number | null }) {
  const value = row.amount_sent ?? row.total_amount
  const n = value === null ? NaN : Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

// Orders are priced and paid in Philippine pesos across the whole storefront.
export const ORDER_CURRENCY = 'PHP'

export type ValidVerification = { id: number; orderId: number; method: string }

export async function findValidVerification(token: string): Promise<ValidVerification | null> {
  if (!token || token.length > 100) return null
  await ensureRefundTables()
  const { rows } = await pool.query<{ id: number; order_id: number; method: string }>(
    `SELECT id, order_id, method FROM refund_verifications
     WHERE token_hash = $1 AND verified_at IS NOT NULL AND used_at IS NULL AND expires_at > now()
     LIMIT 1`,
    [hashSecret(`token:${token}`)],
  )
  const row = rows[0]
  return row ? { id: row.id, orderId: row.order_id, method: row.method } : null
}

/** Magic-byte sniffing so a renamed file cannot pass as a JPG/PNG/PDF. */
export function sniffMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return 'image/png'
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return 'application/pdf'
  return null
}
