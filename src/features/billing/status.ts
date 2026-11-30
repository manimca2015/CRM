import type { TenantSubscription } from "@/db/schema"
import { isLapsed } from "@/lib/plans"

// What is stored in `tenants.subscription.status`. "expired" is never stored:
// it is derived when an active plan's paid period has run out.

export const SUBSCRIPTION_STATUSES = ["trialing", "active", "cancelled"] as const
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]

type DisplayStatus = SubscriptionStatus | "expired"

const LABELS: Record<DisplayStatus, string> = {
  trialing: "Trial",
  active: "Active",
  cancelled: "Cancelled",
  expired: "Expired",
}

/** The status to show: a paid period that has ended reads as "expired". */
export function displayStatus(
  subscription: TenantSubscription,
  now: number = Date.now()
): string | undefined {
  if (subscription.status === "active" && isLapsed(subscription, now)) return "expired"
  return subscription.status
}

export function statusLabel(status: string | undefined) {
  if (!status) return "No plan"
  return LABELS[status as DisplayStatus] ?? status
}

export function statusDescription(status: string | undefined) {
  switch (status) {
    case "trialing":
      return "You are on a trial. Pay for a plan to keep its limits."
    case "expired":
      return "Your paid period has ended, so Starter limits apply. Your data is safe. Pay again to restore your plan."
    case "cancelled":
      return "This plan was cancelled. Pay for a plan to restore it."
    default:
      return null
  }
}
