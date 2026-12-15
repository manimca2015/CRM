import { describe, expect, it } from "vitest"
import { findTagByName, normalizeTagName, tagNameError, tagPickerChoices } from "./tags"

describe("tags", () => {
  it("normalizes names", () => {
    expect(normalizeTagName("  hot   lead ")).toBe("hot lead")
  })
  it("validates names", () => {
    expect(tagNameError("   ")).toBe("Enter a tag name.")
    expect(tagNameError("x".repeat(41))).toBe("Use 40 characters or fewer.")
    expect(tagNameError("x".repeat(40))).toBeNull()
  })
  it("finds tags case-insensitively", () => {
    expect(findTagByName([{ id: "1", name: "VIP" }], " vip ")?.id).toBe("1")
    expect(findTagByName([{ id: "1", name: "VIP" }], "VIPs")).toBeUndefined()
  })
})

describe("tagPickerChoices", () => {
  const all = [
    { id: "1", name: "Big VIP" },
    { id: "2", name: "VIP" },
    { id: "3", name: "VIP Client" },
  ]
  it("offers Create first when the text is only a prefix of a tag", () => {
    const choices = tagPickerChoices([{ id: "3", name: "VIP Client" }], new Set(), " VIP ")
    expect(choices.create).toBe("VIP")
    expect(choices.options.map((t) => t.id)).toEqual(["3"])
  })
  it("puts the exact match first and offers no Create", () => {
    const choices = tagPickerChoices(all, new Set(), "vip")
    expect(choices.create).toBeNull()
    expect(choices.options[0].id).toBe("2")
  })
  it("hides tags already on the contact and creates nothing for blank text", () => {
    const choices = tagPickerChoices(all, new Set(["2"]), "  ")
    expect(choices.create).toBeNull()
    expect(choices.options.map((t) => t.id)).toEqual(["1", "3"])
  })
})
