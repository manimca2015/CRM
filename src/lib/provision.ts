import "server-only"

import { eq } from "drizzle-orm"
import { pipelineStages, tenantMembers, tenants, type PlanId } from "@/db/schema"
import { db } from "@/lib/db"
import { isValidSlug } from "@/lib/tenant-routing"

export const DEFAULT_STAGES = [
  { name: "New", color: "#64748b", probability: 10, kind: "open" },
  { name: "Qualified", color: "#0ea5e9", probability: 25, kind: "open" },
  { name: "Proposal", color: "#8b5cf6", probability: 50, kind: "open" },
  { name: "Negotiation", color: "#f59e0b", probability: 75, kind: "open" },
  { name: "Won", color: "#16a34a", probability: 100, kind: "won" },
  { name: "Lost", color: "#dc2626", probability: 0, kind: "lost" },
] as const

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "")
}

export class SlugTakenError extends Error {}

/**
 * Creates a workspace: the tenant row, its first owner and the default
 * pipeline. Runs on the system connection because no tenant exists yet.
 */
export async function createTenantWithOwner(input: {
  name: string
  slug: string
  ownerId: string
  plan?: PlanId
}) {
  if (!isValidSlug(input.slug)) throw new SlugTakenError("That workspace URL is not available.")

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, input.slug))
      .limit(1)
    if (existing) throw new SlugTakenError("That workspace URL is already taken.")

    const [tenant] = await tx
      .insert(tenants)
      .values({
        name: input.name,
        slug: input.slug,
        subscription: { plan: input.plan ?? "starter", status: "trialing" },
        settings: { repVisibility: "own" },
      })
      .returning()

    await tx.insert(tenantMembers).values({
      tenantId: tenant.id,
      userId: input.ownerId,
      role: "owner",
    })

    await tx.insert(pipelineStages).values(
      DEFAULT_STAGES.map((stage, position) => ({
        tenantId: tenant.id,
        position,
        ...stage,
      }))
    )

    return tenant
  })
}
