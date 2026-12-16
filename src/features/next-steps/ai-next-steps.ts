import "server-only"
import { z } from "zod"
import { callClaudeStructured } from "@/lib/ai-structured"
import type { RawNextStep } from "./next-steps"

const ReplySchema = z.object({
  steps: z.array(
    z.object({
      kind: z.string(),
      title: z.string(),
      dueDate: z.string(),
      reason: z.string(),
    })
  ),
})

/** One Claude call for a deal's next steps; null when there is no usable reply. */
export async function claudeNextStepsCaller(
  prompt: { system: string; user: string },
  { signal }: { signal?: AbortSignal } = {},
): Promise<RawNextStep[] | null> {
  const reply = await callClaudeStructured({ label: "next-steps", schema: ReplySchema, ...prompt, maxTokens: 1200, signal })
  return reply?.steps ?? null
}
