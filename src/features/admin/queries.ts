import "server-only"

import { count, desc, eq, ilike, or } from "drizzle-orm"
import { tenantMembers, tenants, type TenantSubscription } from "@/db/schema"
import { db } from "@/lib/db"

// Platform admin reads. System connection on purpose: this spans tenants.
// Callers must have checked isSuperAdmin first.

export const ADMIN_PAGE_SIZE = 100

export type AdminTenant = {
  id: string
  name: string
  slug: string
  customDomain: string | null
  subscription: TenantSubscription
  memberCount: number
  createdAt: Date
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`)

export async function listTenantsForAdmin(search: string): Promise<{
  tenants: AdminTenant[]
  hasMore: boolean
}> {
  const term = search.trim().slice(0, 100)
  const pattern = `%${escapeLike(term)}%`
  const rows = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      customDomain: tenants.customDomain,
      subscription: tenants.subscription,
      memberCount: count(tenantMembers.id),
      createdAt: tenants.createdAt,
    })
    .from(tenants)
    .leftJoin(tenantMembers, eq(tenantMembers.tenantId, tenants.id))
    .where(
      term
        ? or(
            ilike(tenants.name, pattern),
            ilike(tenants.slug, pattern),
            ilike(tenants.customDomain, pattern)
          )
        : undefined
    )
    .groupBy(tenants.id)
    .orderBy(desc(tenants.createdAt))
    .limit(ADMIN_PAGE_SIZE + 1)

  return { tenants: rows.slice(0, ADMIN_PAGE_SIZE), hasMore: rows.length > ADMIN_PAGE_SIZE }
}
