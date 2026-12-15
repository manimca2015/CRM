// Pure merge rules: which fields a merge offers, their defaults, and the
// values the kept contact ends up with. No "server-only" so vitest can import it.

export type CoreMergeField = "firstName" | "lastName" | "email" | "phone" | "companyId" | "ownerId"
export type MergeField = CoreMergeField | `custom:${string}`
export type MergeChoice = "kept" | "other"
export type MergeChoices = Partial<Record<string, MergeChoice>>

export type MergeContact = {
  id: string
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  companyId: string | null
  ownerId: string | null
  customFields: Record<string, unknown>
  createdAt: Date
}

export type MergedValues = {
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  companyId: string | null
  ownerId: string | null
  customFields: Record<string, unknown>
}

const CORE_FIELDS: CoreMergeField[] = ["firstName", "lastName", "email", "phone", "companyId", "ownerId"]
const CUSTOM_PREFIX = "custom:"

/** Empty = null, undefined, or a string that is blank after trim. */
function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "")
}

function customKey(field: MergeField): string | null {
  return field.startsWith(CUSTOM_PREFIX) ? field.slice(CUSTOM_PREFIX.length) : null
}

function valueOf(contact: Pick<MergeContact, CoreMergeField | "customFields">, field: MergeField): unknown {
  const key = customKey(field)
  if (key === null) return contact[field as CoreMergeField]
  return Object.hasOwn(contact.customFields, key) ? contact.customFields[key] : undefined
}

function sameValue(a: unknown, b: unknown): boolean {
  if (isEmpty(a) && isEmpty(b)) return true
  return JSON.stringify(a) === JSON.stringify(b)
}

/** The six core fields, then `custom:<key>` for every custom key on either contact. */
export function mergeFields(a: MergeContact, b: MergeContact): MergeField[] {
  const keys = new Set([...Object.keys(a.customFields), ...Object.keys(b.customFields)])
  return [...CORE_FIELDS, ...[...keys].map((key): MergeField => `${CUSTOM_PREFIX}${key}`)]
}

/** Every field defaults to the kept contact, unless its value is empty and the other's is not. */
export function defaultChoices(kept: MergeContact, other: MergeContact): Record<MergeField, MergeChoice> {
  const choices = {} as Record<MergeField, MergeChoice>
  for (const field of mergeFields(kept, other)) {
    choices[field] = isEmpty(valueOf(kept, field)) && !isEmpty(valueOf(other, field)) ? "other" : "kept"
  }
  return choices
}

/**
 * Values the kept contact gets. A missing choice means "kept"; choice keys that
 * are not a field of either contact are ignored. First and last name never
 * become empty: an empty pick falls back to the other side.
 */
export function mergedValues(kept: MergeContact, other: MergeContact, choices: MergeChoices): MergedValues {
  const pick = (field: MergeField) => (choices[field] === "other" ? other : kept)
  const name = (field: "firstName" | "lastName") => {
    const chosen = pick(field)[field]
    if (!isEmpty(chosen)) return chosen
    return chosen === kept[field] ? other[field] : kept[field]
  }

  const customFields: Record<string, unknown> = {}
  for (const field of mergeFields(kept, other)) {
    const key = customKey(field)
    if (key === null) continue
    const source = pick(field).customFields
    if (Object.hasOwn(source, key)) customFields[key] = source[key]
  }

  return {
    firstName: name("firstName"),
    lastName: name("lastName"),
    email: pick("email").email,
    phone: pick("phone").phone,
    companyId: pick("companyId").companyId,
    ownerId: pick("ownerId").ownerId,
    customFields,
  }
}

/** Field names chosen from the other contact whose value actually changed. Names only, never values. */
export function fieldsTakenFromOther(kept: MergeContact, other: MergeContact, choices: MergeChoices): MergeField[] {
  const merged = mergedValues(kept, other, choices)
  return mergeFields(kept, other).filter(
    (field) => choices[field] === "other" && !sameValue(valueOf(kept, field), valueOf(merged, field)),
  )
}

/** Why this pair can't be merged, or null when it can. `found` is what the database returned. */
export function checkMergePair(keptId: string, otherId: string, found: MergeContact[]): string | null {
  const kept = keptId.toLowerCase()
  const other = otherId.toLowerCase()
  if (kept === other) return "Pick two different contacts."
  const ids = new Set(found.map((contact) => contact.id.toLowerCase()))
  if (!ids.has(kept) || !ids.has(other)) return "One of these contacts no longer exists. Refresh and try again."
  return null
}
