import "server-only"

import { count, eq, sum } from "drizzle-orm"
import { attachments, contacts, tenantMembers, tenants } from "@/db/schema"
import type { TenantContext } from "@/lib/context"

export type BillingUsage = {
  members: number
  contacts: number
  storageBytes: number
  customDomains: number
}

/** Current usage and the subscription as stored now (not the cached tenant). */
export async function getBillingOverview(ctx: TenantContext) {
  return ctx.db(async (tx) => {
    const tenantId = ctx.tenant.id
    const [tenant] = await tx
      .select({ subscription: tenants.subscription, customDomain: tenants.customDomain })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
    const [{ members }] = await tx
      .select({ members: count() })
      .from(tenantMembers)
      .where(eq(tenantMembers.tenantId, tenantId))
    const [{ contactCount }] = await tx
      .select({ contactCount: count() })
      .from(contacts)
      .where(eq(contacts.tenantId, tenantId))
    const [{ bytes }] = await tx
      .select({ bytes: sum(attachments.sizeBytes) })
      .from(attachments)
      .where(eq(attachments.tenantId, tenantId))

    const usage: BillingUsage = {
      members,
      contacts: contactCount,
      storageBytes: Number(bytes ?? 0),
      customDomains: tenant?.customDomain ? 1 : 0,
    }
    return { subscription: tenant?.subscription ?? {}, usage }
  })
}
