import { describe, expect, it } from "vitest"
import {
  checkMergePair,
  defaultChoices,
  fieldsTakenFromOther,
  mergedValues,
  mergeFields,
  type MergeContact,
} from "./merge"

function contact(overrides: Partial<MergeContact> = {}): MergeContact {
  return {
    id: "a",
    firstName: "Ana",
    lastName: "Silva",
    email: null,
    phone: null,
    companyId: null,
    ownerId: null,
    customFields: {},
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  }
}

describe("mergeFields", () => {
  it("lists the six core fields and every custom key on either contact", () => {
    const kept = contact({ customFields: { tier: "gold" } })
    const other = contact({ id: "b", customFields: { tier: "silver", source: "web" } })
    expect(mergeFields(kept, other)).toEqual([
      "firstName",
      "lastName",
      "email",
      "phone",
      "companyId",
      "ownerId",
      "custom:tier",
      "custom:source",
    ])
  })
})

describe("defaultChoices", () => {
  it("takes the other's email when the kept one has none", () => {
    const kept = contact({ email: null })
    const other = contact({ id: "b", email: "ana@example.com" })
    expect(defaultChoices(kept, other).email).toBe("other")
  })

  it("keeps the kept email when both have one", () => {
    const kept = contact({ email: "ana@old.example" })
    const other = contact({ id: "b", email: "ana@example.com" })
    expect(defaultChoices(kept, other).email).toBe("kept")
  })

  it("treats a blank string as empty", () => {
    const kept = contact({ phone: "  " })
    const other = contact({ id: "b", phone: "555 0100" })
    expect(defaultChoices(kept, other).phone).toBe("other")
  })

  it("keeps the kept value when both are empty", () => {
    const kept = contact({ phone: null })
    const other = contact({ id: "b", phone: "" })
    expect(defaultChoices(kept, other).phone).toBe("kept")
  })
})

describe("mergedValues", () => {
  it("keeps a custom value that only the other contact has", () => {
    const kept = contact({ customFields: { tier: "gold" } })
    const other = contact({ id: "b", customFields: { source: "web" } })
    expect(mergeFields(kept, other)).toContain("custom:source")
    const merged = mergedValues(kept, other, defaultChoices(kept, other))
    expect(merged.customFields).toEqual({ tier: "gold", source: "web" })
  })

  it("never empties the first name", () => {
    const kept = contact({ firstName: "Ana" })
    const other = contact({ id: "b", firstName: "" })
    expect(mergedValues(kept, other, { firstName: "other" }).firstName).toBe("Ana")
  })

  it("never empties the last name", () => {
    const kept = contact({ lastName: "Silva" })
    const other = contact({ id: "b", lastName: "   " })
    expect(mergedValues(kept, other, { lastName: "other" }).lastName).toBe("Silva")
  })

  it("treats a missing choice as kept", () => {
    const kept = contact({ email: "ana@old.example", ownerId: "u1" })
    const other = contact({ id: "b", email: "ana@example.com", ownerId: "u2" })
    const merged = mergedValues(kept, other, {})
    expect(merged.email).toBe("ana@old.example")
    expect(merged.ownerId).toBe("u1")
  })

  it("takes chosen core values from the other contact", () => {
    const kept = contact({ email: "ana@old.example", companyId: "c1" })
    const other = contact({ id: "b", email: "ana@example.com", companyId: "c2" })
    const merged = mergedValues(kept, other, { email: "other", companyId: "other" })
    expect(merged.email).toBe("ana@example.com")
    expect(merged.companyId).toBe("c2")
  })

  it("ignores unknown choice keys and never adds keys from neither contact", () => {
    const kept = contact({ customFields: { tier: "gold" } })
    const other = contact({ id: "b" })
    const merged = mergedValues(kept, other, { "custom:ghost": "other", nonsense: "other" } as never)
    expect(merged.customFields).toEqual({ tier: "gold" })
  })

  it("drops a kept custom value when the person picks the other's empty one", () => {
    const kept = contact({ customFields: { tier: "gold" } })
    const other = contact({ id: "b" })
    expect(mergedValues(kept, other, { "custom:tier": "other" }).customFields).toEqual({})
  })
})

describe("fieldsTakenFromOther", () => {
  it("lists only fields chosen from the other contact whose value changed", () => {
    const kept = contact({ firstName: "Ana", email: null, phone: "555", customFields: { tier: "gold" } })
    const other = contact({
      id: "b",
      firstName: "",
      email: "ana@example.com",
      phone: "555",
      customFields: { tier: "silver" },
    })
    const choices = { firstName: "other", email: "other", phone: "other", "custom:tier": "other" } as const
    expect(fieldsTakenFromOther(kept, other, choices)).toEqual(["email", "custom:tier"])
  })
})

describe("checkMergePair", () => {
  it("rejects the same contact twice", () => {
    expect(checkMergePair("x", "x", [])).toBe("Pick two different contacts.")
  })

  it("rejects a pair when one contact is gone", () => {
    expect(checkMergePair("a", "b", [contact({ id: "a" })])).toBe(
      "One of these contacts no longer exists. Refresh and try again.",
    )
  })

  it("accepts two different contacts that both exist", () => {
    expect(checkMergePair("a", "b", [contact({ id: "a" }), contact({ id: "b" })])).toBeNull()
  })

  it("compares ids case-insensitively", () => {
    expect(checkMergePair("A", "b", [contact({ id: "a" }), contact({ id: "B" })])).toBeNull()
    expect(checkMergePair("A", "a", [contact({ id: "a" })])).toBe("Pick two different contacts.")
  })
})
