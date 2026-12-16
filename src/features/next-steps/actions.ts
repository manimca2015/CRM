"use server"

import { z } from "zod"
import { guardDb } from "@/features/data-quality/db-guard"
import { loadRecordInput } from "@/features/summary/load"
import { dayInZone, safeTimeZone } from "@/features/summary/summary"
import { ActionError, runTenantAction, type ActionResult } from "@/lib/action"
import { aiConfigured, isAiAvailable } from "@/lib/ai"
import { runAiCall } from "@/lib/ai-call"
import { claudeNextStepsCaller } from "./ai-next-steps"
import { buildNextStepPrompt, cleanNextSteps, type NextStep } from "./next-steps"

const schema = z.object({
  dealId: z.uuid(),
  /** The browser's IANA time zone, for dates; checked by safeTimeZone. */
  timeZone: z.string().max(64).optional(),
})

const FAILED = "Couldn't get suggestions. Try again."
/** Stays inside the deal page's 60 s maxDuration with room for the database reads. */
const AI_TIMEOUT_MS = 40_000

export type NextStepsResult = {
  steps: NextStep[]
  /** Deal owner, offered as the assignee when a suggestion is added. */
  ownerId: string | null
}

/**
 * Up to 3 dated next actions for an open deal. Nothing is saved: the person
 * adds each one as a task. A deal the member cannot open is "Not found.".
 */
export async function suggestNextSteps(raw: {
  dealId: string
  timeZone?: string
}): Promise<ActionResult<NextStepsResult>> {
  return runTenantAction({ schema, raw }, async (input, ctx) => {
    if (!isAiAvailable(ctx.tenant.settings, aiConfigured())) {
      throw new ActionError("AI suggestions are turned off.")
    }
    const timeZone = safeTimeZone(input.timeZone)
    const loaded = await guardDb("next-steps", FAILED, () =>
      loadRecordInput(ctx, "deal", input.dealId, timeZone)
    )
    if (loaded.deal?.stageKind !== "open") throw new ActionError("This deal is closed.")

    const outcome = await runAiCall(
      "next-steps",
      (signal) => claudeNextStepsCaller(buildNextStepPrompt(loaded), { signal }),
      AI_TIMEOUT_MS
    )
    if (!outcome.ok) throw new ActionError(FAILED)
    return {
      steps: cleanNextSteps(outcome.value, dayInZone(loaded.today, timeZone)),
      ownerId: loaded.deal.ownerId,
    }
  })
}
