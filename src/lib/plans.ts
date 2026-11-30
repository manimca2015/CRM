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
  priceMonthly: number
  description: string
  limits: PlanLimits
  /** Name of the env var holding the Razorpay plan id (plan_...) for this plan. */
  razorpayPlanEnv: string
}

export const PLANS: Record<PlanId, Plan> = {
  starter: {
    id: "starter",
    name: "Starter",
    priceMonthly: 29,
    description: "For small teams getting their pipeline in order.",
    limits: { users: 3, contacts: 1000, storageMb: 500, customDomains: 0 },
    razorpayPlanEnv: "RAZORPAY_PLAN_STARTER",
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 79,
    description: "For growing sales teams that need their own domain.",
    limits: { users: 10, contacts: 25000, storageMb: 10240, customDomains: 1 },
    razorpayPlanEnv: "RAZORPAY_PLAN_PRO",
  },
  agency: {
    id: "agency",
    name: "Agency",
    priceMonthly: 199,
    description: "Unlimited seats and contacts for agencies.",
    limits: { users: null, contacts: null, storageMb: 102400, customDomains: 5 },
    razorpayPlanEnv: "RAZORPAY_PLAN_AGENCY",
  },
}

export const PLAN_ORDER: PlanId[] = ["starter", "pro", "agency"]

export function getPlan(subscription: TenantSubscription | null | undefined): Plan {
  const id = subscription?.plan
  return id && id in PLANS ? PLANS[id] : PLANS.starter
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
  return `The ${plan.name} plan includes ${limit} ${noun[key]}. Upgrade your plan in Settings → Billing to add more.`
}

/** Maps a Razorpay plan id back to our plan. */
export function planFromRazorpayPlan(planId: string | null | undefined): PlanId | null {
  if (!planId) return null
  for (const plan of Object.values(PLANS)) {
    if (process.env[plan.razorpayPlanEnv] === planId) return plan.id
  }
  return null
}
