import { createHmac, timingSafeEqual } from "node:crypto"
import type { PlanId, TenantSubscription } from "@/db/schema"
import { BILLING_PERIOD_DAYS, PLAN_ORDER } from "@/lib/plans"

// Pure Razorpay logic for prepaid plans: signature checks, and the mapping
// from a paid Razorpay order to `tenants.subscription`. No SDK and no env
// access, so it is trivially testable.
//
// Billing model: a workspace pays for one 30-day period at a time with a
// one-time Razorpay order. Nothing renews automatically; when the period ends
// the workspace drops to Starter limits until it pays again (see getPlan).

/**
 * True when `signature` is the hex HMAC-SHA256 of `payload` under `secret`.
 * Used for webhooks (payload = raw request body, secret = webhook secret) and
 * for Checkout callbacks (payload = `order_id|payment_id`, secret = key
 * secret). Compared in constant time.
 */
export function verifyHmacSignature(
  payload: string,
  signature: string | null | undefined,
  secret: string
) {
  if (!signature || !secret) return false
  const expected = createHmac("sha256", secret).update(payload).digest()
  const actual = Buffer.from(signature, "hex")
  // A non-hex or truncated signature decodes to the wrong length.
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

/** What Razorpay signs after a successful order Checkout. */
export const orderSignaturePayload = (orderId: string, paymentId: string) =>
  `${orderId}|${paymentId}`

/** The fields of a Razorpay order entity that we use. */
export type OrderEntity = {
  id: string
  /** In the smallest currency unit (paise). */
  amount: number | string
  amount_paid?: number | string
  currency: string
  /** "created" | "attempted" | "paid" */
  status: string
  /** An object of our notes, or an empty array when there are none. */
  notes?: unknown
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function note(notes: unknown, key: string): string | null {
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return null
  const value = (notes as Record<string, unknown>)[key]
  return typeof value === "string" ? value : null
}

export type PaidPlan = { tenantId: string; plan: PlanId; orderId: string }

export type OrderProblem =
  /** Not one of our plan orders (no/invalid notes). Ignore it. */
  | "not-ours"
  | "not-paid"
  /** Amount or currency is not what this plan costs. Never grant the plan. */
  | "wrong-amount"

/**
 * Decides what a Razorpay order entitles a workspace to. The order must be
 * one we created (tenant id + plan in its notes), fully paid, and for exactly
 * the plan's price: the plan is derived from the order held by Razorpay, never
 * from anything the browser says.
 */
export function readPaidOrder(
  order: OrderEntity,
  price: (plan: PlanId) => { amount: number; currency: string }
): { ok: true; paid: PaidPlan } | { ok: false; problem: OrderProblem } {
  const tenantId = note(order.notes, "tenantId")
  const plan = note(order.notes, "plan")
  if (!tenantId || !UUID_RE.test(tenantId) || !plan || !(PLAN_ORDER as string[]).includes(plan)) {
    return { ok: false, problem: "not-ours" }
  }
  const expected = price(plan as PlanId)
  const amount = Number(order.amount)
  if (amount !== expected.amount || order.currency !== expected.currency) {
    return { ok: false, problem: "wrong-amount" }
  }
  if (order.status !== "paid" || Number(order.amount_paid ?? 0) < amount) {
    return { ok: false, problem: "not-paid" }
  }
  return { ok: true, paid: { tenantId: tenantId.toLowerCase(), plan: plan as PlanId, orderId: order.id } }
}

const DAY_MS = 86_400_000

/**
 * The subscription after `paid` is applied at `now`.
 *
 * - Idempotent: an order that was already applied returns `current` unchanged
 *   (same reference), so the Checkout callback, the webhook and a manual
 *   re-check can all report the same payment safely.
 * - Renewing the same plan early extends from the current end date, so paid
 *   days are never lost. Switching plans starts a fresh period now.
 */
export function applyPaidOrder(
  current: TenantSubscription,
  paid: Pick<PaidPlan, "plan" | "orderId">,
  paymentId: string | null,
  now: Date
): TenantSubscription {
  if (current.razorpayOrderId === paid.orderId) return current

  const currentEnd = current.currentPeriodEnd ? Date.parse(current.currentPeriodEnd) : NaN
  const extending =
    current.status === "active" &&
    current.plan === paid.plan &&
    Number.isFinite(currentEnd) &&
    currentEnd > now.getTime()
  const start = extending ? currentEnd : now.getTime()

  const next: TenantSubscription = {
    plan: paid.plan,
    status: "active",
    currentPeriodEnd: new Date(start + BILLING_PERIOD_DAYS * DAY_MS).toISOString(),
    razorpayOrderId: paid.orderId,
  }
  if (paymentId) next.razorpayPaymentId = paymentId
  return next
}

/** Webhook events that mean "an order of ours has been paid". */
export const HANDLED_EVENTS = ["order.paid"] as const

export type ParsedWebhook = {
  event: string
  order: OrderEntity | null
  paymentId: string | null
}

/** Parses a webhook body. Null when it is not JSON or has no event name. */
export function parseWebhookEvent(body: string): ParsedWebhook | null {
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    return null
  }
  if (!json || typeof json !== "object") return null
  const { event, payload } = json as {
    event?: unknown
    payload?: { order?: { entity?: unknown }; payment?: { entity?: { id?: unknown } } }
  }
  if (typeof event !== "string" || !event) return null

  const entity = payload?.order?.entity as Partial<OrderEntity> | undefined
  const order =
    entity && typeof entity.id === "string" && typeof entity.status === "string" && typeof entity.currency === "string"
      ? (entity as OrderEntity)
      : null
  const paymentId = payload?.payment?.entity?.id
  return { event, order, paymentId: typeof paymentId === "string" ? paymentId : null }
}
