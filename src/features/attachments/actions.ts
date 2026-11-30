"use server"

import { and, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { attachments, contacts, deals } from "@/db/schema"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import type { TenantContext } from "@/lib/context"
import type { Tx } from "@/lib/db"
import { tenantStorageBytes } from "@/features/shared/usage"
import { can } from "@/lib/permissions"
import { limitMessage, withinLimit } from "@/lib/plans"
import {
  MAX_ATTACHMENT_BYTES,
  attachmentKey,
  deleteObject,
  headObject,
  keyBelongsToTenant,
  presignDownload,
  presignUpload,
  tenantPrefix,
} from "@/lib/storage"
import {
  MAX_FILE_NAME_LENGTH,
  baseMimeType,
  bytesToMb,
  isAllowedMimeType,
  keyIsInFolder,
  uploadProblem,
} from "./rules"

const parentFields = {
  dealId: z.uuid().optional(),
  contactId: z.uuid().optional(),
}
const exactlyOneParent = (value: { dealId?: string; contactId?: string }) =>
  Boolean(value.dealId) !== Boolean(value.contactId)
const ONE_PARENT = { message: "Attach the file to one deal or one contact." }

const requestSchema = z
  .object({
    ...parentFields,
    fileName: z.string().trim().min(1).max(MAX_FILE_NAME_LENGTH),
    mimeType: z.string().trim().max(200),
    sizeBytes: z.number().int(),
  })
  .refine(exactlyOneParent, ONE_PARENT)

const confirmSchema = z
  .object({
    ...parentFields,
    key: z.string().min(1).max(1024),
    fileName: z.string().trim().min(1).max(MAX_FILE_NAME_LENGTH),
  })
  .refine(exactlyOneParent, ONE_PARENT)

const idSchema = z.object({ attachmentId: z.uuid() })

type Parent = {
  ref: { dealId: string } | { contactId: string }
  /** Key prefix every object of this record lives under. */
  folder: string
  /** User-facing page that shows the record. */
  path: string
}

/**
 * Confirms the deal/contact exists in this tenant and that this member can
 * see it (RLS hides other reps' records), so nobody attaches files to, or
 * confirms uploads for, a record that is not theirs.
 */
async function resolveParent(
  tx: Tx,
  ctx: TenantContext,
  input: { dealId?: string; contactId?: string }
): Promise<Parent> {
  const tenantId = ctx.tenant.id
  if (input.dealId) {
    const [deal] = await tx
      .select({ id: deals.id })
      .from(deals)
      .where(and(eq(deals.id, input.dealId), eq(deals.tenantId, tenantId)))
      .limit(1)
    if (!deal) throw new ActionError("That deal no longer exists, or you don't have access to it.")
    return {
      ref: { dealId: deal.id },
      folder: `${tenantPrefix(tenantId)}deals/${deal.id}/`,
      path: `/deals/${deal.id}`,
    }
  }
  const [contact] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.id, input.contactId!), eq(contacts.tenantId, tenantId)))
    .limit(1)
  if (!contact) throw new ActionError("That contact no longer exists, or you don't have access to it.")
  return {
    ref: { contactId: contact.id },
    folder: `${tenantPrefix(tenantId)}contacts/${contact.id}/`,
    path: `/contacts/${contact.id}`,
  }
}

/** Bytes of attachments in the whole workspace (not just what this member can see). */
const storageUsedBytes = (tx: Tx) => tenantStorageBytes(tx)

function assertQuota(ctx: TenantContext, usedBytes: number, addingBytes: number) {
  const { subscription } = ctx.tenant
  if (!withinLimit(subscription, "storageMb", bytesToMb(usedBytes), bytesToMb(addingBytes))) {
    throw new ActionError(limitMessage(subscription, "storageMb"))
  }
}

async function removeObject(key: string) {
  await deleteObject(key).catch((error) =>
    console.error("[attachments] could not delete object", key, error)
  )
}

function dbErrorCode(error: unknown) {
  const e = error as { code?: string; cause?: { code?: string } } | null
  return e?.code ?? e?.cause?.code
}

/**
 * Step 1 of an upload: validates the file the browser says it has and returns
 * a short-lived URL to PUT it to. Nothing is recorded until `confirmUpload`.
 */
export async function requestUpload(
  raw: unknown
): Promise<ActionResult<{ url: string; key: string }>> {
  return runTenantAction({ schema: requestSchema, raw }, async (input, ctx) => {
    const problem = uploadProblem(input, MAX_ATTACHMENT_BYTES)
    if (problem) throw new ActionError(problem)

    const parent = await ctx.db(async (tx) => {
      const found = await resolveParent(tx, ctx, input)
      assertQuota(ctx, await storageUsedBytes(tx), input.sizeBytes)
      return found
    })

    const key = attachmentKey(ctx.tenant.id, parent.ref, input.fileName)
    if (!keyBelongsToTenant(key, ctx.tenant.id)) throw new ActionError("Upload could not be prepared.")
    const url = await presignUpload(key, baseMimeType(input.mimeType))
    return { url, key }
  })
}

/**
 * Step 2: the browser says the PUT finished. Nothing it claimed is trusted:
 * the key must sit in this tenant's folder for a record this member can see,
 * and the size and type come from the object itself.
 */
export async function confirmUpload(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction({ schema: confirmSchema, raw }, async (input, ctx) => {
    const tenantId = ctx.tenant.id
    const { key } = input
    const invalidName = uploadProblem(
      { fileName: input.fileName, mimeType: "application/pdf", sizeBytes: 1 },
      MAX_ATTACHMENT_BYTES
    )
    if (invalidName) throw new ActionError(invalidName)

    if (!keyBelongsToTenant(key, tenantId)) {
      throw new ActionError("That upload doesn't belong to this workspace.")
    }

    const { parent, alreadyRecorded } = await ctx.db(async (tx) => {
      const parent = await resolveParent(tx, ctx, input)
      const [existing] = await tx
        .select({ id: attachments.id })
        .from(attachments)
        .where(and(eq(attachments.storageKey, key), eq(attachments.tenantId, tenantId)))
        .limit(1)
      return { parent, alreadyRecorded: Boolean(existing) }
    })
    if (!keyIsInFolder(key, parent.folder)) {
      throw new ActionError("That upload doesn't belong to this record.")
    }
    // Never fall through to the clean-up paths below for a file that is
    // already attached: they delete the object.
    if (alreadyRecorded) throw new ActionError("That file is already attached.")

    const head = await headObject(key)
    if (!head) {
      throw new ActionError("The upload didn't finish. Try attaching the file again.")
    }
    if (head.sizeBytes <= 0 || head.sizeBytes > MAX_ATTACHMENT_BYTES) {
      await removeObject(key)
      throw new ActionError(
        uploadProblem(
          { fileName: input.fileName, mimeType: "application/pdf", sizeBytes: head.sizeBytes },
          MAX_ATTACHMENT_BYTES
        ) ?? "That file can't be attached."
      )
    }
    if (!isAllowedMimeType(head.mimeType)) {
      await removeObject(key)
      throw new ActionError("That file type isn't supported.")
    }

    let id: string
    try {
      id = await ctx.db(async (tx) => {
        assertQuota(ctx, await storageUsedBytes(tx), head.sizeBytes)
        const [created] = await tx
          .insert(attachments)
          .values({
            tenantId,
            dealId: "dealId" in parent.ref ? parent.ref.dealId : null,
            contactId: "contactId" in parent.ref ? parent.ref.contactId : null,
            uploadedBy: ctx.user.id,
            storageKey: key,
            fileName: input.fileName,
            mimeType: baseMimeType(head.mimeType),
            sizeBytes: head.sizeBytes,
          })
          .returning({ id: attachments.id })
        return created.id
      })
    } catch (error) {
      // 23505: a concurrent confirm recorded this key first; the object is in use.
      if (dbErrorCode(error) === "23505") throw new ActionError("That file is already attached.")
      await removeObject(key)
      throw error
    }

    revalidatePath(parent.path)
    return { id }
  })
}

async function loadAttachment(tx: Tx, ctx: TenantContext, attachmentId: string) {
  const [row] = await tx
    .select({
      id: attachments.id,
      storageKey: attachments.storageKey,
      fileName: attachments.fileName,
      uploadedBy: attachments.uploadedBy,
      dealId: attachments.dealId,
      contactId: attachments.contactId,
    })
    .from(attachments)
    .where(and(eq(attachments.id, attachmentId), eq(attachments.tenantId, ctx.tenant.id)))
    .limit(1)
  if (!row) throw new ActionError("That file no longer exists, or you don't have access to it.")
  return row
}

/** A 60-second download link. The row is read under RLS, so tenant and rep visibility apply. */
export async function getDownloadUrl(raw: unknown): Promise<ActionResult<{ url: string }>> {
  return runTenantAction({ schema: idSchema, raw }, async (input, ctx) => {
    const file = await ctx.db((tx) => loadAttachment(tx, ctx, input.attachmentId))
    if (!keyBelongsToTenant(file.storageKey, ctx.tenant.id)) {
      throw new ActionError("That file can't be downloaded.")
    }
    return { url: await presignDownload(file.storageKey, file.fileName, 60) }
  })
}

export async function deleteAttachment(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return runTenantAction({ schema: idSchema, raw }, async (input, ctx) => {
    const file = await ctx.db(async (tx) => {
      const row = await loadAttachment(tx, ctx, input.attachmentId)
      if (row.uploadedBy !== ctx.user.id && !can(ctx.role, "records.delete")) {
        throw new ActionError("Only the person who uploaded a file, or a manager, can delete it.")
      }
      await tx
        .delete(attachments)
        .where(and(eq(attachments.id, row.id), eq(attachments.tenantId, ctx.tenant.id)))
      return row
    })

    // Row first, then the object: a failure here leaves an orphan, never a dead link.
    if (keyBelongsToTenant(file.storageKey, ctx.tenant.id)) await removeObject(file.storageKey)

    if (file.dealId) revalidatePath(`/deals/${file.dealId}`)
    if (file.contactId) revalidatePath(`/contacts/${file.contactId}`)
    return { id: file.id }
  })
}
