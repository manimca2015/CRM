import "server-only"
import { z } from "zod"
import { callClaudeStructured } from "@/lib/ai-structured"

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

export const claudeIndustryCaller: IndustryCaller = async (prompt, { maxTokens, signal }) => {
  const reply = await callClaudeStructured({ label: "industry-suggest", schema: ReplySchema, ...prompt, maxTokens, signal })
  return reply?.companies ?? null
}
