import "server-only"

import { asc, count, eq, inArray } from "drizzle-orm"
import { contactTags, tags } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import type { Tag } from "./tags"

export async function listTags(ctx: TenantContext): Promise<Array<Tag & { contactCount: number }>> {
  return ctx.db((tx) =>
    tx
      .select({ id: tags.id, name: tags.name, contactCount: count(contactTags.contactId) })
      .from(tags)
      .leftJoin(contactTags, eq(contactTags.tagId, tags.id))
      .where(eq(tags.tenantId, ctx.tenant.id))
      .groupBy(tags.id, tags.name)
      .orderBy(asc(tags.name))
  )
}

export async function tagsForContacts(
  ctx: TenantContext,
  contactIds: string[]
): Promise<Map<string, Tag[]>> {
  const result = new Map<string, Tag[]>()
  if (contactIds.length === 0) return result
  const rows = await ctx.db((tx) =>
    tx
      .select({ contactId: contactTags.contactId, id: tags.id, name: tags.name })
      .from(contactTags)
      .innerJoin(tags, eq(tags.id, contactTags.tagId))
      .where(inArray(contactTags.contactId, contactIds))
      .orderBy(asc(tags.name))
  )
  for (const row of rows) {
    const list = result.get(row.contactId) ?? []
    list.push({ id: row.id, name: row.name })
    result.set(row.contactId, list)
  }
  return result
}
