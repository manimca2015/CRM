import "server-only"
import { z } from "zod"
import { callClaudeStructured } from "@/lib/ai-structured"
import type { RawTidy } from "./note-cleanup"

const ReplySchema = z.object({
  note: z.string(),
  actionItems: z.array(z.object({ title: z.string(), dueDate: z.string().nullable() })),
})

/** One Claude call to tidy a note; null when there is no usable reply. */
export async function claudeTidyCaller(
  prompt: { system: string; user: string },
  { signal }: { signal?: AbortSignal } = {},
): Promise<RawTidy | null> {
  return callClaudeStructured({ label: "note-cleanup", schema: ReplySchema, ...prompt, maxTokens: 2000, signal })
}
