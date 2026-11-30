import { describe, expect, it } from "vitest"
import { baseMimeType, isAllowedMimeType, keyIsInFolder, uploadProblem } from "./rules"

const MAX = 25 * 1024 * 1024
const pdf = { fileName: "quote.pdf", mimeType: "application/pdf", sizeBytes: 1024 }

describe("uploadProblem", () => {
  it("accepts an ordinary file", () => {
    expect(uploadProblem(pdf, MAX)).toBeNull()
    expect(uploadProblem({ ...pdf, sizeBytes: MAX }, MAX)).toBeNull()
  })
  it("rejects an oversized file", () => {
    expect(uploadProblem({ ...pdf, sizeBytes: MAX + 1 }, MAX)).toMatch(/too large.*25 MB/)
  })
  it("rejects empty and nonsensical sizes", () => {
    expect(uploadProblem({ ...pdf, sizeBytes: 0 }, MAX)).toMatch(/empty/)
    expect(uploadProblem({ ...pdf, sizeBytes: -5 }, MAX)).toMatch(/empty/)
    expect(uploadProblem({ ...pdf, sizeBytes: 1.5 }, MAX)).toMatch(/empty/)
  })
  it("rejects types that are not on the list", () => {
    expect(uploadProblem({ ...pdf, mimeType: "text/html" }, MAX)).toMatch(/isn't supported/)
    expect(uploadProblem({ ...pdf, mimeType: "image/svg+xml" }, MAX)).toMatch(/isn't supported/)
    expect(uploadProblem({ ...pdf, mimeType: "" }, MAX)).toMatch(/isn't supported/)
  })
  it("rejects bad names", () => {
    expect(uploadProblem({ ...pdf, fileName: "  " }, MAX)).toMatch(/needs a name/)
    expect(uploadProblem({ ...pdf, fileName: "a/b.pdf" }, MAX)).toMatch(/aren't allowed/)
    expect(uploadProblem({ ...pdf, fileName: "a\\b.pdf" }, MAX)).toMatch(/aren't allowed/)
    expect(uploadProblem({ ...pdf, fileName: `${"a".repeat(260)}.pdf` }, MAX)).toMatch(/too long/)
  })
})

describe("mime types", () => {
  it("ignores parameters and case", () => {
    expect(baseMimeType("Text/Plain; charset=utf-8")).toBe("text/plain")
    expect(isAllowedMimeType("text/plain; charset=utf-8")).toBe(true)
    expect(isAllowedMimeType(null)).toBe(false)
  })
})

describe("keyIsInFolder", () => {
  const tenant = "tenants/11111111-1111-4111-8111-111111111111/"
  const folder = `${tenant}deals/22222222-2222-4222-8222-222222222222/`

  it("accepts a key our key builder would produce", () => {
    expect(keyIsInFolder(`${folder}33333333-3333-4333-8333-333333333333-quote.pdf`, folder)).toBe(true)
  })
  it("rejects a key under another tenant", () => {
    const other = folder.replace("1111", "9999")
    expect(keyIsInFolder(`${other}x.pdf`, folder)).toBe(false)
  })
  it("rejects a key under another record or in the branding folder", () => {
    expect(keyIsInFolder(`${tenant}deals/44444444-4444-4444-8444-444444444444/x.pdf`, folder)).toBe(false)
    expect(keyIsInFolder(`${tenant}contacts/22222222-2222-4222-8222-222222222222/x.pdf`, folder)).toBe(false)
    expect(keyIsInFolder(`${tenant}branding/logo.png`, folder)).toBe(false)
  })
  it("rejects traversal, nesting and the bare folder", () => {
    expect(keyIsInFolder(`${folder}../x.pdf`, folder)).toBe(false)
    expect(keyIsInFolder(`${folder}a/b.pdf`, folder)).toBe(false)
    expect(keyIsInFolder(`${folder}a..b.pdf`, folder)).toBe(false)
    expect(keyIsInFolder(folder, folder)).toBe(false)
  })
})
