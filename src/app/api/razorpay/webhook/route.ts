import { eq } from "drizzle-orm"
import { tenants } from "@/db/schema"
import {
  HANDLED_EVENTS,
  applyPaidOrder,
  parseWebhookEvent,
  readPaidOrder,
  verifyHmacSignature,
  type OrderEntity,
} from "@/features/billing/payments"
import { db } from "@/lib/db"
import { planPrice } from "@/lib/plans"
import { getRazorpay, razorpayConfigured } from "@/lib/razorpay"
import { expireTenantCache, tenantSites } from "@/lib/tenant"

// Razorpay → tenants.subscription for paid plan orders. There is no user
// session here, so this runs on the system connection; the signature check is
// the authentication.
//
// This is a safety net: the Checkout callback normally applies the payment.
// The webhook covers a customer who paid and closed the tab before the page
// could confirm it. Applying an order is idempotent (keyed on the order id),
// so the callback, a retry and a duplicate delivery all converge.

const reject = (message: string, status = 400) => new Response(message, { status })
const ok = () => Response.json({ received: true })

/**
 * The order as Razorpay has it now, not as the event remembers it.
 * Falls back to the event's copy when the API cannot be asked.
 */
async function latest(fromEvent: OrderEntity): Promise<OrderEntity> {
  if (!razorpayConfigured()) return fromEvent
  try {
    return await getRazorpay().orders.fetch(fromEvent.id)
  } catch {
    return fromEvent
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("x-razorpay-signature")
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  // The signature covers the exact bytes Razorpay sent: read before parsing.
  const body = await request.text()

  // Without the secret nothing can be authenticated: refuse, never accept unsigned.
  if (!secret) return reject("Webhook is not configured.", 503)
  if (!signature) return reject("Missing signature.")
  if (!verifyHmacSignature(body, signature, secret)) return reject("Invalid signature.")

  const parsed = parseWebhookEvent(body)
  if (!parsed) return reject("Malformed payload.")
  if (!(HANDLED_EVENTS as readonly string[]).includes(parsed.event) || !parsed.order) return ok()

  try {
    const read = readPaidOrder(await latest(parsed.order), planPrice)
    if (!read.ok) {
      // Other payments on the same Razorpay account are not our business.
      if (read.problem === "wrong-amount") {
        console.error("[razorpay] paid order does not match its plan price", parsed.order.id)
      }
      return ok()
    }
    const { paid } = read

    const sites = await db.transaction(async (tx) => {
      const [tenant] = await tx
        .select({
          id: tenants.id,
          slug: tenants.slug,
          customDomain: tenants.customDomain,
          subscription: tenants.subscription,
        })
        .from(tenants)
        .where(eq(tenants.id, paid.tenantId))
        .for("update")
      if (!tenant) return null

      const next = applyPaidOrder(tenant.subscription, paid, parsed.paymentId, new Date())
      // Same reference: this order was already applied.
      if (next === tenant.subscription) return null

      await tx
        .update(tenants)
        .set({ subscription: next, updatedAt: new Date() })
        .where(eq(tenants.id, tenant.id))
      return tenantSites(tenant)
    })

    if (sites) expireTenantCache(sites, "route")
  } catch (error) {
    // A 5xx makes Razorpay retry, which is safe: handling is idempotent.
    console.error(
      "[razorpay] webhook handling failed",
      parsed.event,
      error instanceof Error ? error.message : ""
    )
    return reject("Webhook handling failed.", 500)
  }

  return ok()
}
