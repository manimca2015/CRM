"use server"

import { z } from "zod"
import { guardDb } from "@/features/data-quality/db-guard"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { runAiCall } from "@/lib/ai-call"
import { claudeSummaryCaller } from "./ai-summary"
import { loadRecordInput } from "./load"
import { buildSummaryPrompt, cleanSummary, hasHistory, type RecordSummary, type SummaryInput } from "./summary"

const schema = z.object({
  kind: z.enum(["contact", "deal"]),
  id: z.uuid(),
  /** The browser's IANA time zone, for writing dates; checked by safeTimeZone. */
  timeZone: z.string().max(64).optional(),
})

const FAILED = "Couldn't summarize. Try again."
/** Stays inside the page's 60 s maxDuration with room for the database reads. */
const AI_TIMEOUT_MS = 40_000

/**
 * A short AI brief for one contact or deal, built from the record and its
 * newest activities. Nothing is saved. The record is read as this member, so
 * one they cannot open is "Not found." and never reaches Claude.
 */
export async function summarizeRecord(raw: {
  kind: "contact" | "deal"
  id: string
  timeZone?: string
}): Promise<ActionResult<RecordSummary | "no-history">> {
  return runTenantAction({ schema, raw }, async (input, ctx) => {
    if (!isAiAvailable(ctx.tenant.settings, aiConfigured())) {
      throw new ActionError("AI suggestions are turned off.")
    }
    const summaryInput: SummaryInput = await guardDb("record-summary", FAILED, () =>
      loadRecordInput(ctx, input.kind, input.id, input.timeZone)
    )

    if (!hasHistory(summaryInput)) return "no-history"

    const outcome = await runAiCall(
      "record-summary",
      (signal) => claudeSummaryCaller(buildSummaryPrompt(summaryInput), { signal }),
      AI_TIMEOUT_MS
    )
    if (!outcome.ok) throw new ActionError(FAILED)
    return cleanSummary(outcome.value)
  })
}
