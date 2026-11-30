"use server"

import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { activities } from "@/db/schema"
import { ActionError, runTenantAction } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { can } from "@/lib/permissions"
import {
  resolveAssignee,
  resolveRecordLink,
  revalidateActivityPaths,
} from "@/features/activities/parents"
import { canManageTask } from "./filters"

// Tasks are `activities` rows with type "task". Every action re-reads the task
// inside the member's RLS-scoped transaction, so a task in another tenant, or
// one a rep cannot see, is "not found".

const content = z
  .string()
  .trim()
  .min(1, "Describe the task.")
  .max(2000, "Keep it under 2,000 characters.")

const dueDate = z.iso
  .datetime({ offset: true, error: "Enter a valid date and time." })
  .nullish()

const createSchema = z.object({
  content,
  dueDate,
  assigneeId: z.string().min(1).max(100).nullish(),
  contactId: z.uuid().nullish(),
  dealId: z.uuid().nullish(),
})

export async function createTask(raw: unknown) {
  return runTenantAction({ schema: createSchema, raw }, async (input, ctx) => {
    const result = await ctx.db(async (tx) => {
      const link = await resolveRecordLink(tx, ctx, input)
      const assigneeId = await resolveAssignee(tx, ctx, input.assigneeId)
      const [row] = await tx
        .insert(activities)
        .values({
          tenantId: ctx.tenant.id,
          userId: ctx.user.id,
          assigneeId,
          contactId: link.contactId,
          dealId: link.dealId,
          type: "task",
          content: input.content,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
        })
        .returning({ id: activities.id })
      return { id: row.id, link }
    })
    revalidateActivityPaths(result.link)
    return { id: result.id }
  })
}

async function findTask(tx: Tx, ctx: TenantContext, id: string) {
  const [task] = await tx
    .select({
      id: activities.id,
      userId: activities.userId,
      assigneeId: activities.assigneeId,
      contactId: activities.contactId,
      dealId: activities.dealId,
    })
    .from(activities)
    .where(
      and(
        eq(activities.id, id),
        eq(activities.tenantId, ctx.tenant.id),
        eq(activities.type, "task")
      )
    )
    .limit(1)
  if (!task) throw new ActionError("That task no longer exists.")
  return task
}

function assertCanManage(
  task: { userId: string | null; assigneeId: string | null },
  ctx: TenantContext
) {
  const member = { id: ctx.user.id, canAssign: can(ctx.role, "records.assign") }
  if (!canManageTask(task, member)) {
    throw new ActionError("Only the task's creator or assignee can change it.")
  }
}

const updateSchema = z.object({
  id: z.uuid(),
  content,
  dueDate,
  /** Omit to keep the current assignee. */
  assigneeId: z.string().min(1).max(100).optional(),
  /** Omit to keep the current link; `{}`-style nulls remove it. */
  link: z
    .object({ contactId: z.uuid().nullable(), dealId: z.uuid().nullable() })
    .optional(),
})

export async function updateTask(raw: unknown) {
  return runTenantAction({ schema: updateSchema, raw }, async (input, ctx) => {
    const result = await ctx.db(async (tx) => {
      const task = await findTask(tx, ctx, input.id)
      assertCanManage(task, ctx)

      const link = input.link
        ? await resolveRecordLink(tx, ctx, input.link)
        : { contactId: task.contactId, dealId: task.dealId }
      // Without records.assign the assignee cannot be changed at all.
      const assigneeId =
        input.assigneeId && can(ctx.role, "records.assign")
          ? await resolveAssignee(tx, ctx, input.assigneeId)
          : task.assigneeId

      await tx
        .update(activities)
        .set({
          content: input.content,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          assigneeId,
          contactId: link.contactId,
          dealId: link.dealId,
        })
        .where(and(eq(activities.id, task.id), eq(activities.tenantId, ctx.tenant.id)))
      return { previous: task, link }
    })
    revalidateActivityPaths(result.previous, result.link)
    return { id: input.id }
  })
}

const completeSchema = z.object({ id: z.uuid(), completed: z.boolean() })

/** Completes or reopens a task. Anyone who can see the task may do this. */
export async function setTaskCompleted(raw: unknown) {
  return runTenantAction({ schema: completeSchema, raw }, async (input, ctx) => {
    const task = await ctx.db(async (tx) => {
      const task = await findTask(tx, ctx, input.id)
      await tx
        .update(activities)
        .set({ completedAt: input.completed ? new Date() : null })
        .where(and(eq(activities.id, task.id), eq(activities.tenantId, ctx.tenant.id)))
      return task
    })
    revalidateActivityPaths(task)
    return { id: input.id, completed: input.completed }
  })
}

const deleteSchema = z.object({ id: z.uuid() })

export async function deleteTask(raw: unknown) {
  return runTenantAction({ schema: deleteSchema, raw }, async (input, ctx) => {
    const task = await ctx.db(async (tx) => {
      const task = await findTask(tx, ctx, input.id)
      assertCanManage(task, ctx)
      await tx
        .delete(activities)
        .where(and(eq(activities.id, task.id), eq(activities.tenantId, ctx.tenant.id)))
      return task
    })
    revalidateActivityPaths(task)
    return { id: input.id }
  })
}
