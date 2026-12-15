import { describe, expect, it } from "vitest"
import { dbErrorCode } from "./db-error"

describe("dbErrorCode", () => {
  it("reads the code from the cause first", () => {
    expect(dbErrorCode({ code: "XX000", cause: { code: "42P01" } })).toBe("42P01")
  })

  it("falls back to the error's own code", () => {
    expect(dbErrorCode({ code: "57014" })).toBe("57014")
    expect(dbErrorCode({ code: "57014", cause: { code: 5 } })).toBe("57014")
    expect(dbErrorCode({ code: "57014", cause: "boom" })).toBe("57014")
  })

  it("returns undefined for non-objects and non-string codes", () => {
    expect(dbErrorCode(null)).toBeUndefined()
    expect(dbErrorCode(undefined)).toBeUndefined()
    expect(dbErrorCode("42P01")).toBeUndefined()
    expect(dbErrorCode({ code: 42 })).toBeUndefined()
  })

  it("never returns message text", () => {
    expect(dbErrorCode(new Error("insert ... params: Ravi Kumar, 9876543210"))).toBeUndefined()
  })
})
