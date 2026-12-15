import type { TenantSettings } from "@/db/schema"

/** AI is available when the server has a credential and the company has not turned it off. */
export function isAiAvailable(
  settings: TenantSettings,
  configured: boolean
): boolean {
  return configured && settings.ai?.enabled !== false
}

/** Default country (ISO 3166-1 alpha-2) for phone normalization on import. */
export function importCountry(settings: TenantSettings): string {
  const value = settings.import?.defaultCountry
  return value && /^[A-Z]{2}$/.test(value) ? value : "IN"
}
