import { describe, expect, it } from "vitest"
import { MAX_QUERY_LENGTH, buildPrefixTsquery, normalizeSearchInput } from "./tsquery"

describe("buildPrefixTsquery", () => {
  it("returns null when there is nothing searchable", () => {
    expect(buildPrefixTsquery("")).toBeNull()
    expect(buildPrefixTsquery("   ")).toBeNull()
    expect(buildPrefixTsquery("&|!():*'\"\\")).toBeNull()
  })

  it("prefix-matches a single word, lowercased and quoted", () => {
    expect(buildPrefixTsquery("North")).toBe("'north':*")
  })

  it("requires every word", () => {
    expect(buildPrefixTsquery("ava  thompson")).toBe("'ava':* & 'thompson':*")
  })

  it("never lets tsquery operators or quotes through", () => {
    const query = buildPrefixTsquery("a' | !b:* <-> (c) \\ & d")
    expect(query).toBe("'a':* & 'b':* & 'c':* & 'd':*")
  })

  it("keeps an email or domain as one lexeme, with its parts as a fallback", () => {
    expect(buildPrefixTsquery("ava.thompson@northwind.ex")).toBe(
      "('ava.thompson@northwind.ex':* | ('ava':* & 'thompson':* & 'northwind':* & 'ex':*))"
    )
    expect(buildPrefixTsquery("globex.example plant")).toBe(
      "('globex.example':* | ('globex':* & 'example':*)) & 'plant':*"
    )
  })

  it("strips punctuation at the edges of a word", () => {
    expect(buildPrefixTsquery("(north),")).toBe("'north':*")
    expect(buildPrefixTsquery("o'brien")).toBe("'o':* & 'brien':*")
  })

  it("handles non-ASCII letters", () => {
    expect(buildPrefixTsquery("Zoë Åndersson")).toBe("'zoë':* & 'åndersson':*")
  })

  it("caps the number of terms", () => {
    const query = buildPrefixTsquery("a b c d e f g h i j k l")!
    expect(query.split(" & ")).toHaveLength(8)
  })
})

describe("normalizeSearchInput", () => {
  it("trims, collapses whitespace and caps the length", () => {
    expect(normalizeSearchInput("  north   wind ")).toBe("north wind")
    expect(normalizeSearchInput("x".repeat(500))).toHaveLength(MAX_QUERY_LENGTH)
    expect(normalizeSearchInput(null)).toBe("")
  })
})
