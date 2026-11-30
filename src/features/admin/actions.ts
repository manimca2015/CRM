"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { z } from "zod"
import { tenants } from "@/db/schema"
import { fail, zodFieldErrors, type ActionResult } from "@/lib/action"
import { getSessionUser, isSuperAdmin } from "@/lib/context"
import { db } from "@/lib/db"
import { PLAN_ORDER } from "@/lib/plans"
import { expireTenantCache, tenantSites } from "@/lib/tenant"
import { SUBSCRIPTION_STATUSES } from "@/features/billing/status"

const schema = z.object({
  tenantId: z.uuid(),
  plan: z.enum(PLAN_ORDER),
  status: z.enum(SUBSCRIPTION_STATUSES),
})

/**
 * Platform admin override of a tenant's plan and status. Not a tenant action:
 * it runs on the system connection, so the super-admin check here is the
 * whole authorization.
 */
export async function updateTenantPlanAction(raw: unknown): Promise<ActionResult> {
  try {
    const user = await getSessionUser()
    if (!user) return fail("Your session has expired. Sign in again.")
    if (!isSuperAdmin(user)) return fail("You don't have permission to do that.")

    const parsed = schema.safeParse(raw)
    if (!parsed.success) return fail("Check the highlighted fields.", zodFieldErrors(parsed.error))
    const { tenantId, plan, status } = parsed.data

    const sites = await db.transaction(async (tx) => {
      const [tenant] = await tx
        .select({
          slug: tenants.slug,
          customDomain: tenants.customDomain,
          subscription: tenants.subscription,
        })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .for("update")
      if (!tenant) return null
      await tx
        .update(tenants)
        // Replaces any paid period on record: a plan set by an admin has no end
        // date, so it does not lapse.
        .set({ subscription: { plan, status }, updatedAt: new Date() })
        .where(eq(tenants.id, tenantId))
      return tenantSites(tenant)
    })
    if (!sites) return fail("That workspace no longer exists.")

    expireTenantCache(sites)
    revalidatePath("/admin")
    return { ok: true, data: undefined }
  } catch (error) {
    unstable_rethrow(error)
    console.error("[admin]", error)
    return fail("Something went wrong. Try again.")
  }
}
