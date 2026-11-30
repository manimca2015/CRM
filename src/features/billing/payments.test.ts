import { createHmac } from "node:crypto"
import { describe, expect, it } from "vitest"
import type { PlanId } from "@/db/schema"
import {
  applyPaidOrder,
  orderSignaturePayload,
  parseWebhookEvent,
  readPaidOrder,
  verifyHmacSignature,
  type OrderEntity,
} from "./payments"

const TENANT = "3a1529d3-ce48-4f8a-bcbe-032649d05ddd"
const PRICES: Record<PlanId, number> = { starter: 249900, pro: 649900, agency: 1649900 }
const price = (plan: PlanId) => ({ amount: PRICES[plan], currency: "INR" })

const order = (over: Partial<OrderEntity> = {}): OrderEntity => ({
  id: "order_1",
  amount: 649900,
  amount_paid: 649900,
  currency: "INR",
  status: "paid",
  notes: { tenantId: TENANT, plan: "pro" },
  ...over,
})

const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(payload).digest("hex")

describe("verifyHmacSignature", () => {
  it("accepts the signature Razorpay sends after an order is paid", () => {
    const payload = orderSignaturePayload("order_1", "pay_1")
    expect(payload).toBe("order_1|pay_1")
    expect(verifyHmacSignature(payload, sign(payload, "secret"), "secret")).toBe(true)
  })

  it("rejects a signature for a different order, payment or secret", () => {
    const good = sign("order_1|pay_1", "secret")
    expect(verifyHmacSignature("order_2|pay_1", good, "secret")).toBe(false)
    expect(verifyHmacSignature("order_1|pay_2", good, "secret")).toBe(false)
    expect(verifyHmacSignature("order_1|pay_1", good, "other")).toBe(false)
  })

  it("rejects missing, truncated and non-hex signatures", () => {
    const good = sign("order_1|pay_1", "secret")
    expect(verifyHmacSignature("order_1|pay_1", null, "secret")).toBe(false)
    expect(verifyHmacSignature("order_1|pay_1", "", "secret")).toBe(false)
    expect(verifyHmacSignature("order_1|pay_1", good.slice(0, 20), "secret")).toBe(false)
    expect(verifyHmacSignature("order_1|pay_1", "zz".repeat(32), "secret")).toBe(false)
    expect(verifyHmacSignature("order_1|pay_1", good, "")).toBe(false)
  })
})

describe("readPaidOrder", () => {
  it("grants the plan named in a fully paid order of ours", () => {
    expect(readPaidOrder(order(), price)).toEqual({
      ok: true,
      paid: { tenantId: TENANT, plan: "pro", orderId: "order_1" },
    })
  })

  it("accepts amounts Razorpay sends as strings", () => {
    expect(readPaidOrder(order({ amount: "649900", amount_paid: "649900" }), price).ok).toBe(true)
  })

  it("does not grant a plan for an order that is not paid", () => {
    for (const status of ["created", "attempted"]) {
      expect(readPaidOrder(order({ status, amount_paid: 0 }), price)).toEqual({ ok: false, problem: "not-paid" })
    }
    // Marked paid but only partly paid.
    expect(readPaidOrder(order({ amount_paid: 100 }), price)).toEqual({ ok: false, problem: "not-paid" })
    expect(readPaidOrder(order({ amount_paid: undefined }), price)).toEqual({ ok: false, problem: "not-paid" })
  })

  it("does not grant an expensive plan for a cheaper plan's price", () => {
    // Paid the Starter price but the notes claim Agency.
    expect(
      readPaidOrder(order({ amount: 249900, amount_paid: 249900, notes: { tenantId: TENANT, plan: "agency" } }), price)
    ).toEqual({ ok: false, problem: "wrong-amount" })
    expect(readPaidOrder(order({ currency: "USD" }), price)).toEqual({ ok: false, problem: "wrong-amount" })
    expect(readPaidOrder(order({ amount: 1, amount_paid: 1 }), price)).toEqual({ ok: false, problem: "wrong-amount" })
  })

  it("ignores orders that are not plan orders of ours", () => {
    const notOurs = { ok: false, problem: "not-ours" }
    expect(readPaidOrder(order({ notes: [] }), price)).toEqual(notOurs)
    expect(readPaidOrder(order({ notes: undefined }), price)).toEqual(notOurs)
    expect(readPaidOrder(order({ notes: { plan: "pro" } }), price)).toEqual(notOurs)
    expect(readPaidOrder(order({ notes: { tenantId: "not-a-uuid", plan: "pro" } }), price)).toEqual(notOurs)
    expect(readPaidOrder(order({ notes: { tenantId: TENANT, plan: "enterprise" } }), price)).toEqual(notOurs)
    expect(readPaidOrder(order({ notes: { tenantId: 42, plan: "pro" } }), price)).toEqual(notOurs)
  })
})

describe("applyPaidOrder", () => {
  const now = new Date("2026-12-01T00:00:00.000Z")
  const paid = { plan: "pro" as const, orderId: "order_1" }

  it("starts a 30-day period from now for a trial workspace", () => {
    expect(applyPaidOrder({ plan: "starter", status: "trialing" }, paid, "pay_1", now)).toEqual({
      plan: "pro",
      status: "active",
      currentPeriodEnd: "2026-12-31T00:00:00.000Z",
      razorpayOrderId: "order_1",
      razorpayPaymentId: "pay_1",
    })
  })

  it("is idempotent: the same order applied twice changes nothing", () => {
    const first = applyPaidOrder({}, paid, "pay_1", now)
    const later = new Date("2026-12-05T00:00:00.000Z")
    expect(applyPaidOrder(first, paid, "pay_1", later)).toBe(first)
    // The webhook may not know the payment id; still the same order.
    expect(applyPaidOrder(first, paid, null, later)).toBe(first)
  })

  it("extends from the current end when the same plan is renewed early", () => {
    const current = { plan: "pro" as const, status: "active", currentPeriodEnd: "2026-12-10T00:00:00.000Z", razorpayOrderId: "order_0" }
    const next = applyPaidOrder(current, paid, "pay_1", now)
    expect(next.currentPeriodEnd).toBe("2027-01-09T00:00:00.000Z")
  })

  it("starts from now when the previous period already ended", () => {
    const current = { plan: "pro" as const, status: "active", currentPeriodEnd: "2026-11-01T00:00:00.000Z", razorpayOrderId: "order_0" }
    expect(applyPaidOrder(current, paid, "pay_1", now).currentPeriodEnd).toBe("2026-12-31T00:00:00.000Z")
  })

  it("starts a fresh period now when switching to a different plan", () => {
    const current = { plan: "starter" as const, status: "active", currentPeriodEnd: "2026-12-20T00:00:00.000Z", razorpayOrderId: "order_0" }
    const next = applyPaidOrder(current, paid, "pay_1", now)
    expect(next.plan).toBe("pro")
    expect(next.currentPeriodEnd).toBe("2026-12-31T00:00:00.000Z")
  })

  it("tolerates a corrupt stored end date", () => {
    const current = { plan: "pro" as const, status: "active", currentPeriodEnd: "not a date" }
    expect(applyPaidOrder(current, paid, null, now).currentPeriodEnd).toBe("2026-12-31T00:00:00.000Z")
  })
})

describe("parseWebhookEvent", () => {
  it("reads the order and payment from an order.paid event", () => {
    const body = JSON.stringify({
      event: "order.paid",
      payload: { order: { entity: order() }, payment: { entity: { id: "pay_9" } } },
    })
    expect(parseWebhookEvent(body)).toEqual({ event: "order.paid", order: order(), paymentId: "pay_9" })
  })

  it("returns null for bodies that are not an event", () => {
    expect(parseWebhookEvent("not json")).toBeNull()
    expect(parseWebhookEvent("null")).toBeNull()
    expect(parseWebhookEvent("{}")).toBeNull()
    expect(parseWebhookEvent('{"event":42}')).toBeNull()
  })

  it("returns no order when the payload has none or it is malformed", () => {
    expect(parseWebhookEvent('{"event":"payment.failed","payload":{}}')).toEqual({
      event: "payment.failed",
      order: null,
      paymentId: null,
    })
    expect(parseWebhookEvent('{"event":"order.paid","payload":{"order":{"entity":{"id":5}}}}')?.order).toBeNull()
  })
})
