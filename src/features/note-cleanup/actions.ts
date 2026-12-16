"use server"

import { z } from "zod"
import { dayInZone, safeTimeZone } from "@/features/summary/summary"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { runAiCall } from "@/lib/ai-call"
import { claudeTidyCaller } from "./ai-note-cleanup"
import { NOTE_CLEANUP_LIMITS, buildTidyPrompt, cleanTidyResult, maskDetails, type TidyResult } from "./note-cleanup"

const schema = z.object({
  text: z
    .string()
    .trim()
    .min(NOTE_CLEANUP_LIMITS.minChars, "Write a little more first.")
    .max(NOTE_CLEANUP_LIMITS.maxChars, "Keep it under 5,000 characters."),
  /** The browser's IANA time zone, for "by Friday"; checked by safeTimeZone. */
  timeZone: z.string().max(64).optional(),
})

const FAILED = "Couldn't tidy this note. Try again."
const AI_TIMEOUT_MS = 30_000

/**
 * A cleaned-up version of a typed note with action items. Nothing is saved: the
 * person accepts it into the composer and logs it themselves. Emails and phone
 * numbers are masked before the AI call and restored after.
 */
export async function tidyNote(raw: { text: string; timeZone?: string }): Promise<ActionResult<TidyResult>> {
  return runTenantAction({ schema, raw }, async (input, ctx) => {
    if (!isAiAvailable(ctx.tenant.settings, aiConfigured())) {
      throw new ActionError("AI suggestions are turned off.")
    }
    const today = dayInZone(new Date(), safeTimeZone(input.timeZone))
    const { masked, tokens } = maskDetails(input.text)
    const outcome = await runAiCall(
      "note-cleanup",
      (signal) => claudeTidyCaller(buildTidyPrompt(masked, today), { signal }),
      AI_TIMEOUT_MS
    )
    const result = outcome.ok && outcome.value ? cleanTidyResult(outcome.value, tokens, today) : null
    if (!result) throw new ActionError(FAILED)
    return result
  })
}
