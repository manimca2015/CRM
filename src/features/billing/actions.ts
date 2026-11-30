"use server"

import { z } from "zod"
import { mutateTenant, refreshTenant } from "@/features/settings/tenant-row"
import { ActionError, runTenantAction } from "@/lib/action"
import { normalizeHex } from "@/lib/branding"
import type { TenantContext } from "@/lib/context"
import { BILLING_PERIOD_DAYS, PLANS, PLAN_ORDER, planPrice } from "@/lib/plans"
import {
  getRazorpay,
  razorpayConfigured,
  razorpayErrorDescription,
  razorpayKeyId,
  razorpayKeySecret,
} from "@/lib/razorpay"
import {
  applyPaidOrder,
  orderSignaturePayload,
  readPaidOrder,
  verifyHmacSignature,
  type OrderEntity,
} from "./payments"

// Billing actions (billing.manage). A workspace pays for 30 days of a plan
// with a one-time Razorpay order. `tenants.subscription` is only ever written
// from an order fetched from the Razorpay API on the server, checked to be
// paid, for this tenant, and for exactly the plan's price. Nothing the browser
// sends is trusted beyond identifying which order to fetch.

const NOT_CONFIGURED = "Billing is not set up for this platform yet."

const planSchema = z.object({ plan: z.enum(PLAN_ORDER) })

/** Logs a Razorpay failure (never the keys) and turns it into a user-facing error. */
function razorpayFailure(scope: string, error: unknown, fallback: string): never {
  const e = error as { statusCode?: number; error?: { code?: string } } | null
  console.error(`[billing] ${scope} failed`, e?.statusCode ?? "", e?.error?.code ?? "")
  const description = razorpayErrorDescription(error)
  throw new ActionError(description ? `${fallback} Razorpay said: ${description}` : fallback)
}

export type CheckoutDetails = {
  orderId: string
  /** Public key id for Razorpay Checkout. The key secret never leaves the server. */
  keyId: string
  amount: number
  currency: string
  name: string
  description: string
  prefill: { name: string; email: string }
  /** The tenant's brand color, when one is set. */
  color: string | null
}

/** Creates the Razorpay order that Checkout will then collect payment for. */
export async function startPlanPaymentAction(raw: unknown) {
  return runTenantAction(
    { schema: planSchema, raw, permission: "billing.manage" },
    async ({ plan }, ctx): Promise<CheckoutDetails> => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)
      const { amount, currency } = planPrice(plan)

      let order
      try {
        order = await getRazorpay().orders.create({
          amount,
          currency,
          // Razorpay caps receipts at 40 characters.
          receipt: `${plan}-${ctx.tenant.id.slice(0, 8)}-${Date.now().toString(36)}`,
          notes: { tenantId: ctx.tenant.id, plan },
        })
      } catch (error) {
        razorpayFailure("create order", error, "The payment could not be started.")
      }

      // Remember the order, so a payment whose confirmation never reached this
      // page (closed tab, lost connection) can still be found and applied.
      await mutateTenant(ctx, (row) => ({
        patch: { subscription: { ...row.subscription, pendingOrderId: order.id } },
      }))

      return {
        orderId: order.id,
        keyId: razorpayKeyId(),
        amount,
        currency,
        name: ctx.tenant.name,
        description: `${PLANS[plan].name} plan, ${BILLING_PERIOD_DAYS} days`,
        prefill: { name: ctx.user.name, email: ctx.user.email },
        color: normalizeHex(ctx.tenant.branding.primaryColor),
      }
    }
  )
}

/**
 * Fetches `orderId` from Razorpay and, if it is a paid plan order of this
 * workspace, applies it. Safe to call any number of times for one order.
 */
async function applyOrder(ctx: TenantContext, orderId: string, paymentId: string | null) {
  let order: OrderEntity
  try {
    order = await getRazorpay().orders.fetch(orderId)
  } catch (error) {
    razorpayFailure(
      "fetch order",
      error,
      "The payment could not be confirmed yet. Do not pay again; use Check payment in a minute."
    )
  }

  const read = readPaidOrder(order, planPrice)
  if (!read.ok) {
    if (read.problem === "not-paid") return { paid: false as const }
    // Never reveal whether some other order exists.
    throw new ActionError("That payment does not belong to this workspace.")
  }
  if (read.paid.tenantId !== ctx.tenant.id) {
    throw new ActionError("That payment does not belong to this workspace.")
  }

  const { after, result: changed } = await mutateTenant(ctx, (row) => {
    const next = applyPaidOrder(row.subscription, read.paid, paymentId, new Date())
    // Same reference = this order was already applied.
    if (next === row.subscription) {
      // Still clear a stale pending marker for it.
      if (row.subscription.pendingOrderId !== orderId) return { patch: null, result: false }
      const rest = { ...row.subscription }
      delete rest.pendingOrderId
      return { patch: { subscription: rest }, result: false }
    }
    return { patch: { subscription: next }, result: true }
  })
  if (changed) refreshTenant(after)
  return {
    paid: true as const,
    plan: read.paid.plan,
    periodEnd: after.subscription.currentPeriodEnd ?? null,
  }
}

const verifySchema = z.object({
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(200),
})

/**
 * Called by the browser after Checkout succeeds. Proves the callback came
 * from Razorpay (signature), then activates the plan from the order as the
 * Razorpay API reports it. Does not depend on the webhook.
 */
export async function verifyPlanPaymentAction(raw: unknown) {
  return runTenantAction(
    { schema: verifySchema, raw, permission: "billing.manage" },
    async (input, ctx) => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)

      const valid = verifyHmacSignature(
        orderSignaturePayload(input.razorpay_order_id, input.razorpay_payment_id),
        input.razorpay_signature,
        razorpayKeySecret()
      )
      if (!valid) {
        throw new ActionError(
          "The payment could not be verified. Do not pay again; use Check payment, or contact support if this persists."
        )
      }

      const result = await applyOrder(ctx, input.razorpay_order_id, input.razorpay_payment_id)
      if (!result.paid) {
        throw new ActionError(
          "Razorpay has not marked this payment as complete yet. Do not pay again; use Check payment in a minute."
        )
      }
      return { plan: result.plan, periodEnd: result.periodEnd }
    }
  )
}

/**
 * Re-checks the last payment this workspace started. This is how a payment is
 * picked up when its confirmation never reached the page and no webhook is
 * configured.
 */
export async function checkPendingPaymentAction() {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "billing.manage" },
    async (_input, ctx) => {
      if (!razorpayConfigured()) throw new ActionError(NOT_CONFIGURED)
      const { before: tenant } = await mutateTenant(ctx, () => ({ patch: null }))
      const orderId = tenant.subscription.pendingOrderId
      if (!orderId) throw new ActionError("There is no payment waiting to be checked.")

      const result = await applyOrder(ctx, orderId, null)
      return result.paid
        ? { paid: true as const, plan: result.plan, periodEnd: result.periodEnd }
        : { paid: false as const }
    }
  )
}
