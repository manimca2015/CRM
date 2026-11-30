import { createHmac } from "node:crypto"
import { describe, expect, it } from "vitest"
import {
  applySubscriptionChange,
  changeFromSubscription,
  isHandledEvent,
  parseWebhookEvent,
  paymentSignaturePayload,
  tenantIdFromNotes,
  verifyHmacSignature,
} from "./razorpay-events"

const TENANT = "3f0e7c0a-3b1f-4c1e-9d55-1a2b3c4d5e6f"
const OTHER_TENANT = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d"
const planFromPlanId = (id: string | null | undefined) =>
  id === "plan_pro" ? ("pro" as const) : id === "plan_agency" ? ("agency" as const) : null

const entity = (overrides: Record<string, unknown> = {}) => ({
  id: "sub_1",
  plan_id: "plan_pro",
  customer_id: "cust_1",
  status: "active",
  current_end: 1_800_000_000,
  notes: { tenantId: TENANT },
  ...overrides,
})

const sign = (body: string, secret: string) =>
  createHmac("sha256", secret).update(body).digest("hex")

describe("signatures", () => {
  const body = JSON.stringify({ event: "subscription.charged" })

  it("accepts the HMAC-SHA256 of the exact body", () => {
    expect(verifyHmacSignature(body, sign(body, "whsec"), "whsec")).toBe(true)
  })

  it("rejects a bad, truncated, missing or wrong-secret signature", () => {
    expect(verifyHmacSignature(body, sign(body, "other"), "whsec")).toBe(false)
    expect(verifyHmacSignature(body, sign(body, "whsec").slice(0, 10), "whsec")).toBe(false)
    expect(verifyHmacSignature(body, "", "whsec")).toBe(false)
    expect(verifyHmacSignature(body, null, "whsec")).toBe(false)
    expect(verifyHmacSignature(body, "not-hex-at-all", "whsec")).toBe(false)
    expect(verifyHmacSignature(body, sign(body, ""), "")).toBe(false)
  })

  it("rejects a valid signature for a different body", () => {
    expect(verifyHmacSignature(`${body} `, sign(body, "whsec"), "whsec")).toBe(false)
  })

  it("builds the checkout payload as payment_id|subscription_id", () => {
    expect(paymentSignaturePayload("pay_1", "sub_1")).toBe("pay_1|sub_1")
  })
})

describe("webhook parsing", () => {
  it("knows which events it handles", () => {
    for (const name of [
      "authenticated",
      "activated",
      "charged",
      "pending",
      "halted",
      "cancelled",
      "completed",
      "paused",
      "resumed",
      "updated",
    ]) {
      expect(isHandledEvent(`subscription.${name}`), name).toBe(true)
    }
    expect(isHandledEvent("payment.captured")).toBe(false)
  })

  it("extracts the event name and subscription entity", () => {
    const body = JSON.stringify({
      entity: "event",
      event: "subscription.activated",
      payload: { subscription: { entity: entity() } },
    })
    expect(parseWebhookEvent(body)).toEqual({ event: "subscription.activated", subscription: entity() })
  })

  it("returns null for junk and for payloads without a usable subscription", () => {
    expect(parseWebhookEvent("not json")).toBeNull()
    expect(parseWebhookEvent("null")).toBeNull()
    expect(parseWebhookEvent(JSON.stringify({ event: 7 }))).toBeNull()
    expect(
      parseWebhookEvent(JSON.stringify({ event: "subscription.charged", payload: {} }))
    ).toEqual({ event: "subscription.charged", subscription: null })
    expect(
      parseWebhookEvent(
        JSON.stringify({
          event: "subscription.charged",
          payload: { subscription: { entity: { id: 5, status: "active" } } },
        })
      )
    ).toEqual({ event: "subscription.charged", subscription: null })
  })

  it("reads the tenant id from notes, only when it is a uuid", () => {
    expect(tenantIdFromNotes({ tenantId: TENANT })).toBe(TENANT)
    expect(tenantIdFromNotes({ tenantId: "'; drop table tenants" })).toBeNull()
    expect(tenantIdFromNotes({ tenantId: 42 })).toBeNull()
    // Razorpay sends an empty array when there are no notes.
    expect(tenantIdFromNotes([])).toBeNull()
    expect(tenantIdFromNotes(undefined)).toBeNull()
  })
})

describe("subscription mapping", () => {
  it("maps an active subscription", () => {
    expect(changeFromSubscription(entity(), planFromPlanId)).toEqual({
      tenantId: TENANT,
      subscriptionId: "sub_1",
      ended: false,
      patch: {
        plan: "pro",
        status: "active",
        razorpaySubscriptionId: "sub_1",
        razorpayCustomerId: "cust_1",
        currentPeriodEnd: new Date(1_800_000_000 * 1000).toISOString(),
      },
    })
  })

  it("keeps the current plan for an unknown plan id", () => {
    const change = changeFromSubscription(entity({ plan_id: "plan_unknown" }), planFromPlanId)
    expect(change.patch).not.toHaveProperty("plan")
    expect(applySubscriptionChange({ plan: "agency", status: "trialing" }, change).plan).toBe("agency")
  })

  it("tolerates a subscription that has not started (no period, no customer)", () => {
    const change = changeFromSubscription(
      entity({ status: "authenticated", current_end: null, customer_id: null }),
      planFromPlanId
    )
    expect(change.patch).toEqual({
      plan: "pro",
      status: "authenticated",
      razorpaySubscriptionId: "sub_1",
    })
  })

  it("falls back to the starter plan when the subscription is over", () => {
    for (const status of ["cancelled", "completed", "expired"]) {
      const change = changeFromSubscription(entity({ status }), planFromPlanId)
      expect(change.ended).toBe(true)
      const result = applySubscriptionChange(
        {
          plan: "pro",
          status: "active",
          razorpaySubscriptionId: "sub_1",
          razorpayCustomerId: "cust_1",
          currentPeriodEnd: "2027-01-01T00:00:00.000Z",
        },
        change
      )
      expect(result).toEqual({ plan: "starter", status, razorpayCustomerId: "cust_1" })
      expect("razorpaySubscriptionId" in result).toBe(false)
    }
  })

  it("keeps paused and halted subscriptions attached, with their status", () => {
    for (const status of ["paused", "halted", "pending"]) {
      const result = applySubscriptionChange(
        { plan: "pro", status: "active", razorpaySubscriptionId: "sub_1" },
        changeFromSubscription(entity({ status }), planFromPlanId)
      )
      expect(result.status).toBe(status)
      expect(result.plan).toBe("pro")
      expect(result.razorpaySubscriptionId).toBe("sub_1")
    }
  })

  it("is idempotent", () => {
    const change = changeFromSubscription(entity(), planFromPlanId)
    const once = applySubscriptionChange({ plan: "starter", status: "trialing" }, change)
    expect(applySubscriptionChange(once, change)).toEqual(once)
  })

  it("ignores an event for a subscription that is not the tenant's current one", () => {
    const current = { plan: "agency" as const, status: "active", razorpaySubscriptionId: "sub_2" }
    expect(applySubscriptionChange(current, changeFromSubscription(entity(), planFromPlanId))).toBe(
      current
    )
    expect(
      applySubscriptionChange(
        current,
        changeFromSubscription(entity({ status: "cancelled" }), planFromPlanId)
      )
    ).toBe(current)
  })

  it("ignores the end of a subscription the tenant never had", () => {
    const current = { plan: "pro" as const, status: "trialing" }
    expect(
      applySubscriptionChange(
        current,
        changeFromSubscription(entity({ status: "cancelled" }), planFromPlanId)
      )
    ).toBe(current)
  })

  it("carries no tenant when the notes name none; the tenant id is the caller's lookup key", () => {
    expect(changeFromSubscription(entity({ notes: [] }), planFromPlanId).tenantId).toBeNull()
    expect(
      changeFromSubscription(entity({ notes: { tenantId: OTHER_TENANT } }), planFromPlanId).tenantId
    ).toBe(OTHER_TENANT)
  })
})
