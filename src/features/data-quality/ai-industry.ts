import "server-only"
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod"
import { z } from "zod"
import { getAnthropic } from "@/lib/ai"

export type RawIndustryReply = Array<{ ref: string; industry: string | null; confidence: "high" | "low" }>

/** Asks a model for industry suggestions; null means "no usable answer". */
export type IndustryCaller = (
  prompt: { system: string; user: string },
  options: { maxTokens: number; signal?: AbortSignal },
) => Promise<RawIndustryReply | null>

const ReplySchema = z.object({
  companies: z.array(
    z.object({
      ref: z.string(),
      industry: z.string().nullable(),
      confidence: z.enum(["high", "low"]),
    }),
  ),
})

/** Calls Claude with structured output; refusals and unparseable replies yield null. */
export const claudeIndustryCaller: IndustryCaller = async (prompt, { maxTokens, signal }) => {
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
    console.warn("[industry-suggest] no usable reply", { stop_reason: response.stop_reason })
    return null
  }
  return response.parsed_output.companies
}
