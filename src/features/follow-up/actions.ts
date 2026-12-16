"use server"

import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { contacts, deals } from "@/db/schema"
import { guardDb } from "@/features/data-quality/db-guard"
import { loadRecordInput } from "@/features/summary/load"
import { hasHistory, safeTimeZone } from "@/features/summary/summary"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { runAiCall } from "@/lib/ai-call"
import type { TenantContext } from "@/lib/context"
import { claudeFollowUpCaller } from "./ai-follow-up"
import {
  FOLLOW_UP_TONES,
  buildFollowUpPrompt,
  cleanFollowUp,
  senderFirstName,
  type FollowUpDraft,
} from "./follow-up"

const schema = z.object({
  kind: z.enum(["contact", "deal"]),
  id: z.uuid(),
  /** Cut to 200 characters in the prompt. */
  intent: z.string().trim().max(500).optional(),
  tone: z.enum(FOLLOW_UP_TONES).default("friendly"),
  /** The browser's IANA time zone, for dates; checked by safeTimeZone. */
  timeZone: z.string().max(64).optional(),
})

const FAILED = "Couldn't draft an email. Try again."
/** Stays inside the pages' 60 s maxDuration with room for the database reads. */
const AI_TIMEOUT_MS = 40_000

export type FollowUpResult =
  | { status: "no-history" }
  | {
      status: "ok"
      draft: FollowUpDraft
      /** The contact's email for "Open in email app"; never sent to the AI. */
      to: string | null
    }

/** The contact's email address (for a deal, its contact's). Read under RLS. */
async function loadRecipient(ctx: TenantContext, kind: "contact" | "deal", id: string): Promise<string | null> {
  return ctx.db(async (tx) => {
    const [row] =
      kind === "contact"
        ? await tx
            .select({ email: contacts.email })
            .from(contacts)
            .where(and(eq(contacts.id, id), eq(contacts.tenantId, ctx.tenant.id)))
            .limit(1)
        : await tx
            .select({ email: contacts.email })
            .from(deals)
            .innerJoin(contacts, eq(contacts.id, deals.contactId))
            .where(and(eq(deals.id, id), eq(deals.tenantId, ctx.tenant.id)))
            .limit(1)
    return row?.email?.trim() || null
  })
}

/**
 * Drafts a follow-up email for a contact or deal. Nothing is saved or sent: the
 * person edits, copies or logs it. A record the member cannot open is "Not found.".
 */
export async function draftFollowUp(raw: {
  kind: "contact" | "deal"
  id: string
  intent?: string
  tone?: (typeof FOLLOW_UP_TONES)[number]
  timeZone?: string
}): Promise<ActionResult<FollowUpResult>> {
  return runTenantAction({ schema, raw }, async (input, ctx): Promise<FollowUpResult> => {
    if (!isAiAvailable(ctx.tenant.settings, aiConfigured())) {
      throw new ActionError("AI suggestions are turned off.")
    }
    const { loaded, to } = await guardDb("follow-up", FAILED, async () => ({
      loaded: await loadRecordInput(ctx, input.kind, input.id, safeTimeZone(input.timeZone)),
      to: await loadRecipient(ctx, input.kind, input.id),
    }))
    if (!hasHistory(loaded) && !input.intent) return { status: "no-history" }

    const prompt = buildFollowUpPrompt(loaded, {
      intent: input.intent,
      tone: input.tone,
      sender: senderFirstName(ctx.user.name),
    })
    const outcome = await runAiCall(
      "follow-up",
      (signal) => claudeFollowUpCaller(prompt, { signal }),
      AI_TIMEOUT_MS
    )
    const draft = outcome.ok && outcome.value ? cleanFollowUp(outcome.value) : null
    if (!draft) throw new ActionError(FAILED)
    return { status: "ok", draft, to }
  })
}
