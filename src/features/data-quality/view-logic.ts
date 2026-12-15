// Pure helpers for the Data quality page: tabs, copy, list updates and how
// merge fields are labelled and shown. No "server-only" so vitest can import it.

import type { CustomFieldDef } from "@/db/schema"
import { DUPLICATE_LIMITS, type DupContact, type DuplicatePair, type DuplicateReason, type DuplicateSkips } from "./duplicates"
import type { CoreMergeField, MergeContact, MergeField } from "./merge"
import { findTagByName, type Tag } from "@/features/tags/tags"
import { INDUSTRY_LIMITS, type IndustrySuggestion } from "./industry-suggest"
import type { TagSuggestion } from "./tag-suggest"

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

export type TagResults = Record<string, TagSuggestion[] | "no-info">

/**
 * After `tag` was added to `contactId` from `suggestion`: that chip goes, and
 * other contacts' "new" chips with the same name now point at the tag.
 */
export function acceptTagSuggestion(
  results: TagResults,
  contactId: string,
  suggestion: TagSuggestion,
  tag: Tag,
): TagResults {
  const next: TagResults = {}
  for (const [id, list] of Object.entries(results)) {
    if (list === "no-info") {
      next[id] = list
    } else if (id === contactId) {
      next[id] = list.filter((item) => item !== suggestion && item.name !== suggestion.name)
    } else {
      next[id] = list.map((item) =>
        item.tagId === null && findTagByName([tag], item.name) ? { ...item, name: tag.name, tagId: tag.id } : item,
      )
    }
  }
  return next
}

/** What a contact's row says when it has no chips to show; null when it has chips or no result yet. */
export function tagRowNote(result: TagSuggestion[] | "no-info" | undefined, added: number): string | null {
  if (result === undefined) return null
  if (result === "no-info") return "Not enough information on this contact to suggest tags."
  if (result.length > 0) return null
  return added > 0 ? "Tags added." : "No tag suggestions for this contact."
}

export type IndustryRow = {
  id: string
  name: string
  domain: string | null
  industry: string
  checked: boolean
  /** Claude's confidence for the prefilled text; null when nothing was suggested. */
  confidence: "high" | "low" | null
}

/** Review rows before any suggestion: empty and unticked. */
export function industryRows(companies: Array<{ id: string; name: string; domain: string | null }>): IndustryRow[] {
  return companies.map(({ id, name, domain }) => ({ id, name, domain, industry: "", checked: false, confidence: null }))
}

/**
 * Prefills rows that got a suggestion, ticked only when Claude is confident.
 * Rows without one keep what the person typed.
 */
export function applyIndustrySuggestions(rows: IndustryRow[], suggestions: IndustrySuggestion[]): IndustryRow[] {
  const byId = new Map(suggestions.map((s) => [s.companyId, s]))
  return rows.map((row) => {
    const suggestion = byId.get(row.id)
    if (!suggestion) return row
    return { ...row, industry: suggestion.industry, checked: suggestion.confidence === "high", confidence: suggestion.confidence }
  })
}

/** Same rule as the server: 1–60 characters after trimming. */
export function industryError(raw: string): string | null {
  const value = raw.trim()
  if (!value) return "Enter an industry."
  if (value.length > INDUSTRY_LIMITS.maxChars) return `Use ${INDUSTRY_LIMITS.maxChars} characters or fewer.`
  return null
}

/** Ticked rows with a valid industry, ready for `setCompanyIndustries`. */
export function selectedIndustryItems(rows: IndustryRow[]): Array<{ companyId: string; industry: string }> {
  return rows
    .filter((row) => row.checked && industryError(row.industry) === null)
    .map((row) => ({ companyId: row.id, industry: row.industry.trim() }))
}

export function savedIndustriesCopy(count: number): string {
  return `Saved ${count} ${count === 1 ? "industry" : "industries"}.`
}
