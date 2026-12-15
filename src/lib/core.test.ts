import { beforeAll, describe, expect, it } from "vitest"
import { brandCss, contrastRatio, ensureContrast, normalizeHex, readableTextOn } from "./branding"
import { createInviteToken, hashInviteToken, verifyInviteToken } from "./invite-token"
import { assignableRoles, can, canManageMember, recordScope } from "./permissions"
import { getPlan, isLapsed, planPrice, withinLimit } from "./plans"

describe("permissions", () => {
  it("keeps reps out of admin settings and team-wide data", () => {
    expect(can("rep", "settings.manage")).toBe(false)
    expect(can("rep", "members.manage")).toBe(false)
    expect(can("rep", "records.viewAll")).toBe(false)
    expect(can("rep", "records.delete")).toBe(false)
  })

  it("lets managers see and assign across the team but not change settings", () => {
    expect(can("manager", "records.viewAll")).toBe(true)
    expect(can("manager", "records.assign")).toBe(true)
    expect(can("manager", "analytics.viewTeam")).toBe(true)
    expect(can("manager", "settings.manage")).toBe(false)
    expect(can("manager", "billing.manage")).toBe(false)
  })

  it("gives owners and admins everything", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(can(role, "settings.manage")).toBe(true)
      expect(can(role, "billing.manage")).toBe(true)
      expect(can(role, "members.manage")).toBe(true)
    }
  })

  it("lets managers clean up records but only admins merge them", () => {
    expect(can("manager", "records.cleanup")).toBe(true)
    expect(can("rep", "records.cleanup")).toBe(false)
    expect(can("admin", "records.merge")).toBe(true)
    expect(can("owner", "records.merge")).toBe(true)
    expect(can("manager", "records.merge")).toBe(false)
  })

  it("scopes reps to their own records unless the tenant opts out", () => {
    expect(recordScope("rep", undefined)).toBe("own")
    expect(recordScope("rep", "own")).toBe("own")
    expect(recordScope("rep", "all")).toBe("all")
    expect(recordScope("manager", "own")).toBe("all")
  })

  it("stops admins from minting or removing owners and admins", () => {
    expect(assignableRoles("admin")).toEqual(["manager", "rep"])
    expect(canManageMember("admin", "owner")).toBe(false)
    expect(canManageMember("admin", "admin")).toBe(false)
    expect(canManageMember("owner", "owner")).toBe(true)
    expect(assignableRoles("manager")).toEqual([])
  })
})

describe("plans", () => {
  it("defaults to starter when there is no subscription", () => {
    expect(getPlan(undefined).id).toBe("starter")
    expect(getPlan({}).id).toBe("starter")
  })

  it("enforces the limit at the boundary", () => {
    expect(withinLimit({ plan: "starter" }, "users", 2)).toBe(true)
    expect(withinLimit({ plan: "starter" }, "users", 3)).toBe(false)
    expect(withinLimit({ plan: "starter" }, "contacts", 990, 10)).toBe(true)
    expect(withinLimit({ plan: "starter" }, "contacts", 990, 11)).toBe(false)
  })

  it("drops to Starter limits once a paid period has ended", () => {
    const now = Date.parse("2026-12-01T00:00:00Z")
    const paid = { plan: "pro" as const, status: "active" }
    expect(getPlan({ ...paid, currentPeriodEnd: "2026-12-02T00:00:00Z" }, now).id).toBe("pro")
    expect(getPlan({ ...paid, currentPeriodEnd: "2026-11-30T00:00:00Z" }, now).id).toBe("starter")
    // Exactly at the end counts as ended.
    expect(getPlan({ ...paid, currentPeriodEnd: "2026-12-01T00:00:00Z" }, now).id).toBe("starter")
    expect(isLapsed({ ...paid, currentPeriodEnd: "2026-11-30T00:00:00Z" }, now)).toBe(true)
  })

  it("never lapses a trial or an admin-set plan, which have no end date", () => {
    expect(getPlan({ plan: "pro", status: "trialing" }).id).toBe("pro")
    expect(getPlan({ plan: "agency", status: "active" }).id).toBe("agency")
    expect(isLapsed({ plan: "pro", status: "active", currentPeriodEnd: "garbage" })).toBe(false)
    expect(isLapsed(undefined)).toBe(false)
  })

  it("charges the listed price in paise", () => {
    expect(planPrice("pro")).toEqual({ amount: 649900, currency: "INR" })
  })

  it("has no custom domains on starter and unlimited seats on agency", () => {
    expect(withinLimit({ plan: "starter" }, "customDomains", 0)).toBe(false)
    expect(withinLimit({ plan: "pro" }, "customDomains", 0)).toBe(true)
    expect(withinLimit({ plan: "agency" }, "users", 10_000)).toBe(true)
  })
})

describe("branding", () => {
  it("normalizes hex colors and rejects anything else", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc")
    expect(normalizeHex("1d4ed8")).toBe("#1d4ed8")
    expect(normalizeHex("red")).toBeNull()
    expect(normalizeHex("#12345g")).toBeNull()
    expect(normalizeHex("#fff;} body{display:none")).toBeNull()
  })

  it("picks readable text for a brand color", () => {
    expect(readableTextOn("#1d4ed8")).toBe("#ffffff")
    expect(readableTextOn("#fde047")).toBe("#0a0a0a")
  })

  it("keeps a brand color visible on the surface it sits on", () => {
    // Near-black brand on the dark background would vanish.
    const adjusted = ensureContrast("#111111", "#0a0a0a")
    expect(contrastRatio(adjusted, "#0a0a0a")).toBeGreaterThanOrEqual(3)
    // Pale yellow on white likewise.
    expect(contrastRatio(ensureContrast("#fef9c3", "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(3)
    // A color that already works is left alone.
    expect(ensureContrast("#1d4ed8", "#ffffff")).toBe("#1d4ed8")
  })

  it("emits light and dark variables with AA text contrast on primary", () => {
    const css = brandCss({ primaryColor: "#1d4ed8", secondaryColor: "#0ea5e9", accentColor: "#f97316" })
    expect(css).toContain(":root{")
    expect(css).toContain(".dark{")
    for (const match of css.matchAll(/--primary:(#[0-9a-f]{6});--primary-foreground:(#[0-9a-f]{6})/g)) {
      expect(contrastRatio(match[1], match[2])).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("emits nothing for missing or invalid colors", () => {
    expect(brandCss(null)).toBe("")
    expect(brandCss({})).toBe("")
    expect(brandCss({ primaryColor: "</style><script>" })).toBe("")
  })
})

describe("invite tokens", () => {
  beforeAll(() => {
    process.env.BETTER_AUTH_SECRET = "test-secret"
  })

  it("verifies tokens it issued and stores only a hash", () => {
    const { token, tokenHash } = createInviteToken()
    expect(verifyInviteToken(token)).toBe(true)
    expect(tokenHash).toBe(hashInviteToken(token))
    expect(tokenHash).not.toContain(token.split(".")[0])
  })

  it("rejects tampered, truncated and foreign tokens", () => {
    const { token } = createInviteToken()
    const [payload, signature] = token.split(".")
    expect(verifyInviteToken(`${payload}x.${signature}`)).toBe(false)
    expect(verifyInviteToken(payload)).toBe(false)
    expect(verifyInviteToken(`${payload}.`)).toBe(false)
    expect(verifyInviteToken("")).toBe(false)
    expect(verifyInviteToken(`${token}.extra`)).toBe(false)
  })

  it("rejects tokens signed with a different secret", () => {
    const { token } = createInviteToken()
    process.env.BETTER_AUTH_SECRET = "other-secret"
    expect(verifyInviteToken(token)).toBe(false)
    process.env.BETTER_AUTH_SECRET = "test-secret"
  })
})
