import "server-only"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import {
  tenants,
  type TenantBranding,
  type TenantSettings,
  type TenantSubscription,
} from "@/db/schema"
import { ActionError } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { expireTenantCache, tenantSites } from "@/lib/tenant"

export type TenantRow = {
  id: string
  name: string
  slug: string
  customDomain: string | null
  branding: TenantBranding
  settings: TenantSettings
  subscription: TenantSubscription
}

export type TenantPatch = Partial<
  Pick<TenantRow, "name" | "customDomain" | "branding" | "settings" | "subscription">
>

/**
 * The tenant's own row, locked for the rest of the transaction. `ctx.tenant`
 * comes from a cache; anything that decides on limits or rewrites a JSONB
 * column reads this instead, so concurrent edits to different keys (and
 * concurrent seat checks) cannot overwrite each other.
 */
export async function lockTenantRow(ctx: TenantContext, tx: Tx): Promise<TenantRow> {
  const [row] = await tx
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      customDomain: tenants.customDomain,
      branding: tenants.branding,
      settings: tenants.settings,
      subscription: tenants.subscription,
    })
    .from(tenants)
    .where(eq(tenants.id, ctx.tenant.id))
    .for("update")
  if (!row) throw new ActionError("This workspace no longer exists.")
  return row
}

/**
 * Read-modify-write of the tenant row in one transaction. `mutate` gets the
 * locked current row and returns the columns to change (or null for none).
 */
export async function mutateTenant<T = void>(
  ctx: TenantContext,
  mutate: (
    row: TenantRow,
    tx: Tx
  ) => Promise<{ patch: TenantPatch | null; result?: T }> | { patch: TenantPatch | null; result?: T }
): Promise<{ before: TenantRow; after: TenantRow; result: T }> {
  return ctx.db(async (tx) => {
    const before = await lockTenantRow(ctx, tx)
    const { patch, result } = await mutate(before, tx)
    if (patch && Object.keys(patch).length > 0) {
      await tx
        .update(tenants)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(tenants.id, ctx.tenant.id))
    }
    return { before, after: { ...before, ...patch }, result: result as T }
  })
}

/**
 * Call after committing a change to the tenant row: drops the cached tenant
 * for every host that points at it and re-renders layouts, so a new name,
 * theme or plan shows on the next render.
 */
export function refreshTenant(...rows: Array<{ slug: string; customDomain: string | null }>) {
  expireTenantCache(rows.flatMap((row) => tenantSites(row)))
  revalidatePath("/", "layout")
}

/** Postgres unique-violation, through Drizzle's error wrapping. */
export function isUniqueViolation(error: unknown) {
  const e = error as { code?: string; cause?: { code?: string } } | null
  return (e?.code ?? e?.cause?.code) === "23505"
}
