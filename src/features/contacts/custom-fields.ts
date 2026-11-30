import type { CustomFieldDef } from "@/db/schema"
import { formatDate } from "@/lib/format"

// Tenant-defined custom fields live in a JSONB column. Everything that writes
// to it (forms, CSV import) goes through `coerceCustomFields`, so the column
// only ever holds keys the tenant defined, with values of the declared type.

export type CustomFieldValues = Record<string, string | number>

const MAX_TEXT_LENGTH = 500

function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/**
 * Validates raw input (form strings, CSV cells) against the tenant's field
 * definitions. Blank values are dropped, unknown keys are ignored, and every
 * invalid value is reported under its field key.
 */
export function coerceCustomFields(
  defs: CustomFieldDef[],
  raw: Record<string, unknown> | null | undefined
): { values: CustomFieldValues; errors: Record<string, string> } {
  const values: CustomFieldValues = {}
  const errors: Record<string, string> = {}
  const input = raw ?? {}

  for (const def of defs) {
    const rawValue = Object.prototype.hasOwnProperty.call(input, def.key) ? input[def.key] : undefined
    if (rawValue === undefined || rawValue === null) continue
    if (typeof rawValue !== "string" && typeof rawValue !== "number") {
      errors[def.key] = `${def.label} has an invalid value.`
      continue
    }
    const text = String(rawValue).trim()
    if (text === "") continue

    if (def.type === "number") {
      const number = Number(text)
      if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) || !Number.isFinite(number)) {
        errors[def.key] = `${def.label} must be a number.`
      } else {
        values[def.key] = number
      }
    } else if (def.type === "date") {
      if (!isValidIsoDate(text)) errors[def.key] = `${def.label} must be a date (YYYY-MM-DD).`
      else values[def.key] = text
    } else if (def.type === "select") {
      const options = def.options ?? []
      const match = options.find((option) => option.toLowerCase() === text.toLowerCase())
      if (match === undefined) {
        errors[def.key] = `${def.label} must be one of: ${options.join(", ")}.`
      } else {
        values[def.key] = match
      }
    } else if (text.length > MAX_TEXT_LENGTH) {
      errors[def.key] = `${def.label} must be ${MAX_TEXT_LENGTH} characters or fewer.`
    } else {
      values[def.key] = text
    }
  }

  return { values, errors }
}

/**
 * The value to store on update: the submitted values for currently defined
 * fields, plus whatever is stored under keys the tenant has since removed
 * (so deleting a field definition never silently destroys data).
 */
export function mergeCustomFields(
  defs: CustomFieldDef[],
  stored: Record<string, unknown> | null | undefined,
  submitted: CustomFieldValues
): Record<string, unknown> {
  const defined = new Set(defs.map((def) => def.key))
  const merged: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(stored ?? {})) {
    if (!defined.has(key)) merged[key] = value
  }
  return { ...merged, ...submitted }
}

export function displayCustomValue(def: CustomFieldDef, value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return ""
  if (def.type === "date") return formatDate(String(value)) || String(value)
  if (def.type === "number" && typeof value === "number") {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 }).format(value)
  }
  return String(value)
}

/** A stored value as the string a form input expects. */
export function customInputValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : ""
}
