import "server-only"

import { activities } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"

/**
 * Appends an audit-log entry ("Stage changed from New to Qualified") to a
 * contact's and/or deal's timeline. Call it inside the same `ctx.db`
 * transaction as the change it records, so the log cannot disagree with the data.
 */
export async function logSystemActivity(
  tx: Tx,
  ctx: TenantContext,
  entry: {
    contactId?: string | null
    dealId?: string | null
    content: string
    metadata?: Record<string, unknown>
  }
) {
  await tx.insert(activities).values({
    tenantId: ctx.tenant.id,
    userId: ctx.user.id,
    contactId: entry.contactId ?? null,
    dealId: entry.dealId ?? null,
    type: "system",
    content: entry.content,
    metadata: entry.metadata ?? {},
  })
}
