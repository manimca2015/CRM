import { describe, expect, it } from "vitest"
import type { CustomFieldDef } from "@/db/schema"
import { coerceCustomFields, displayCustomValue, mergeCustomFields } from "./custom-fields"

const defs: CustomFieldDef[] = [
  { key: "nickname", label: "Nickname", type: "text" },
  { key: "score", label: "Score", type: "number" },
  { key: "birthday", label: "Birthday", type: "date" },
  { key: "tier", label: "Tier", type: "select", options: ["Gold", "Silver"] },
]

describe("coerceCustomFields", () => {
  it("coerces each type and drops blanks", () => {
    const result = coerceCustomFields(defs, {
      nickname: "  Ace ",
      score: " 42.5 ",
      birthday: "1990-02-28",
      tier: "Gold",
    })
    expect(result.errors).toEqual({})
    expect(result.values).toEqual({
      nickname: "Ace",
      score: 42.5,
      birthday: "1990-02-28",
      tier: "Gold",
    })
    expect(coerceCustomFields(defs, { nickname: "", score: "  ", tier: null }).values).toEqual({})
  })

  it("accepts numbers that arrive as numbers", () => {
    expect(coerceCustomFields(defs, { score: 7 }).values).toEqual({ score: 7 })
  })

  it("ignores keys the tenant has not defined", () => {
    const result = coerceCustomFields(defs, { __proto__: "x", admin: "true", nickname: "A" })
    expect(result.values).toEqual({ nickname: "A" })
  })

  it("reports invalid values per field", () => {
    const result = coerceCustomFields(defs, {
      score: "12abc",
      birthday: "2026-02-30",
      tier: "Platinum",
      nickname: "x".repeat(501),
    })
    expect(result.values).toEqual({})
    expect(Object.keys(result.errors).sort()).toEqual(["birthday", "nickname", "score", "tier"])
    expect(result.errors.score).toMatch(/number/i)
    expect(result.errors.birthday).toMatch(/date/i)
    expect(result.errors.tier).toMatch(/Gold, Silver/)
  })

  it("rejects non-finite numbers and non-scalar input", () => {
    expect(coerceCustomFields(defs, { score: "Infinity" }).errors.score).toBeDefined()
    expect(coerceCustomFields(defs, { score: "1e999" }).errors.score).toBeDefined()
    expect(coerceCustomFields(defs, { nickname: { a: 1 } }).errors.nickname).toBeDefined()
  })

  it("matches select options case-insensitively and stores the canonical option", () => {
    expect(coerceCustomFields(defs, { tier: "gold" }).values).toEqual({ tier: "Gold" })
  })
})

describe("mergeCustomFields", () => {
  it("keeps stored values for fields that are no longer defined", () => {
    expect(mergeCustomFields(defs, { legacy: "keep", nickname: "Old", score: 1 }, { nickname: "New" })).toEqual(
      { legacy: "keep", nickname: "New" }
    )
  })
})

describe("displayCustomValue", () => {
  it("formats by type", () => {
    expect(displayCustomValue(defs[2], "1990-02-28")).toBe("Feb 28, 1990")
    expect(displayCustomValue(defs[1], 1234.5)).toBe("1,234.5")
    expect(displayCustomValue(defs[0], "Ace")).toBe("Ace")
    expect(displayCustomValue(defs[0], undefined)).toBe("")
    expect(displayCustomValue(defs[0], { a: 1 })).toBe("")
  })
})
