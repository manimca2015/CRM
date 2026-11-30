"use server"

import { z } from "zod"
import { activities } from "@/db/schema"
import { runTenantAction } from "@/lib/action"
import { resolveRecordLink, revalidateActivityPaths } from "./parents"
import { listTimeline } from "./queries"
import { LOGGABLE_TYPES, type TimelinePage } from "./types"

const targetShape = {
  contactId: z.uuid().optional(),
  dealId: z.uuid().optional(),
}

const logSchema = z
  .object({
    ...targetShape,
    type: z.enum(LOGGABLE_TYPES),
    content: z
      .string()
      .trim()
      .min(1, "Write something first.")
      .max(5000, "Keep it under 5,000 characters."),
  })
  .refine((value) => value.contactId || value.dealId, {
    message: "Missing the record to log this against.",
    path: ["content"],
  })

/** Logs a note, call, email or meeting against a contact or deal. */
export async function logActivity(raw: unknown) {
  return runTenantAction({ schema: logSchema, raw }, async (input, ctx) => {
    const result = await ctx.db(async (tx) => {
      // The id came from the client: confirm this member can see the record.
      const link = await resolveRecordLink(tx, ctx, input)
      const [row] = await tx
        .insert(activities)
        .values({
          tenantId: ctx.tenant.id,
          userId: ctx.user.id,
          contactId: link.contactId,
          dealId: link.dealId,
          type: input.type,
          content: input.content,
        })
        .returning({ id: activities.id })
      return { id: row.id, link }
    })
    revalidateActivityPaths(result.link)
    return { id: result.id }
  })
}

const moreSchema = z
  .object({ ...targetShape, offset: z.number().int().min(0).max(100_000) })
  .refine((value) => Boolean(value.contactId) !== Boolean(value.dealId), {
    message: "Pass exactly one record.",
  })

/** Older timeline entries for the "Show more" button. */
export async function loadMoreActivities(raw: unknown) {
  return runTenantAction({ schema: moreSchema, raw }, async (input, ctx): Promise<TimelinePage> => {
    const target = input.dealId
      ? { dealId: input.dealId }
      : { contactId: input.contactId as string }
    const page = await listTimeline(ctx, target, { offset: input.offset, now: new Date() })
    return page ?? { entries: [], hasMore: false }
  })
}
