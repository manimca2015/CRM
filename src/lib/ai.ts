import "server-only"
import Anthropic from "@anthropic-ai/sdk"
import type { TenantSettings } from "@/db/schema"
import { isAiAvailable as isAvailable } from "./ai-settings"

export { importCountry } from "./ai-settings"

export function aiConfigured(): boolean {
  return Boolean(
    process.env.ANTHROPIC_API_KEY?.trim() ||
      process.env.ANTHROPIC_AUTH_TOKEN?.trim()
  )
}

export function isAiAvailable(
  settings: TenantSettings,
  configured: boolean = aiConfigured()
): boolean {
  return isAvailable(settings, configured)
}

let client: Anthropic | undefined

/** Lazily created so importing this module never throws without a key. */
export function getAnthropic(): Anthropic {
  client ??= new Anthropic()
  return client
}
