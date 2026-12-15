import "server-only"
import { z } from "zod"
import { callClaudeStructured } from "@/lib/ai-structured"

export type RawTagReply = Array<{ id: string; tags: Array<{ name: string; reason: string }> }>

/** Asks a model for tag suggestions; null means "no usable answer". */
export type TagCaller = (
  prompt: { system: string; user: string },
  options: { maxTokens: number; signal?: AbortSignal },
) => Promise<RawTagReply | null>

const ReplySchema = z.object({
  contacts: z.array(
    z.object({
      id: z.string(),
      tags: z.array(z.object({ name: z.string(), reason: z.string() })),
    }),
  ),
})

export const claudeTagCaller: TagCaller = async (prompt, { maxTokens, signal }) => {
  const reply = await callClaudeStructured({ label: "tag-suggest", schema: ReplySchema, ...prompt, maxTokens, signal })
  return reply?.contacts ?? null
}
