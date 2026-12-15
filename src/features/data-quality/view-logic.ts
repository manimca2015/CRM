// Pure helpers for the Data quality page: tabs, copy, list updates and how
// merge fields are labelled and shown. No "server-only" so vitest can import it.

import type { CustomFieldDef } from "@/db/schema"
import { DUPLICATE_LIMITS, type DupContact, type DuplicatePair, type DuplicateReason, type DuplicateSkips } from "./duplicates"
import type { CoreMergeField, MergeContact, MergeField } from "./merge"

export const DATA_QUALITY_TABS = ["duplicates", "tags", "industries"] as const
export type DataQualityTab = (typeof DATA_QUALITY_TABS)[number]

export const DATA_QUALITY_TAB_LABELS: Record<DataQualityTab, string> = {
  duplicates: "Duplicates",
  tags: "Untagged contacts",
  industries: "Companies without industry",
}

/** `?tab=` value, defaulting to duplicates. */
export function parseDataQualityTab(raw: string | string[] | undefined): DataQualityTab {
  const value = Array.isArray(raw) ? raw[0] : raw
  return (DATA_QUALITY_TABS as readonly string[]).includes(value ?? "") ? (value as DataQualityTab) : "duplicates"
}

export const REASON_LABELS: Record<DuplicateReason, string> = {
  email: "Same email",
  phone: "Same phone",
  name: "Similar name, same company",
}

/** One sentence per non-zero count of what the scan left out. */
export function skippedNotes(skipped: DuplicateSkips): string[] {
  const notes: string[] = []
  if (skipped.sharedValues > 0) {
    notes.push(
      `Skipped ${skipped.sharedValues} emails or phone numbers shared by more than ${DUPLICATE_LIMITS.maxGroup} contacts.`,
    )
  }
  if (skipped.largeCompanies > 0) {
    notes.push(
      `Skipped ${skipped.largeCompanies} companies with more than ${DUPLICATE_LIMITS.maxCompanyForName} contacts when comparing names.`,
    )
  }
  return notes
}

const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase()

/** The list without the pair of `x` and `y` (either order). */
export function removePair<T extends DuplicatePair>(pairs: T[], x: string, y: string): T[] {
  return pairs.filter((pair) => !((same(pair.a, x) && same(pair.b, y)) || (same(pair.a, y) && same(pair.b, x))))
}

/** The list without any pair containing `id`, e.g. after that contact was merged away. */
export function removePairsWith<T extends DuplicatePair>(pairs: T[], id: string): T[] {
  return pairs.filter((pair) => !same(pair.a, id) && !same(pair.b, id))
}

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value)
}

/** The older contact is kept by default; the first one on a tie. */
export function defaultKeptId([first, second]: [DupContact, DupContact]): string {
  return toDate(second.createdAt).getTime() < toDate(first.createdAt).getTime() ? second.id : first.id
}

// Same labels as the contact form.
const CORE_LABELS: Record<CoreMergeField, string> = {
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  phone: "Phone",
  companyId: "Company",
  ownerId: "Owner",
}

const CUSTOM_PREFIX = "custom:"

export function fieldLabel(field: MergeField, customFields: CustomFieldDef[]): string {
  if (!field.startsWith(CUSTOM_PREFIX)) return CORE_LABELS[field as CoreMergeField]
  const key = field.slice(CUSTOM_PREFIX.length)
  return customFields.find((def) => def.key === key)?.label || key
}

export type DisplayLookups = {
  /** Company name per contact id (the preview only has company ids). */
  companyByContact: Map<string, string | null>
  /** Member name per user id. */
  memberNames: Map<string, string>
}

function show(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (Array.isArray(value)) return value.length ? value.map(String).join(", ") : null
  if (typeof value === "object") return JSON.stringify(value)
  const text = String(value)
  return text.trim() === "" ? null : text
}

/** What a field shows for one contact; null when empty. */
export function displayValue(field: MergeField, contact: MergeContact, lookups: DisplayLookups): string | null {
  if (field === "companyId") {
    if (!contact.companyId) return null
    return lookups.companyByContact.get(contact.id) ?? null
  }
  if (field === "ownerId") {
    if (!contact.ownerId) return "Unassigned"
    return lookups.memberNames.get(contact.ownerId) ?? contact.ownerId
  }
  if (field.startsWith(CUSTOM_PREFIX)) {
    const key = field.slice(CUSTOM_PREFIX.length)
    return Object.hasOwn(contact.customFields, key) ? show(contact.customFields[key]) : null
  }
  return show(contact[field as Exclude<CoreMergeField, "companyId" | "ownerId">])
}

export type MergeCountsCopy = { activities: number; deals: number; attachments: number; tags: number }

export function mergeConfirmCopy(counts: MergeCountsCopy, deletedName: string): string {
  return `${counts.activities} activities, ${counts.deals} deals, ${counts.attachments} attachments, ${counts.tags} tags will move. ${deletedName} will be deleted. This can't be undone.`
}
