import "server-only"

import { and, desc, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"
import { activities, contacts, deals, users } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import { formatRelative } from "@/lib/format"
import { dueState } from "@/features/tasks/filters"
import {
  TIMELINE_PAGE_SIZE,
  type TimelineEntry,
  type TimelinePage,
  type TimelineTarget,
} from "./types"

const uuid = z.uuid()

/** Narrows the component props to exactly one valid record id, or null. */
export function parseTimelineTarget(props: {
  contactId?: string
  dealId?: string
}): TimelineTarget | null {
  if (props.dealId && uuid.safeParse(props.dealId).success) return { dealId: props.dealId }
  if (props.contactId && uuid.safeParse(props.contactId).success) {
    return { contactId: props.contactId }
  }
  return null
}

/**
 * One page of a record's timeline, newest first. Returns null when the record
 * is not visible to this member (other tenant, or a rep's colleague's record),
 * so nothing about it leaks through its activities.
 */
export async function listTimeline(
  ctx: TenantContext,
  target: TimelineTarget,
  options: { offset: number; now: Date }
): Promise<TimelinePage | null> {
  const assignee = alias(users, "assignee")
  const tenantId = ctx.tenant.id

  const rows = await ctx.db(async (tx) => {
    const [parent] =
      "dealId" in target
        ? await tx
            .select({ id: deals.id })
            .from(deals)
            .where(and(eq(deals.id, target.dealId), eq(deals.tenantId, tenantId)))
            .limit(1)
        : await tx
            .select({ id: contacts.id })
            .from(contacts)
            .where(and(eq(contacts.id, target.contactId), eq(contacts.tenantId, tenantId)))
            .limit(1)
    if (!parent) return null

    return tx
      .select({
        id: activities.id,
        type: activities.type,
        content: activities.content,
        createdAt: activities.createdAt,
        dueDate: activities.dueDate,
        completedAt: activities.completedAt,
        authorName: users.name,
        authorEmail: users.email,
        assigneeName: assignee.name,
        assigneeEmail: assignee.email,
      })
      .from(activities)
      .leftJoin(users, eq(users.id, activities.userId))
      .leftJoin(assignee, eq(assignee.id, activities.assigneeId))
      .where(
        and(
          eq(activities.tenantId, tenantId),
          "dealId" in target
            ? eq(activities.dealId, target.dealId)
            : eq(activities.contactId, target.contactId)
        )
      )
      .orderBy(desc(activities.createdAt), desc(activities.id))
      .limit(TIMELINE_PAGE_SIZE + 1)
      .offset(options.offset)
  })
  if (!rows) return null

  const entries: TimelineEntry[] = rows.slice(0, TIMELINE_PAGE_SIZE).map((row) => ({
    id: row.id,
    type: row.type,
    content: row.content,
    authorName: row.authorName || row.authorEmail || null,
    createdAt: row.createdAt.toISOString(),
    relativeTime: formatRelative(row.createdAt, options.now),
    dueDate: row.dueDate?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    assigneeName: row.assigneeName || row.assigneeEmail || null,
    overdue: row.type === "task" && dueState(row, options.now) === "overdue",
  }))

  return { entries, hasMore: rows.length > TIMELINE_PAGE_SIZE }
}
