"use server"

import { and, asc, count, eq, ne, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { contactTags, contacts, tags } from "@/db/schema"
import { dbErrorCode } from "@/features/csv/db-error"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { findTagByName, normalizeTagName, TAG_LIMITS, tagNameError, type Tag } from "./tags"

const FAILED = "Couldn't save the tag. Try again."

/** Never let raw DB errors (which can carry tag names as params) reach the generic logger. */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (err) {
    if (err instanceof ActionError) throw err
    // Re-throw framework control-flow errors untouched.
    if (err instanceof Error && "digest" in err) throw err
    console.warn("[tags] failed", { code: dbErrorCode(err) })
    throw new ActionError(FAILED)
  }
}

function revalidateContact(contactId: string) {
  revalidatePath("/contacts")
  revalidatePath(`/contacts/${contactId}`)
}

const addSchema = z
  .object({
    contactId: z.uuid(),
    tagId: z.uuid().optional(),
    name: z.string().max(500).optional(),
  })
  .refine((v) => (v.tagId === undefined) !== (v.name === undefined), {
    message: "Choose a tag.",
  })

export async function addContactTag(raw: {
  contactId: string
  tagId?: string
  name?: string
}): Promise<ActionResult<Tag>> {
  return runTenantAction({ schema: addSchema, raw }, async (input, ctx) =>
    guarded(async () => {
      let name = ""
      if (input.name !== undefined) {
        const message = tagNameError(input.name)
        if (message) throw new ActionError(message)
        name = normalizeTagName(input.name)
      }

      const tag = await ctx.db(async (tx) => {
        const [contact] = await tx
          .select({ id: contacts.id })
          .from(contacts)
          .where(eq(contacts.id, input.contactId))
          .limit(1)
        if (!contact) throw new ActionError("Contact not found.")

        let tag: Tag | undefined
        if (input.tagId) {
          ;[tag] = await tx
            .select({ id: tags.id, name: tags.name })
            .from(tags)
            .where(eq(tags.id, input.tagId))
            .limit(1)
          if (!tag) throw new ActionError("That tag no longer exists.")
        }

        const [{ n: onContact }] = await tx
          .select({ n: count() })
          .from(contactTags)
          .where(eq(contactTags.contactId, input.contactId))
        const alreadyOn = tag
          ? (
              await tx
                .select({ id: contactTags.tagId })
                .from(contactTags)
                .where(and(eq(contactTags.contactId, input.contactId), eq(contactTags.tagId, tag.id)))
                .limit(1)
            ).length > 0
          : false
        if (alreadyOn && tag) return tag

        if (!tag) {
          const existing = await tx
            .select({ id: tags.id, name: tags.name })
            .from(tags)
            .orderBy(asc(tags.name))
          tag = findTagByName(existing, name)
          if (tag) {
            const [on] = await tx
              .select({ id: contactTags.tagId })
              .from(contactTags)
              .where(and(eq(contactTags.contactId, input.contactId), eq(contactTags.tagId, tag.id)))
              .limit(1)
            if (on) return tag
          } else {
            if (existing.length >= TAG_LIMITS.perTenant) {
              throw new ActionError(`This workspace has reached ${TAG_LIMITS.perTenant} tags.`)
            }
          }
        }

        if (onContact >= TAG_LIMITS.perContact) {
          throw new ActionError(`A contact can have at most ${TAG_LIMITS.perContact} tags.`)
        }

        if (!tag) {
          const [created] = await tx
            .insert(tags)
            .values({ tenantId: ctx.tenant.id, name })
            .onConflictDoNothing()
            .returning({ id: tags.id, name: tags.name })
          if (created) tag = created
          else {
            // Lost a race with another create of the same name: reuse theirs.
            const all = await tx.select({ id: tags.id, name: tags.name }).from(tags)
            tag = findTagByName(all, name)
            if (!tag) throw new ActionError(FAILED)
          }
        }

        await tx
          .insert(contactTags)
          .values({
            tenantId: ctx.tenant.id,
            contactId: input.contactId,
            tagId: tag.id,
            createdBy: ctx.user.id,
          })
          .onConflictDoNothing()
        return tag
      })

      revalidateContact(input.contactId)
      return tag
    })
  )
}

const removeSchema = z.object({ contactId: z.uuid(), tagId: z.uuid() })

export async function removeContactTag(raw: {
  contactId: string
  tagId: string
}): Promise<ActionResult<void>> {
  return runTenantAction({ schema: removeSchema, raw }, async (input, ctx) =>
    guarded(async () => {
      await ctx.db(async (tx) => {
        await tx
          .delete(contactTags)
          .where(and(eq(contactTags.contactId, input.contactId), eq(contactTags.tagId, input.tagId)))
      })
      revalidateContact(input.contactId)
    })
  )
}

const renameSchema = z.object({ tagId: z.uuid(), name: z.string().max(500) })

export async function renameTag(raw: { tagId: string; name: string }): Promise<ActionResult<Tag>> {
  return runTenantAction(
    { schema: renameSchema, raw, permission: "settings.manage" },
    async (input, ctx) =>
      guarded(async () => {
        const message = tagNameError(input.name)
        if (message) throw new ActionError(message)
        const name = normalizeTagName(input.name)

        const tag = await ctx.db(async (tx) => {
          const clash = await tx
            .select({ id: tags.id })
            .from(tags)
            .where(and(ne(tags.id, input.tagId), sql`lower(${tags.name}) = ${name.toLowerCase()}`))
            .limit(1)
          if (clash.length > 0) throw new ActionError("A tag with that name already exists.")

          const [updated] = await tx
            .update(tags)
            .set({ name })
            .where(eq(tags.id, input.tagId))
            .returning({ id: tags.id, name: tags.name })
          if (!updated) throw new ActionError("That tag no longer exists.")
          return updated
        })

        revalidatePath("/settings/tags")
        revalidatePath("/contacts")
        return tag
      })
  )
}

const deleteSchema = z.object({ tagId: z.uuid() })

export async function deleteTag(raw: { tagId: string }): Promise<ActionResult<void>> {
  return runTenantAction(
    { schema: deleteSchema, raw, permission: "settings.manage" },
    async (input, ctx) =>
      guarded(async () => {
        // contact_tags rows go with it via the FK cascade.
        await ctx.db(async (tx) => {
          await tx.delete(tags).where(eq(tags.id, input.tagId))
        })
        revalidatePath("/settings/tags")
        revalidatePath("/contacts")
      })
  )
}
