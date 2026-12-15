import { describe, expect, it } from "vitest"
import type { DupContact, DuplicatePair } from "./duplicates"
import type { MergeContact } from "./merge"
import {
  defaultKeptId,
  displayValue,
  fieldLabel,
  mergeConfirmCopy,
  parseDataQualityTab,
  REASON_LABELS,
  removePair,
  removePairsWith,
  skippedNotes,
  toDate,
} from "./view-logic"

const A = "00000000-0000-4000-8000-00000000000a"
const B = "00000000-0000-4000-8000-00000000000b"
const C = "00000000-0000-4000-8000-00000000000c"

const dup = (id: string, createdAt: string): DupContact => ({
  id,
  name: "Ann Lee",
  email: null,
  phone: null,
  companyName: null,
  createdAt,
})

const contact = (over: Partial<MergeContact> = {}): MergeContact => ({
  id: A,
  firstName: "Ann",
  lastName: "Lee",
  email: null,
  phone: null,
  companyId: null,
  ownerId: null,
  customFields: {},
  createdAt: new Date("2026-01-01T00:00:00Z"),
  ...over,
})

describe("parseDataQualityTab", () => {
  it("defaults to duplicates", () => {
    expect(parseDataQualityTab(undefined)).toBe("duplicates")
    expect(parseDataQualityTab("nope")).toBe("duplicates")
    expect(parseDataQualityTab(["tags", "industries"])).toBe("tags")
  })
  it("accepts the known tabs", () => {
    expect(parseDataQualityTab("tags")).toBe("tags")
    expect(parseDataQualityTab("industries")).toBe("industries")
  })
})

describe("REASON_LABELS", () => {
  it("names each reason", () => {
    expect(REASON_LABELS).toEqual({
      email: "Same email",
      phone: "Same phone",
      name: "Similar name, same company",
    })
  })
})

describe("skippedNotes", () => {
  it("is empty when nothing was skipped", () => {
    expect(skippedNotes({ sharedValues: 0, largeCompanies: 0 })).toEqual([])
  })
  it("shows only the non-zero notes", () => {
    expect(skippedNotes({ sharedValues: 3, largeCompanies: 0 })).toEqual([
      "Skipped 3 emails or phone numbers shared by more than 25 contacts.",
    ])
    expect(skippedNotes({ sharedValues: 0, largeCompanies: 2 })).toEqual([
      "Skipped 2 companies with more than 500 contacts when comparing names.",
    ])
    expect(skippedNotes({ sharedValues: 1, largeCompanies: 1 })).toHaveLength(2)
  })
})

describe("removePair / removePairsWith", () => {
  const pairs: DuplicatePair[] = [
    { a: A, b: B, reason: "email" },
    { a: A, b: C, reason: "phone" },
    { a: B, b: C, reason: "name" },
  ]
  it("removes one pair in either order", () => {
    expect(removePair(pairs, B, A)).toEqual(pairs.slice(1))
  })
  it("removes every pair containing the deleted contact, case-insensitively", () => {
    expect(removePairsWith(pairs, B.toUpperCase())).toEqual([{ a: A, b: C, reason: "phone" }])
  })
})

describe("defaultKeptId", () => {
  it("keeps the older contact", () => {
    expect(defaultKeptId([dup(A, "2026-02-01T00:00:00Z"), dup(B, "2026-01-01T00:00:00Z")])).toBe(B)
    expect(defaultKeptId([dup(A, "2026-01-01T00:00:00Z"), dup(B, "2026-02-01T00:00:00Z")])).toBe(A)
  })
  it("keeps the first one on a tie", () => {
    expect(defaultKeptId([dup(A, "2026-01-01T00:00:00Z"), dup(B, "2026-01-01T00:00:00Z")])).toBe(A)
  })
})

describe("toDate", () => {
  it("accepts a Date or an ISO string", () => {
    const date = new Date("2026-01-01T00:00:00Z")
    expect(toDate(date).getTime()).toBe(date.getTime())
    expect(toDate("2026-01-01T00:00:00Z").getTime()).toBe(date.getTime())
  })
})

describe("fieldLabel", () => {
  const defs = [{ key: "tier", label: "Tier", type: "text" as const }]
  it("uses contact form labels for core fields", () => {
    expect(fieldLabel("firstName", defs)).toBe("First name")
    expect(fieldLabel("lastName", defs)).toBe("Last name")
    expect(fieldLabel("email", defs)).toBe("Email")
    expect(fieldLabel("phone", defs)).toBe("Phone")
    expect(fieldLabel("companyId", defs)).toBe("Company")
    expect(fieldLabel("ownerId", defs)).toBe("Owner")
  })
  it("uses the custom field label, falling back to the key", () => {
    expect(fieldLabel("custom:tier", defs)).toBe("Tier")
    expect(fieldLabel("custom:legacy_id", defs)).toBe("legacy_id")
  })
})

describe("displayValue", () => {
  const lookups = {
    companyByContact: new Map([[A, "Acme"]]),
    memberNames: new Map([["user-1", "Sam Ray"]]),
  }
  it("shows names, not ids, for company and owner", () => {
    const c = contact({ companyId: "co-1", ownerId: "user-1" })
    expect(displayValue("companyId", c, lookups)).toBe("Acme")
    expect(displayValue("ownerId", c, lookups)).toBe("Sam Ray")
  })
  it("falls back for unknown or empty owner and company", () => {
    expect(displayValue("ownerId", contact(), lookups)).toBe("Unassigned")
    expect(displayValue("ownerId", contact({ ownerId: "user-9" }), lookups)).toBe("user-9")
    expect(displayValue("companyId", contact({ id: B }), lookups)).toBeNull()
  })
  it("formats core and custom values, empty as null", () => {
    const c = contact({ email: " ", phone: "555", customFields: { tier: "Gold", n: 3, list: ["a", "b"] } })
    expect(displayValue("email", c, lookups)).toBeNull()
    expect(displayValue("phone", c, lookups)).toBe("555")
    expect(displayValue("custom:tier", c, lookups)).toBe("Gold")
    expect(displayValue("custom:n", c, lookups)).toBe("3")
    expect(displayValue("custom:list", c, lookups)).toBe("a, b")
    expect(displayValue("custom:missing", c, lookups)).toBeNull()
  })
})

describe("mergeConfirmCopy", () => {
  it("uses the spec copy", () => {
    expect(mergeConfirmCopy({ activities: 3, deals: 1, attachments: 0, tags: 2 }, "Ann Lee")).toBe(
      "3 activities, 1 deals, 0 attachments, 2 tags will move. Ann Lee will be deleted. This can't be undone.",
    )
  })
})
