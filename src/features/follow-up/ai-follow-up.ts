import "server-only"
import { z } from "zod"
import { callClaudeStructured } from "@/lib/ai-structured"
import type { FollowUpDraft } from "./follow-up"

const ReplySchema = z.object({ subject: z.string(), body: z.string() })

/** One Claude call for a follow-up email draft; null when there is no usable reply. */
export async function claudeFollowUpCaller(
  prompt: { system: string; user: string },
  { signal }: { signal?: AbortSignal } = {},
): Promise<FollowUpDraft | null> {
  return callClaudeStructured({ label: "follow-up", schema: ReplySchema, ...prompt, maxTokens: 1000, signal })
}
