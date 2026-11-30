import "server-only"

import { and, asc, desc, eq, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { activities, contacts, deals, users } from "@/db/schema"
import type { TenantContext } from "@/lib/context"
import { fullName } from "@/lib/format"
import { can } from "@/lib/permissions"
import { listContactOptions, listMemberOptions } from "@/features/shared/options"
import {
  taskFilterSpec,
  visibleTaskFilters,
  type TaskFilter,
  type TaskFilterSpec,
} from "./filters"
import type { TaskFormOptions, TaskItem } from "./types"

export const TASK_PAGE_SIZE = 200

function specConditions(ctx: TenantContext, spec: TaskFilterSpec, now: Date): SQL[] {
  const conditions: SQL[] = []
  if (spec.scope === "mine") conditions.push(eq(activities.assigneeId, ctx.user.id))
  if (spec.status === "completed") {
    conditions.push(isNotNull(activities.completedAt))
  } else {
    conditions.push(isNull(activities.completedAt))
    if (spec.status === "overdue") conditions.push(lt(activities.dueDate, now))
  }
  return conditions
}

export type TaskListResult = {
  tasks: TaskItem[]
  hasMore: boolean
  counts: Partial<Record<TaskFilter, number>>
}

/** Tasks (activities of type "task") for one filter tab, plus a count per tab. */
export async function listTasks(
  ctx: TenantContext,
  filter: TaskFilter,
  now: Date
): Promise<TaskListResult> {
  const canViewAll = can(ctx.role, "records.viewAll")
  const spec = taskFilterSpec(filter, canViewAll)
  const assignee = alias(users, "assignee")
  const isTask = and(eq(activities.tenantId, ctx.tenant.id), eq(activities.type, "task"))
  const tabs = visibleTaskFilters(canViewAll)

  const { rows, countRow } = await ctx.db(async (tx) => {
    const rows = await tx
      .select({
        id: activities.id,
        content: activities.content,
        dueDate: activities.dueDate,
        completedAt: activities.completedAt,
        createdAt: activities.createdAt,
        userId: activities.userId,
        assigneeId: activities.assigneeId,
        assigneeName: assignee.name,
        assigneeEmail: assignee.email,
        contactId: activities.contactId,
        // Null when RLS hides the contact/deal from this member.
        visibleContactId: contacts.id,
        contactFirstName: contacts.firstName,
        contactLastName: contacts.lastName,
        dealId: activities.dealId,
        visibleDealId: deals.id,
        dealTitle: deals.title,
      })
      .from(activities)
      .leftJoin(assignee, eq(assignee.id, activities.assigneeId))
      .leftJoin(
        contacts,
        and(eq(contacts.id, activities.contactId), eq(contacts.tenantId, ctx.tenant.id))
      )
      .leftJoin(deals, and(eq(deals.id, activities.dealId), eq(deals.tenantId, ctx.tenant.id)))
      .where(and(isTask, ...specConditions(ctx, spec, now)))
      .orderBy(
        ...(spec.status === "completed"
          ? [desc(activities.completedAt), desc(activities.id)]
          : [sql`${activities.dueDate} asc nulls last`, desc(activities.createdAt), asc(activities.id)])
      )
      .limit(TASK_PAGE_SIZE + 1)

    const countColumns = Object.fromEntries(
      tabs.map((tab) => [
        tab,
        sql<number>`count(*) filter (where ${and(
          ...specConditions(ctx, taskFilterSpec(tab, canViewAll), now)
        )})::int`,
      ])
    ) as Record<TaskFilter, SQL<number>>
    const [countRow] = await tx.select(countColumns).from(activities).where(isTask)

    return { rows, countRow }
  })

  const tasks: TaskItem[] = rows.slice(0, TASK_PAGE_SIZE).map((row) => ({
    id: row.id,
    content: row.content,
    dueDate: row.dueDate?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    userId: row.userId,
    assigneeId: row.assigneeId,
    assigneeName: row.assigneeName || row.assigneeEmail || null,
    contact: row.contactId
      ? {
          id: row.contactId,
          name: row.visibleContactId
            ? fullName({
                firstName: row.contactFirstName ?? "",
                lastName: row.contactLastName ?? "",
              })
            : null,
        }
      : null,
    deal: row.dealId
      ? { id: row.dealId, name: row.visibleDealId ? row.dealTitle : null }
      : null,
  }))

  return { tasks, hasMore: rows.length > TASK_PAGE_SIZE, counts: countRow ?? {} }
}

/** Picker options for the task form. Contacts and deals are RLS-scoped. */
export async function getTaskFormOptions(ctx: TenantContext): Promise<TaskFormOptions> {
  const [members, contactOptions, dealOptions] = await Promise.all([
    can(ctx.role, "records.assign") ? listMemberOptions(ctx) : Promise.resolve([]),
    listContactOptions(ctx),
    ctx.db((tx) =>
      tx
        .select({ id: deals.id, title: deals.title })
        .from(deals)
        .where(eq(deals.tenantId, ctx.tenant.id))
        .orderBy(asc(deals.title))
        .limit(1000)
    ),
  ])
  return {
    members: members.map((member) => ({ id: member.id, name: member.name })),
    contacts: contactOptions.map((contact) => ({ id: contact.id, label: fullName(contact) })),
    deals: dealOptions.map((deal) => ({ id: deal.id, label: deal.title })),
  }
}
