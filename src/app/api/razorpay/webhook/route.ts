import { eq } from "drizzle-orm"
import { tenants } from "@/db/schema"
import {
  applySubscriptionChange,
  changeFromSubscription,
  isHandledEvent,
  parseWebhookEvent,
  verifyHmacSignature,
  type SubscriptionEntity,
} from "@/features/billing/razorpay-events"
import { db } from "@/lib/db"
import { planFromRazorpayPlan } from "@/lib/plans"
import { getRazorpay, razorpayConfigured } from "@/lib/razorpay"
import { expireTenantCache, tenantSites } from "@/lib/tenant"

// Razorpay → tenants.subscription. There is no user session here, so this runs
// on the system connection; the signature check is the authentication.
//
// Idempotency: nothing is recorded per event. Each delivery re-reads the
// subscription from Razorpay and writes the state it finds, so a duplicate or
// out-of-order delivery converges on the same row.

const reject = (message: string, status = 400) => new Response(message, { status })

/**
 * The subscription as Razorpay has it now, not as the event remembers it.
 * Falls back to the event's copy when the API cannot be asked.
 */
async function latest(fromEvent: SubscriptionEntity): Promise<SubscriptionEntity> {
  if (!razorpayConfigured()) return fromEvent
  try {
    return await getRazorpay().subscriptions.fetch(fromEvent.id)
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
  if (!isHandledEvent(parsed.event) || !parsed.subscription) {
    return Response.json({ received: true })
  }

  try {
    const change = changeFromSubscription(await latest(parsed.subscription), planFromRazorpayPlan)
    // Only subscriptions we created carry a tenant id; ignore the rest.
    if (!change.tenantId) return Response.json({ received: true })
    const tenantId = change.tenantId

    const sites = await db.transaction(async (tx) => {
      const [tenant] = await tx
        .select({
          id: tenants.id,
          slug: tenants.slug,
          customDomain: tenants.customDomain,
          subscription: tenants.subscription,
        })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .for("update")
      if (!tenant) return null

      // Unchanged reference: the event is for a subscription that is not this
      // tenant's current one, and must not touch it.
      const next = applySubscriptionChange(tenant.subscription, change)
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

  return Response.json({ received: true })
}
