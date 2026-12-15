import { describe, expect, it } from "vitest"
import { findTagByName, normalizeTagName, tagNameError } from "./tags"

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
