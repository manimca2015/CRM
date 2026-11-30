import type { TenantSubscription } from "@/db/schema"

// Subscription statuses: Razorpay's own, plus "trialing" which we set when a
// workspace is created and has not subscribed yet.

export const SUBSCRIPTION_STATUSES = [
  "trialing",
  "created",
  "authenticated",
  "active",
  "pending",
  "halted",
  "cancelled",
  "completed",
  "expired",
  "paused",
] as const
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]

const LABELS: Record<SubscriptionStatus, string> = {
  trialing: "Trial",
  created: "Awaiting payment",
  authenticated: "Authorized",
  active: "Active",
  pending: "Payment retrying",
  halted: "Payment failed",
  cancelled: "Cancelled",
  completed: "Completed",
  expired: "Expired",
  paused: "Paused",
}

const DESCRIPTIONS: Partial<Record<SubscriptionStatus, string>> = {
  trialing: "You are on a trial. Subscribe to keep your plan.",
  authenticated: "Payment method authorized. The first charge has not been made yet.",
  pending: "The last charge failed and Razorpay is retrying it.",
  halted: "Every retry of the last charge failed. Update the payment method with Razorpay or subscribe again.",
  paused: "The subscription is paused and is not being charged.",
  cancelled: "The subscription was cancelled.",
  completed: "The subscription ran its full term. Subscribe again to keep a paid plan.",
  expired: "The subscription was never authorized and has expired.",
}

export function statusLabel(status: string | undefined) {
  if (!status) return "No subscription"
  return LABELS[status as SubscriptionStatus] ?? status
}

export function statusDescription(status: string | undefined) {
  return status ? (DESCRIPTIONS[status as SubscriptionStatus] ?? null) : null
}

/** Statuses of a subscription that exists at Razorpay and has not ended. */
const LIVE = new Set(["authenticated", "active", "pending", "halted", "paused"])

/** Whether the tenant has a Razorpay subscription that can be changed or cancelled. */
export function hasLiveSubscription(subscription: TenantSubscription) {
  return Boolean(
    subscription.razorpaySubscriptionId && subscription.status && LIVE.has(subscription.status)
  )
}
