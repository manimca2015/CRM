import { describe, expect, it } from "vitest"
import { buildSummaryPrompt, type SummaryInput } from "@/features/summary/summary"
import {
  FOLLOW_UP_LIMITS,
  buildFollowUpPrompt,
  cleanFollowUp,
  logContentFor,
  mailtoHref,
  panelView,
  senderFirstName,
} from "./follow-up"

const input: SummaryInput = {
  kind: "contact",
  facts: [
    ["Contact", "Ann"],
    ["Company", "Acme"],
  ],
  activities: [
    {
      type: "call",
      at: new Date("2026-12-15T10:00:00Z"),
      author: "Sam",
      content: "Discussed pricing; Ann wants the annual plan quote.",
      dueDate: null,
      completedAt: null,
    },
  ],
  openTasks: [],
  today: new Date("2026-12-16T09:00:00Z"),
  timeZone: "UTC",
}

describe("senderFirstName", () => {
  it("keeps the first name and drops emails or blanks", () => {
    expect(senderFirstName("Sam Lee")).toBe("Sam")
    expect(senderFirstName("sam@example.com")).toBeNull()
    expect(senderFirstName("  ")).toBeNull()
    expect(senderFirstName(null)).toBeNull()
  })
})

describe("buildFollowUpPrompt", () => {
  it("includes tone, redacted intent, sender and the record history", () => {
    const p = buildFollowUpPrompt(input, {
      intent: "send pricing to a@b.co or +91 98765 43210",
      tone: "brief",
      sender: "Sam",
    })
    expect(p.user).toContain("[email]")
    expect(p.user).toContain("[phone]")
    expect(p.user).not.toContain("a@b.co")
    expect(p.user).toContain("Tone: brief")
    expect(p.user).toContain("Sign as: Sam")
    expect(p.user).toContain(buildSummaryPrompt(input).user)
    expect(p.system).toMatch(/placeholder/i)
    expect(p.system).toMatch(/send it themselves/i)
  })

  it("caps the intent at 200 characters and omits the sign line without a sender", () => {
    const p = buildFollowUpPrompt(input, { intent: "x".repeat(300), tone: "friendly", sender: null })
    expect(p.user).toContain("x".repeat(FOLLOW_UP_LIMITS.intentChars))
    expect(p.user).not.toContain("x".repeat(FOLLOW_UP_LIMITS.intentChars + 1))
    expect(p.user).not.toContain("Sign as: x")
  })

  it("without an intent, follows up on the most recent activity", () => {
    const p = buildFollowUpPrompt(input, { intent: "   ", tone: "friendly", sender: null })
    expect(p.user).toMatch(/Purpose: follow up on the most recent activity/)
  })
})

describe("cleanFollowUp", () => {
  it("trims to the limits with a one-line subject", () => {
    const d = cleanFollowUp({ subject: `Hi\nthere ${"s".repeat(200)}`, body: ` ${"b".repeat(4000)} ` })
    expect(d?.subject.startsWith("Hi there ")).toBe(true)
    expect(d?.subject).toHaveLength(FOLLOW_UP_LIMITS.subjectChars)
    expect(d?.body).toHaveLength(FOLLOW_UP_LIMITS.bodyChars)
  })

  it("keeps the body's line breaks", () => {
    expect(cleanFollowUp({ subject: "Hi", body: "Hi Ann,\n\nThanks.\n" })?.body).toBe("Hi Ann,\n\nThanks.")
  })

  it("rejects an empty subject or body", () => {
    expect(cleanFollowUp({ subject: " ", body: "x" })).toBeNull()
    expect(cleanFollowUp({ subject: "x", body: "\n" })).toBeNull()
  })
})

describe("mailtoHref", () => {
  it("encodes the subject and body", () => {
    expect(mailtoHref("ann@co.com", { subject: "Hi & bye", body: "Line 1\nLine 2" })).toEqual({
      href: "mailto:ann@co.com?subject=Hi%20%26%20bye&body=Line%201%0D%0ALine%202",
      bodyIncluded: true,
    })
  })

  it("drops a body that makes the link too long", () => {
    expect(mailtoHref("ann@co.com", { subject: "Hi", body: "x".repeat(2000) })).toEqual({
      href: "mailto:ann@co.com?subject=Hi",
      bodyIncluded: false,
    })
  })
})

describe("logContentFor", () => {
  it("formats the email and caps it at 5,000 characters", () => {
    expect(logContentFor({ subject: "S", body: "B" })).toBe("Subject: S\n\nB")
    expect(logContentFor({ subject: "S", body: "b".repeat(6000) })).toHaveLength(FOLLOW_UP_LIMITS.logChars)
  })
})

describe("follow-up review fixes", () => {
  it("without a sender, tells the model to end without a name", () => {
    const p = buildFollowUpPrompt(input, { tone: "friendly", sender: null })
    expect(p.user).toContain("Sign as: (end without a name)")
  })

  it("keeps an edited draft visible when a re-draft fails or finds no history", () => {
    expect(panelView({ pending: false, error: "Couldn't draft an email. Try again.", noHistory: false, hasDraft: true })).toEqual({
      skeleton: false,
      notice: "error",
      showDraft: true,
    })
    expect(panelView({ pending: false, error: null, noHistory: true, hasDraft: true })).toEqual({
      skeleton: false,
      notice: "no-history",
      showDraft: true,
    })
    expect(panelView({ pending: true, error: null, noHistory: false, hasDraft: true })).toEqual({
      skeleton: true,
      notice: null,
      showDraft: false,
    })
    expect(panelView({ pending: false, error: null, noHistory: false, hasDraft: false })).toEqual({
      skeleton: false,
      notice: null,
      showDraft: false,
    })
  })
})
