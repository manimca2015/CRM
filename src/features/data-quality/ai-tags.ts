import "server-only"
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod"
import { z } from "zod"
import { getAnthropic } from "@/lib/ai"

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

/** Calls Claude with structured output; refusals and unparseable replies yield null. */
export const claudeTagCaller: TagCaller = async (prompt, { maxTokens, signal }) => {
  const response = await getAnthropic().beta.messages.parse(
    {
      model: "claude-opus-5-5",
      max_tokens: maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: prompt.system,
      messages: [{ role: "user", content: prompt.user }],
      output_config: { effort: "low", format: betaZodOutputFormat(ReplySchema) },
    },
    { signal },
  )
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    console.warn("[tag-suggest] no usable reply", { stop_reason: response.stop_reason })
    return null
  }
  return response.parsed_output.contacts
}
