import type { PlanId, TenantSubscription } from "@/db/schema"

export type PlanLimits = {
  /** null = unlimited */
  users: number | null
  contacts: number | null
  storageMb: number | null
  customDomains: number
}

export type Plan = {
  id: PlanId
  name: string
  /** Price of one billing period, in whole units of BILLING_CURRENCY. This is what is charged. */
  priceMonthly: number
  description: string
  limits: PlanLimits
}

/** Plans are sold through Razorpay in this currency. */
export const BILLING_CURRENCY = "INR"

/** A payment buys this many days. Nothing renews automatically. */
export const BILLING_PERIOD_DAYS = 30

export const PLANS: Record<PlanId, Plan> = {
  starter: {
    id: "starter",
    name: "Starter",
    priceMonthly: 2499,
    description: "For small teams getting their pipeline in order.",
    limits: { users: 3, contacts: 1000, storageMb: 500, customDomains: 0 },
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 6499,
    description: "For growing sales teams that need their own domain.",
    limits: { users: 10, contacts: 25000, storageMb: 10240, customDomains: 1 },
  },
  agency: {
    id: "agency",
    name: "Agency",
    priceMonthly: 16499,
    description: "Unlimited seats and contacts for agencies.",
    limits: { users: null, contacts: null, storageMb: 102400, customDomains: 5 },
  },
}

export const PLAN_ORDER: PlanId[] = ["starter", "pro", "agency"]

/** What one period of `plan` costs, in the smallest currency unit (paise), as Razorpay wants it. */
export function planPrice(plan: PlanId) {
  return { amount: PLANS[plan].priceMonthly * 100, currency: BILLING_CURRENCY }
}

/**
 * Whether a paid period has run out. Only subscriptions that carry an end
 * date can lapse: a trial, or a plan set by the platform admin, has none.
 */
export function isLapsed(
  subscription: TenantSubscription | null | undefined,
  now: number = Date.now()
) {
  const end = subscription?.currentPeriodEnd ? Date.parse(subscription.currentPeriodEnd) : NaN
  return Number.isFinite(end) && end <= now
}

/**
 * The plan whose limits apply right now. A workspace whose paid period has
 * ended falls back to Starter limits (nothing is deleted; it just cannot add
 * more) until it pays again.
 */
export function getPlan(
  subscription: TenantSubscription | null | undefined,
  now: number = Date.now()
): Plan {
  const id = subscription?.plan
  if (!id || !(id in PLANS) || isLapsed(subscription, now)) return PLANS.starter
  return PLANS[id]
}

export type LimitKey = "users" | "contacts" | "storageMb" | "customDomains"

/**
 * Whether adding `adding` more of `key` stays within the plan.
 * `current` is the usage before the addition.
 */
export function withinLimit(
  subscription: TenantSubscription | null | undefined,
  key: LimitKey,
  current: number,
  adding = 1
) {
  const limit = getPlan(subscription).limits[key]
  if (limit === null) return true
  return current + adding <= limit
}

export function limitMessage(
  subscription: TenantSubscription | null | undefined,
  key: LimitKey
) {
  const plan = getPlan(subscription)
  const limit = plan.limits[key]
  const noun: Record<LimitKey, string> = {
    users: "team members",
    contacts: "contacts",
    storageMb: "MB of storage",
    customDomains: "custom domains",
  }
  if (isLapsed(subscription)) {
    return `Your paid plan has ended, so ${plan.name} limits apply (${limit} ${noun[key]}). Renew in Settings → Billing to add more.`
  }
  return `The ${plan.name} plan includes ${limit} ${noun[key]}. Upgrade your plan in Settings → Billing to add more.`
}
