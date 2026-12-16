import type { CustomFieldDef } from "@/db/schema"
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js"
import { coerceCustomFields, type CustomFieldValues } from "@/features/contacts/custom-fields"
import { TAG_LIMITS, normalizeTagName, tagNameError } from "@/features/tags/tags"

// CSV import/export logic for contacts. Pure (no database, no DOM), so the
// same validation runs in the browser for the preview and again on the server
// before anything is written.

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024
export const MAX_IMPORT_ROWS = 10_000
/** Longest cell the server accepts; anything longer is not contact data. */
export const MAX_CELL_LENGTH = 2_000

export const FIELD_LIMITS = { firstName: 100, lastName: 100, email: 254, phone: 50, company: 200 }

// --- Export ---------------------------------------------------------------

/**
 * Spreadsheet apps evaluate cells that start with = + - @ (or a tab / carriage
 * return followed by one). A leading apostrophe makes the cell plain text.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ""
  const text = neutralizeFormula(String(value))
  return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function csvRow(values: unknown[]): string {
  return `${values.map(csvCell).join(",")}\r\n`
}

// --- Import: mapping ------------------------------------------------------

export type ImportTarget = { key: string; label: string }

const BUILT_IN_TARGETS: Array<ImportTarget & { aliases: string[] }> = [
  { key: "firstName", label: "First name", aliases: ["firstname", "first", "givenname", "forename"] },
  { key: "lastName", label: "Last name", aliases: ["lastname", "last", "surname", "familyname"] },
  { key: "fullName", label: "Full name (split into first and last)", aliases: ["name", "fullname", "contact", "contactname"] },
  { key: "email", label: "Email", aliases: ["email", "emailaddress", "mail", "workemail"] },
  { key: "phone", label: "Phone", aliases: ["phone", "phonenumber", "mobile", "mobilephone", "tel", "telephone", "cell"] },
  { key: "company", label: "Company", aliases: ["company", "companyname", "organization", "organisation", "account", "employer"] },
  { key: "tags", label: "Tags (separate with ; or ,)", aliases: ["tags", "tag", "labels", "label"] },
]

/**
 * Tag names in one CSV cell. Our export joins tags with "; "; other tools use
 * commas, so both separate. Names are tidied and repeats (any case) dropped.
 */
export function parseTagCell(value: string): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const part of value.split(/[;,]/)) {
    const name = normalizeTagName(part)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    names.push(name)
  }
  return names
}

const customTargetKey = (key: string) => `custom:${key}`
const normalizeHeader = (header: string) => header.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

/** Everything a CSV column can be imported into, in display order. */
export function importTargets(defs: CustomFieldDef[]): ImportTarget[] {
  return [
    ...BUILT_IN_TARGETS.map(({ key, label }) => ({ key, label })),
    ...defs.map((def) => ({ key: customTargetKey(def.key), label: def.label })),
  ]
}

/**
 * Guesses a target for each CSV column from its header. Returns one entry per
 * column (null = don't import); a target is only ever given to one column.
 */
export function autoMapColumns(headers: string[], targets: ImportTarget[]): Array<string | null> {
  const aliasToTarget = new Map<string, string>()
  for (const target of targets) {
    const builtIn = BUILT_IN_TARGETS.find((t) => t.key === target.key)
    if (builtIn) {
      for (const alias of builtIn.aliases) aliasToTarget.set(alias, target.key)
    } else {
      // Custom field: match its label or its key.
      aliasToTarget.set(normalizeHeader(target.label), target.key)
      aliasToTarget.set(normalizeHeader(target.key.slice("custom:".length)), target.key)
    }
  }
  // Built-in names win over a custom field that happens to share a label.
  for (const builtIn of BUILT_IN_TARGETS) {
    for (const alias of builtIn.aliases) aliasToTarget.set(alias, builtIn.key)
  }

  const used = new Set<string>()
  return headers.map((header) => {
    const target = aliasToTarget.get(normalizeHeader(header))
    if (!target || used.has(target)) return null
    used.add(target)
    return target
  })
}

/** Why this column mapping cannot be imported, or null when it can. */
export function mappingProblems(columns: Array<string | null>, targets: ImportTarget[]): string | null {
  const known = new Set(targets.map((target) => target.key))
  const seen = new Set<string>()
  for (const column of columns) {
    if (column === null) continue
    if (!known.has(column)) return `Unknown field "${column}" in the column mapping.`
    if (seen.has(column)) {
      const label = targets.find((target) => target.key === column)?.label ?? column
      return `"${label}" is mapped to more than one column.`
    }
    seen.add(column)
  }
  if (!seen.has("firstName") && !seen.has("fullName")) {
    return "Map a column to First name or Full name."
  }
  return null
}

export type MappingSuggestion = { column: number; target: string | null; confidence: "high" | "low" }

/**
 * Folds AI suggestions into the rule-based mapping. Suggestions are untrusted:
 * rule-mapped columns are never changed, only known target keys are accepted,
 * and each target is used at most once (lowest column index wins).
 */
export function mergeSuggestedMapping(
  ruleColumns: Array<string | null>,
  suggestions: MappingSuggestion[],
  targets: ImportTarget[],
): { columns: Array<string | null>; suggested: Map<number, "high" | "low"> } {
  const known = new Set(targets.map((target) => target.key))
  const columns = [...ruleColumns]
  const used = new Set(ruleColumns.filter((c): c is string => c !== null))
  const suggested = new Map<number, "high" | "low">()

  const ordered = [...suggestions].sort((a, b) => a.column - b.column)
  for (const { column, target, confidence } of ordered) {
    if (target === null || !known.has(target) || used.has(target)) continue
    if (!Number.isInteger(column) || column < 0 || column >= ruleColumns.length) continue
    if (ruleColumns[column] !== null || suggested.has(column)) continue
    columns[column] = target
    used.add(target)
    suggested.set(column, confidence)
  }
  return { columns, suggested }
}

const SAMPLE_ROWS = 5
const SAMPLE_CELL_CHARS = 100

/** The minimal data worth sending for AI column mapping. */
export function mappingSample(
  headers: string[],
  rows: string[][],
  ruleColumns: Array<string | null>,
): { headers: string[]; rows: string[][]; unmapped: number[] } {
  return {
    headers,
    rows: rows.slice(0, SAMPLE_ROWS).map((row) => row.map((cell) => cell.slice(0, SAMPLE_CELL_CHARS))),
    unmapped: headers.flatMap((header, i) => (ruleColumns[i] === null && header.trim() !== "" ? [i] : [])),
  }
}

export function checkImportSize(file: { bytes: number; rows: number }): string | null {
  if (file.bytes > MAX_IMPORT_BYTES) {
    return "That file is larger than 5 MB. Split it into smaller files and import them one at a time."
  }
  if (file.rows === 0) return "That file has no rows to import."
  if (file.rows > MAX_IMPORT_ROWS) {
    return `That file has ${file.rows.toLocaleString("en-US")} rows. Import up to 10,000 rows at a time.`
  }
  return null
}

// --- Import: validation ---------------------------------------------------

export type ImportRecord = {
  /** Line in the source file (the header is line 1). */
  line: number
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  company: string | null
  customFields: CustomFieldValues
  /** Tag names to put on the contact; existing tags are matched by name, case-insensitively. */
  tags: string[]
  /** Pre-cleaning value, present only for fields that cleaning changed. */
  original: { firstName?: string; lastName?: string; phone?: string }
}

export type RowError = { line: number; message: string }

/** Drops the records on `skipLines` (rows the user marked as duplicates). */
export function applySkips(
  records: ImportRecord[],
  skipLines: number[]
): { kept: ImportRecord[]; skipped: RowError[] } {
  const skip = new Set(skipLines)
  const kept: ImportRecord[] = []
  const skipped: RowError[] = []
  for (const record of records) {
    if (skip.has(record.line)) skipped.push({ line: record.line, message: "Skipped as a possible duplicate." })
    else kept.push(record)
  }
  return { kept, skipped }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Trims a cell and undoes the apostrophe our own export adds in front of = + - @. */
function cleanCell(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : ""
  return /^'[=+\-@]/.test(text) ? text.slice(1) : text
}

/**
 * Tidies a person's name: collapses whitespace and, when the whole value is all
 * upper or all lower case, capitalises each word. Mixed case (McDonald) is kept.
 */
export function normalizeName(value: string): string {
  const text = value.trim().replace(/\s+/g, " ")
  if (text !== text.toUpperCase() && text !== text.toLowerCase()) return text
  return text.toLowerCase().replace(/(^|[ \-'])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toUpperCase())
}

/** E.164 when the number is valid for the country (or carries its own +code); otherwise the trimmed input. */
export function normalizePhone(value: string, defaultCountry: string): string {
  const text = value.trim()
  if (!text) return text
  try {
    const parsed = parsePhoneNumberFromString(text, defaultCountry as CountryCode)
    return parsed?.isValid() ? parsed.number : text
  } catch {
    return text
  }
}

/** Last 10 digits of a phone, for matching the same number written differently. Null under 7 digits. */
export function phoneMatchKey(value: string | null): string | null {
  // Letters mean Excel scientific notation ("9.19876E+11"), an extension or free
  // text: the digits are not a reliable phone number, so never match on them.
  if (/[a-z]/i.test(value ?? "")) return null
  const digits = (value ?? "").replace(/\D/g, "")
  return digits.length < 7 ? null : digits.slice(-10)
}

// --- Import: duplicates ---------------------------------------------------

/** A row that may already exist. `match` is a display label: "Ravi Kumar (Acme)" or "row 12". */
export type DuplicateFlag = { line: number; reason: "phone" | "name"; match: string }

/** Rows whose phone matches an earlier row in the same file, flagged against that first row. */
export function flagFileDuplicates(records: ImportRecord[]): DuplicateFlag[] {
  const firstLine = new Map<string, number>()
  const flags: DuplicateFlag[] = []
  for (const record of records) {
    const key = phoneMatchKey(record.phone)
    if (key === null) continue
    const first = firstLine.get(key)
    if (first === undefined) firstLine.set(key, record.line)
    else flags.push({ line: record.line, reason: "phone", match: `row ${first}` })
  }
  return flags
}

/**
 * Checks every row against the column mapping. Invalid rows are reported with
 * their line number and left out of `valid`; nothing is truncated or guessed.
 * A repeated email keeps its first row and rejects the later ones.
 */
export function validateImportRows(input: {
  columns: Array<string | null>
  rows: string[][]
  /** Source line for each row. Defaults to row index + 2 (after the header). */
  lines?: number[]
  defs: CustomFieldDef[]
  /** Country assumed for phone numbers without a + code. Defaults to "IN". */
  defaultCountry?: string
}): { valid: ImportRecord[]; errors: RowError[] } {
  const { columns, rows, lines, defs, defaultCountry = "IN" } = input
  const valid: ImportRecord[] = []
  const errors: RowError[] = []
  const emailLines = new Map<string, number>()

  rows.forEach((row, index) => {
    const line = lines?.[index] ?? index + 2
    if (!Array.isArray(row) || row.length !== columns.length) {
      errors.push({
        line,
        message: `Expected ${columns.length} columns but found ${Array.isArray(row) ? row.length : 0}.`,
      })
      return
    }

    const cells: Record<string, string> = {}
    const custom: Record<string, string> = {}
    columns.forEach((target, column) => {
      if (target === null) return
      const value = cleanCell(row[column])
      if (target.startsWith("custom:")) custom[target.slice("custom:".length)] = value
      else cells[target] = value
    })

    let firstName = cells.firstName ?? ""
    let lastName = cells.lastName ?? ""
    if (cells.fullName) {
      const [first, ...rest] = cells.fullName.split(/\s+/)
      if (!firstName) firstName = first
      if (!lastName) lastName = rest.join(" ")
    }
    const original: ImportRecord["original"] = {}
    const cleanedFirst = normalizeName(firstName)
    if (cleanedFirst !== firstName) original.firstName = firstName
    firstName = cleanedFirst
    const cleanedLast = normalizeName(lastName)
    if (cleanedLast !== lastName) original.lastName = lastName
    lastName = cleanedLast
    const email = (cells.email ?? "").toLowerCase()
    const rawPhone = cells.phone ?? ""
    const phone = normalizePhone(rawPhone, defaultCountry)
    if (phone !== rawPhone) original.phone = rawPhone
    const company = cells.company ?? ""

    const problems: string[] = []
    if (!firstName) problems.push("First name is missing.")
    if (firstName.length > FIELD_LIMITS.firstName) problems.push("First name is too long.")
    if (lastName.length > FIELD_LIMITS.lastName) problems.push("Last name is too long.")
    if (email && (email.length > FIELD_LIMITS.email || !EMAIL.test(email))) {
      problems.push(`"${email.slice(0, 60)}" is not a valid email address.`)
    }
    if (phone.length > FIELD_LIMITS.phone) problems.push("Phone is too long.")
    if (company.length > FIELD_LIMITS.company) problems.push("Company is too long.")

    const coerced = coerceCustomFields(defs, custom)
    problems.push(...Object.values(coerced.errors))

    const tags = parseTagCell(cells.tags ?? "")
    const badTag = tags.find((name) => tagNameError(name))
    if (badTag) problems.push(`Tag "${badTag.slice(0, 40)}…" is too long. Use ${TAG_LIMITS.nameMax} characters or fewer.`)
    if (tags.length > TAG_LIMITS.perContact) {
      problems.push(`A contact can have at most ${TAG_LIMITS.perContact} tags (this row has ${tags.length}).`)
    }

    if (problems.length === 0 && email) {
      const firstSeen = emailLines.get(email)
      if (firstSeen !== undefined) {
        problems.push(`Duplicate email ${email} (first seen on line ${firstSeen}).`)
      }
    }

    if (problems.length > 0) {
      errors.push({ line, message: problems.join(" ") })
      return
    }

    if (email) emailLines.set(email, line)
    valid.push({
      line,
      firstName,
      lastName,
      email: email || null,
      phone: phone || null,
      company: company || null,
      customFields: coerced.values,
      tags,
      original,
    })
  })

  return { valid, errors }
}
