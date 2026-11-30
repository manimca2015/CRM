import { createHmac, timingSafeEqual } from "node:crypto"
import type { PlanId, TenantSubscription } from "@/db/schema"

// Pure Razorpay logic: signature checks and the mapping from a subscription
// entity (webhook payload or API response) to `tenants.subscription`.
// No SDK and no env access, so it is trivially testable.

/**
 * True when `signature` is the hex HMAC-SHA256 of `payload` under `secret`.
 * Used for webhooks (payload = raw request body, secret = webhook secret) and
 * for Checkout callbacks (payload = `payment_id|subscription_id`, secret =
 * key secret). Compared in constant time.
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

/** What Razorpay signs after a successful subscription Checkout. */
export const paymentSignaturePayload = (paymentId: string, subscriptionId: string) =>
  `${paymentId}|${subscriptionId}`

export const HANDLED_EVENTS = [
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.pending",
  "subscription.halted",
  "subscription.cancelled",
  "subscription.completed",
  "subscription.paused",
  "subscription.resumed",
  // Sent after a plan change through the subscription update API.
  "subscription.updated",
] as const
export type HandledEvent = (typeof HANDLED_EVENTS)[number]

export function isHandledEvent(type: string): type is HandledEvent {
  return (HANDLED_EVENTS as readonly string[]).includes(type)
}

/** The fields of a Razorpay subscription entity that we use. */
export type SubscriptionEntity = {
  id: string
  plan_id?: string | null
  customer_id?: string | null
  status: string
  current_end?: number | null
  /** An object of our notes, or an empty array when there are none. */
  notes?: unknown
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The tenant id we attached when creating the subscription, if it is a uuid. */
export function tenantIdFromNotes(notes: unknown): string | null {
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return null
  const value = (notes as Record<string, unknown>).tenantId
  return typeof value === "string" && UUID_RE.test(value) ? value.toLowerCase() : null
}

function toEntity(raw: unknown): SubscriptionEntity | null {
  if (!raw || typeof raw !== "object") return null
  const { id, status, plan_id, customer_id, current_end, notes } = raw as Record<string, unknown>
  if (typeof id !== "string" || typeof status !== "string") return null
  return {
    id,
    status,
    plan_id: typeof plan_id === "string" ? plan_id : null,
    customer_id: typeof customer_id === "string" ? customer_id : null,
    current_end: typeof current_end === "number" ? current_end : null,
    notes,
  }
}

/** Event name and subscription entity from a (verified) webhook body. */
export function parseWebhookEvent(
  body: string
): { event: string; subscription: SubscriptionEntity | null } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== "object") return null
  const { event, payload } = parsed as { event?: unknown; payload?: unknown }
  if (typeof event !== "string") return null
  const raw = (payload as { subscription?: { entity?: unknown } } | undefined)?.subscription?.entity
  return { event, subscription: toEntity(raw) }
}

/** Statuses after which the subscription will never bill again. */
const ENDED_STATUSES = new Set(["cancelled", "completed", "expired"])

export type SubscriptionChange = {
  /** From the notes we set at creation; null when absent or not a uuid. */
  tenantId: string | null
  subscriptionId: string
  /** The subscription is over: the tenant drops to the starter plan. */
  ended: boolean
  patch: Partial<TenantSubscription>
}

export function changeFromSubscription(
  subscription: SubscriptionEntity,
  planFromPlanId: (planId: string | null | undefined) => PlanId | null
): SubscriptionChange {
  const base = {
    tenantId: tenantIdFromNotes(subscription.notes),
    subscriptionId: subscription.id,
  }

  if (ENDED_STATUSES.has(subscription.status)) {
    return {
      ...base,
      ended: true,
      patch: {
        plan: "starter",
        status: subscription.status,
        razorpaySubscriptionId: undefined,
        currentPeriodEnd: undefined,
      },
    }
  }

  const patch: Partial<TenantSubscription> = {
    status: subscription.status,
    razorpaySubscriptionId: subscription.id,
  }
  // An unrecognized plan id keeps whatever plan the tenant already has.
  const plan = planFromPlanId(subscription.plan_id)
  if (plan) patch.plan = plan
  if (subscription.customer_id) patch.razorpayCustomerId = subscription.customer_id
  if (subscription.current_end) {
    patch.currentPeriodEnd = new Date(subscription.current_end * 1000).toISOString()
  }
  return { ...base, ended: false, patch }
}

/**
 * The subscription to store after `change`, or `current` itself (same
 * reference) when the change must be ignored:
 *  - it is about a different subscription than the one the tenant has, or
 *  - it ends a subscription the tenant does not have.
 * Applying the same change twice gives the same result.
 */
export function applySubscriptionChange(
  current: TenantSubscription,
  change: SubscriptionChange
): TenantSubscription {
  const stored = current.razorpaySubscriptionId
  if (stored && stored !== change.subscriptionId) return current
  if (change.ended && !stored) return current

  const next: Record<string, unknown> = { ...current, ...change.patch }
  for (const key of Object.keys(next)) {
    if (next[key] === undefined) delete next[key]
  }
  return next as TenantSubscription
}
