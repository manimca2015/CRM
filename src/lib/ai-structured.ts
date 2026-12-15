import "server-only"
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod"
import type { z } from "zod"
import { getAnthropic } from "@/lib/ai"

/** One structured-output Claude call; refusals and unparseable replies yield null. */
export async function callClaudeStructured<S extends z.ZodType>(opts: {
  label: string
  schema: S
  system: string
  user: string
  maxTokens: number
  signal?: AbortSignal
}): Promise<z.output<S> | null> {
  const response = await getAnthropic().beta.messages.parse(
    {
      model: "claude-opus-5-5",
      max_tokens: opts.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      output_config: { effort: "low", format: betaZodOutputFormat(opts.schema) },
    },
    { signal: opts.signal },
  )
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    console.warn(`[${opts.label}] no usable reply`, { stop_reason: response.stop_reason })
    return null
  }
  return response.parsed_output as z.output<S>
}
