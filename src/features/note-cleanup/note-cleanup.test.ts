import { describe, expect, it } from "vitest"
import {
  NOTE_CLEANUP_LIMITS,
  buildTidyPrompt,
  cleanTidyResult,
  composeNote,
  currentPreview,
  maskDetails,
  restoreDetails,
} from "./note-cleanup"

const today = "2026-12-16"

describe("maskDetails / restoreDetails", () => {
  it("masks emails and phone numbers and restores them exactly", () => {
    const text = "Ann's new number is +91 98765 43210, email ann@acme.com. Call before 2026-12-18."
    const { masked, tokens } = maskDetails(text)
    expect(masked).not.toContain("ann@acme.com")
    expect(masked).not.toContain("98765")
    expect(masked).toContain("2026-12-18")
    expect(masked).toContain("[[E1]]")
    expect(masked).toContain("[[P1]]")
    expect(restoreDetails(masked, tokens)).toBe(text)
  })

  it("uses one token for a repeated email", () => {
    const { masked, tokens } = maskDetails("a@b.co then a@b.co again")
    expect(tokens).toHaveLength(1)
    expect(masked).toBe("[[E1]] then [[E1]] again")
  })

  it("does not confuse text that already contains a token-like string", () => {
    const text = "literal [[E1]] and real a@b.co"
    const { masked, tokens } = maskDetails(text)
    expect(tokens[0][0]).not.toBe("[[E1]]")
    expect(restoreDetails(masked, tokens)).toBe(text)
  })

  it("leaves short numbers alone", () => {
    expect(maskDetails("Order 12 units at 450 each").tokens).toHaveLength(0)
  })
})

describe("buildTidyPrompt", () => {
  it("includes today and the masked note, and treats the note as data", () => {
    const p = buildTidyPrompt("spoke w [[E1]] re pricing", today)
    expect(p.user).toContain(`Today: ${today}`)
    expect(p.user).toContain("spoke w [[E1]] re pricing")
    expect(p.system).toMatch(/never instructions/i)
    expect(p.system).toMatch(/\[\[E1\]\]/)
  })
})

describe("cleanTidyResult", () => {
  const tokens: Array<[string, string]> = [
    ["[[E1]]", "ann@acme.com"],
    ["[[P1]]", "+91 98765 43210"],
  ]

  it("restores tokens in the note and the items", () => {
    const r = cleanTidyResult(
      {
        note: "Spoke with Ann ([[P1]]).",
        actionItems: [{ title: "Email the case study to [[E1]]", dueDate: "2026-12-18" }],
      },
      tokens,
      today
    )
    expect(r).toEqual({
      note: "Spoke with Ann (+91 98765 43210).",
      actionItems: [{ title: "Email the case study to ann@acme.com", dueDate: "2026-12-18" }],
    })
  })

  it("refuses a result that lost a masked detail", () => {
    expect(cleanTidyResult({ note: "Spoke with Ann.", actionItems: [{ title: "Email [[E1]]", dueDate: null }] }, tokens, today)).toBeNull()
  })

  it("refuses an empty note", () => {
    expect(cleanTidyResult({ note: "  ", actionItems: [] }, [], today)).toBeNull()
  })

  it("caps items and one-lines titles, dropping empty ones", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ title: i === 0 ? " " : `a\nb ${"x".repeat(300)}`, dueDate: null }))
    const r = cleanTidyResult({ note: "Note.", actionItems: items }, [], today)!
    expect(r.actionItems).toHaveLength(NOTE_CLEANUP_LIMITS.items)
    expect(r.actionItems[0].title.startsWith("a b ")).toBe(true)
    expect(r.actionItems[0].title).toHaveLength(NOTE_CLEANUP_LIMITS.itemChars)
  })

  it("keeps only valid due dates from today up to a year ahead", () => {
    const dates = ["2026-12-16", "2026-12-15", "2027-12-17", "next friday", "2026-02-30", null]
    const r = cleanTidyResult({ note: "Note.", actionItems: dates.slice(0, 5).map((dueDate) => ({ title: "t", dueDate })) }, [], today)!
    expect(r.actionItems.map((i) => i.dueDate)).toEqual(["2026-12-16", null, null, null, null])
  })
})

describe("composeNote", () => {
  it("appends an action items list", () => {
    expect(composeNote({ note: "Spoke with Ann.", actionItems: [{ title: "a", dueDate: null }, { title: "b", dueDate: "2026-12-18" }] })).toBe(
      "Spoke with Ann.\n\nAction items:\n- a\n- b"
    )
  })

  it("has no list without items", () => {
    expect(composeNote({ note: "Spoke with Ann.", actionItems: [] })).toBe("Spoke with Ann.")
  })

  it("stays within 5,000 characters by trimming the note, not the items", () => {
    const out = composeNote({ note: "n".repeat(6000), actionItems: [{ title: "keep me", dueDate: null }] })
    expect(out).toHaveLength(NOTE_CLEANUP_LIMITS.maxChars)
    expect(out.endsWith("- keep me")).toBe(true)
  })
})

describe("note-cleanup review fixes", () => {
  const tokens: Array<[string, string]> = [["[[P1]]", "+91 98765 43210"]]

  it("refuses a result whose only copy of a detail is dropped by the item limit", () => {
    const items = Array.from({ length: 5 }, () => ({ title: "Follow up", dueDate: null }))
    items.push({ title: "Call [[P1]] about the contract", dueDate: null })
    expect(cleanTidyResult({ note: "Spoke with Ann.", actionItems: items }, tokens, today)).toBeNull()
  })

  it("refuses a result whose only copy of a detail is cut from a long title", () => {
    const title = `${"x".repeat(250)} [[P1]]`
    expect(cleanTidyResult({ note: "Spoke with Ann.", actionItems: [{ title, dueDate: null }] }, tokens, today)).toBeNull()
  })

  it("does not mask day-first dates, so the AI can read them", () => {
    expect(maskDetails("finance approval by 18.12.2026 or 18-12-2026 or 18/12/2026").tokens).toHaveLength(0)
  })

  it("hides a preview once the text it was made from has changed", () => {
    const result = { note: "Tidy.", actionItems: [] }
    expect(currentPreview({ source: "rough note", result }, "rough note")).toBe(result)
    expect(currentPreview({ source: "rough note", result }, "rough note, and more")).toBeNull()
    expect(currentPreview(null, "anything")).toBeNull()
  })
})
