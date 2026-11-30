import type { CustomFieldDef } from "@/db/schema"

// Pure rules for tenant-defined custom fields. A field's `key` is what record
// data is stored under, so it is generated once and never changes.

export const CUSTOM_FIELD_TYPES = ["text", "number", "date", "select"] as const
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number]
export const CUSTOM_FIELD_ENTITIES = ["contact", "company"] as const
export type CustomFieldEntity = (typeof CUSTOM_FIELD_ENTITIES)[number]

export const MAX_CUSTOM_FIELDS = 30
export const MAX_FIELD_OPTIONS = 50
export const MAX_LABEL_LENGTH = 60
const MAX_KEY_LENGTH = 40

// Keys that would collide with Object.prototype members on a plain object.
const UNSAFE_KEYS = new Set(["constructor", "prototype", "__proto__", "proto", "tostring", "valueof", "hasownproperty"])

/** Slug-style key from a label, unique among `existingKeys`. */
export function fieldKeyFromLabel(label: string, existingKeys: Iterable<string>) {
  const taken = new Set(existingKeys)
  let base = label
    .normalize("NFKD")
    .replace(/ß/g, "ss")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX_KEY_LENGTH)
    .replace(/_+$/g, "")
  if (!base) base = "field"
  if (UNSAFE_KEYS.has(base)) base = `field_${base}`

  if (!taken.has(base)) return base
  for (let n = 2; ; n++) {
    const candidate = `${base}_${n}`
    if (!taken.has(candidate)) return candidate
  }
}

/** Trimmed, non-empty, case-insensitively unique options in their given order. */
export function normalizeOptions(options: readonly string[] | undefined) {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of options ?? []) {
    const option = raw.trim()
    const id = option.toLowerCase()
    if (!option || seen.has(id)) continue
    seen.add(id)
    result.push(option)
  }
  return result
}

export type FieldResult = { ok: true; defs: CustomFieldDef[] } | { ok: false; error: string }

const fail = (error: string): FieldResult => ({ ok: false, error })

function build(
  key: string,
  type: CustomFieldType,
  label: string,
  rawOptions: readonly string[] | undefined
): CustomFieldDef | string {
  if (type !== "select") return { key, label, type }
  const options = normalizeOptions(rawOptions)
  if (options.length === 0) return "Add at least one option for a dropdown field."
  if (options.length > MAX_FIELD_OPTIONS) return `A dropdown can have at most ${MAX_FIELD_OPTIONS} options.`
  return { key, label, type, options }
}

function labelProblem(defs: readonly CustomFieldDef[], label: string, exceptKey?: string) {
  if (!label) return "Enter a label."
  if (label.length > MAX_LABEL_LENGTH) return `Keep the label under ${MAX_LABEL_LENGTH} characters.`
  const clash = defs.some(
    (def) => def.key !== exceptKey && def.label.trim().toLowerCase() === label.toLowerCase()
  )
  return clash ? "Another field already uses this label." : null
}

export function addCustomField(
  defs: readonly CustomFieldDef[],
  input: { label: string; type: CustomFieldType; options?: readonly string[] }
): FieldResult {
  if (defs.length >= MAX_CUSTOM_FIELDS) return fail(`You can define up to ${MAX_CUSTOM_FIELDS} fields.`)
  const label = input.label.trim()
  const problem = labelProblem(defs, label)
  if (problem) return fail(problem)
  const key = fieldKeyFromLabel(label, defs.map((def) => def.key))
  const def = build(key, input.type, label, input.options)
  return typeof def === "string" ? fail(def) : { ok: true, defs: [...defs, def] }
}

/** Renames a field and/or edits its options. Key and type never change. */
export function updateCustomField(
  defs: readonly CustomFieldDef[],
  key: string,
  input: { label: string; options?: readonly string[] }
): FieldResult {
  const current = defs.find((def) => def.key === key)
  if (!current) return fail("That field no longer exists.")
  const label = input.label.trim()
  const problem = labelProblem(defs, label, key)
  if (problem) return fail(problem)
  const def = build(key, current.type, label, input.options ?? current.options)
  if (typeof def === "string") return fail(def)
  return { ok: true, defs: defs.map((existing) => (existing.key === key ? def : existing)) }
}

export function removeCustomField(defs: readonly CustomFieldDef[], key: string): FieldResult {
  if (!defs.some((def) => def.key === key)) return fail("That field no longer exists.")
  return { ok: true, defs: defs.filter((def) => def.key !== key) }
}
