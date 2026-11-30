"use server"

import { z } from "zod"
import { mutateTenant, refreshTenant } from "@/features/settings/tenant-row"
import { ActionError, runTenantAction } from "@/lib/action"
import { normalizeHex } from "@/lib/branding"
import type { TenantContext } from "@/lib/context"
import { PLANS, PLAN_ORDER, planFromRazorpayPlan } from "@/lib/plans"
import {
  getRazorpay,
  razorpayConfigured,
  razorpayErrorDescription,
  razorpayKeyId,
  razorpayKeySecret,
} from "@/lib/razorpay"
import {
  applySubscriptionChange,
  changeFromSubscription,
  paymentSignaturePayload,
  tenantIdFromNotes,
  verifyHmacSignature,
  type SubscriptionEntity,
} from "./razorpay-events"
import { hasLiveSubscription } from "./status"

// Billing actions (billing.manage). tenants.subscription is only ever written
// from a subscription fetched from (or returned by) the Razorpay API on the
// server, through the same pure mapping the webhook uses. Nothing the browser
// sends is trusted beyond identifying which subscription to fetch.

const NOT_CONFIGURED = "Billing is not set up for this platform yet."

/**
 * Billing cycles a new subscription runs for. Razorpay requires a finite
 * count; 60 is five years of monthly billing.
 */
const SUBSCRIPTION_CYCLES = 60

const planSchema = z.object({ plan: z.enum(PLAN_ORDER) })

function razorpayPlanId(plan: (typeof PLAN_ORDER)[number]) {
  const id = process.env[PLANS[plan].razorpayPlanEnv]
  if (!id) throw new ActionError(`The ${PLANS[plan].name} plan is not set up for purchase yet.`)
  return id
}

/** Logs a Razorpay failure (never the keys) and turns it into a user-facing error. */
function razorpayFailure(scope: string, error: unknown, fallback: string): never {
  const e = error as { statusCode?: number; error?: { code?: string } } | null
  console.error(`[billing] ${scope} failed`, e?.statusCode ?? "", e?.error?.code ?? "")
  const description = razorpayErrorDescription(error)
  throw new ActionError(description ? `${fallback} Razorpay said: ${description}` : fallback)
}

/**
 * Stores what Razorpay says about `subscription` on this tenant. Refuses a
 * subscription that was not created for this tenant, or that is not the one
 * the tenant currently has.
 */
async function syncSubscription(ctx: TenantContext, subscription: SubscriptionEntity) {
  if (tenantIdFromNotes(subscription.notes) !== ctx.tenant.id) {
    throw new ActionError("That subscription does not belong to this workspace.")
  }
  const change = changeFromSubscription(subscription, planFromRazorpayPlan)

  const { after, result: applied } = await mutateTenant(ctx, (row) => {
    const next = applySubscriptionChange(row.subscription, change)
    // Same reference = ignored by the mapping (a different subscription).
    return next === row.subscription
      ? { patch: null, result: false }
      : { patch: { subscription: next }, result: true }
  })
  if (applied) refreshTenant(after)
  return { applied, status: subscription.status, subscription: after.subscription }
}

export type CheckoutDetails = {
  subscriptionId: string
  /** Public key id for Razorpay Checkout. The key secret never leaves the server. */
  keyId: string
  name: string
  description: string
  prefill: { name: string; email: string }
  /** The tenant's brand color, when one is set. */
  color: string | null
}

/** Creates the Razorpay subscription that Checkout will then authorize. */
export async function startSubscriptionAction(raw: unknown) {
  return runTenantAction(
    { schema: planSchema, raw, permission: "billing.manage" },
    async ({ plan }, ctx): Promise<CheckoutDetails> => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)
      const planId = razorpayPlanId(plan)

      // Read fresh: ctx.tenant is cached.
      const { before: tenant } = await mutateTenant(ctx, () => ({ patch: null }))
      if (hasLiveSubscription(tenant.subscription)) {
        throw new ActionError(
          "This workspace already has a subscription. Change its plan instead of starting a second one."
        )
      }

      let subscription
      try {
        subscription = await getRazorpay().subscriptions.create({
          plan_id: planId,
          total_count: SUBSCRIPTION_CYCLES,
          customer_notify: 1,
          notes: { tenantId: tenant.id },
        })
      } catch (error) {
        razorpayFailure("create subscription", error, "The subscription could not be started.")
      }

      return {
        subscriptionId: subscription.id,
        keyId: razorpayKeyId(),
        name: tenant.name,
        description: `${PLANS[plan].name} plan`,
        prefill: { name: ctx.user.name, email: ctx.user.email },
        color: normalizeHex(tenant.branding.primaryColor),
      }
    }
  )
}

const verifySchema = z.object({
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_subscription_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(200),
})

/**
 * Called by the browser after Checkout succeeds. Proves the callback came
 * from Razorpay (signature), then activates the plan from the subscription as
 * the Razorpay API reports it. Does not depend on the webhook.
 */
export async function verifySubscriptionPaymentAction(raw: unknown) {
  return runTenantAction(
    { schema: verifySchema, raw, permission: "billing.manage" },
    async (input, ctx) => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)

      const valid = verifyHmacSignature(
        paymentSignaturePayload(input.razorpay_payment_id, input.razorpay_subscription_id),
        input.razorpay_signature,
        razorpayKeySecret()
      )
      if (!valid) {
        throw new ActionError(
          "The payment could not be verified. Do not pay again; use Refresh status, or contact support if this persists."
        )
      }

      let subscription
      try {
        subscription = await getRazorpay().subscriptions.fetch(input.razorpay_subscription_id)
      } catch (error) {
        razorpayFailure(
          "fetch subscription",
          error,
          "Your payment went through, but the subscription could not be confirmed yet. Do not pay again; contact support if your plan has not changed in a few minutes."
        )
      }

      const { applied, status } = await syncSubscription(ctx, subscription)
      if (!applied) {
        throw new ActionError(
          "This workspace already has a different subscription. Contact support to sort out the extra payment."
        )
      }
      return { status }
    }
  )
}

/**
 * Re-reads the workspace's subscription from Razorpay. This is how renewals
 * and cancellations are picked up when no webhook is configured.
 */
export async function refreshSubscriptionAction() {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "billing.manage" },
    async (_input, ctx) => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)
      const { before: tenant } = await mutateTenant(ctx, () => ({ patch: null }))
      const subscriptionId = tenant.subscription.razorpaySubscriptionId
      if (!subscriptionId) throw new ActionError("There is no subscription to refresh.")

      let subscription
      try {
        subscription = await getRazorpay().subscriptions.fetch(subscriptionId)
      } catch (error) {
        razorpayFailure("refresh subscription", error, "The subscription could not be refreshed.")
      }
      const { status } = await syncSubscription(ctx, subscription)
      return { status }
    }
  )
}

/** Switches the existing subscription to another plan, effective immediately. */
export async function changePlanAction(raw: unknown) {
  return runTenantAction(
    { schema: planSchema, raw, permission: "billing.manage" },
    async ({ plan }, ctx) => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)
      const planId = razorpayPlanId(plan)

      const { before: tenant } = await mutateTenant(ctx, () => ({ patch: null }))
      const subscriptionId = tenant.subscription.razorpaySubscriptionId
      if (!subscriptionId || !hasLiveSubscription(tenant.subscription)) {
        throw new ActionError("There is no active subscription to change. Subscribe to a plan first.")
      }

      let updated
      try {
        updated = await getRazorpay().subscriptions.update(subscriptionId, {
          plan_id: planId,
          schedule_change_at: "now",
        })
      } catch (error) {
        razorpayFailure(
          "change plan",
          error,
          "The plan could not be changed. Some payment methods (such as UPI) do not allow plan changes; cancel the subscription and subscribe again instead."
        )
      }
      const { subscription } = await syncSubscription(ctx, updated)
      // False if Razorpay accepted the request but has not switched the plan yet.
      return { changed: subscription.plan === plan }
    }
  )
}

/**
 * Cancels the subscription. A subscription in its paid cycle runs until the
 * cycle ends; one that has not been charged yet is cancelled right away.
 */
export async function cancelSubscriptionAction() {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "billing.manage" },
    async (_input, ctx) => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)

      const { before: tenant } = await mutateTenant(ctx, () => ({ patch: null }))
      const { razorpaySubscriptionId: subscriptionId, status } = tenant.subscription
      if (!subscriptionId || !hasLiveSubscription(tenant.subscription)) {
        throw new ActionError("There is no active subscription to cancel.")
      }

      const atCycleEnd = status === "active"
      let cancelled
      try {
        cancelled = await getRazorpay().subscriptions.cancel(subscriptionId, atCycleEnd)
      } catch (error) {
        razorpayFailure("cancel subscription", error, "The subscription could not be cancelled.")
      }
      // Immediate: this moves the workspace to Starter now. At cycle end: the
      // subscription stays active until then, and the webhook (or Refresh
      // status) records the cancellation when it happens.
      await syncSubscription(ctx, cancelled)
      return { atCycleEnd }
    }
  )
}
