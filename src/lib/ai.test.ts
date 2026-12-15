import { describe, expect, it } from "vitest"
import { importCountry, isAiAvailable } from "./ai-settings"

describe("isAiAvailable", () => {
  it("is on by default when configured", () => {
    expect(isAiAvailable({}, true)).toBe(true)
  })
  it("is off when the company disables it", () => {
    expect(isAiAvailable({ ai: { enabled: false } }, true)).toBe(false)
  })
  it("is off when the server is not configured", () => {
    expect(isAiAvailable({ ai: { enabled: true } }, false)).toBe(false)
  })
})

describe("importCountry", () => {
  it("defaults to IN", () => {
    expect(importCountry({})).toBe("IN")
  })
  it("uses the stored country", () => {
    expect(importCountry({ import: { defaultCountry: "AE" } })).toBe("AE")
  })
  it("ignores a malformed value", () => {
    expect(importCountry({ import: { defaultCountry: "india" } })).toBe("IN")
  })
})
