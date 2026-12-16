import "server-only"
import { z } from "zod"
import { callClaudeStructured } from "@/lib/ai-structured"
import type { RecordSummary } from "./summary"

const ReplySchema = z.object({
  status: z.string(),
  lastTouch: z.string().nullable(),
  openItems: z.array(z.string()),
  risks: z.array(z.string()),
})

/** One Claude call for one record's summary; null when there is no usable reply. */
export async function claudeSummaryCaller(
  prompt: { system: string; user: string },
  { signal }: { signal?: AbortSignal } = {},
): Promise<RecordSummary | null> {
  return callClaudeStructured({ label: "record-summary", schema: ReplySchema, ...prompt, maxTokens: 1500, signal })
}
