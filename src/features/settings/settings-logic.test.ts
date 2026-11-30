import { describe, expect, it } from "vitest"
import { brandPreview } from "./brand-preview"
import {
  addCustomField,
  fieldKeyFromLabel,
  normalizeOptions,
  removeCustomField,
  updateCustomField,
} from "./custom-fields"
import {
  dnsRecordFor,
  isApexDomain,
  normalizeDomainInput,
  validateCustomDomain,
} from "./domain-rules"
import { sniffImageType } from "./image-sniff"
import { moveStage, removesLastOpenStage } from "./stage-order"

describe("custom field keys", () => {
  it("slugifies the label", () => {
    expect(fieldKeyFromLabel("Lead Source", [])).toBe("lead_source")
    expect(fieldKeyFromLabel("  Renewal date (UTC)!  ", [])).toBe("renewal_date_utc")
    expect(fieldKeyFromLabel("Größe", [])).toBe("grosse")
  })

  it("falls back when nothing usable is left", () => {
    expect(fieldKeyFromLabel("???", [])).toBe("field")
    expect(fieldKeyFromLabel("日本", ["field"])).toBe("field_2")
  })

  it("is unique per entity", () => {
    expect(fieldKeyFromLabel("Tier", ["tier"])).toBe("tier_2")
    expect(fieldKeyFromLabel("Tier", ["tier", "tier_2"])).toBe("tier_3")
  })

  it("never yields a prototype key", () => {
    expect(fieldKeyFromLabel("constructor", [])).not.toBe("constructor")
    expect(fieldKeyFromLabel("__proto__", [])).not.toBe("__proto__")
  })
})

describe("custom field definitions", () => {
  const base = [{ key: "tier", label: "Tier", type: "text" as const }]

  it("adds a field with a generated key", () => {
    const result = addCustomField(base, { label: "Lead source", type: "select", options: ["Web", "web", " Referral ", ""] })
    expect(result).toEqual({
      ok: true,
      defs: [
        ...base,
        { key: "lead_source", label: "Lead source", type: "select", options: ["Web", "Referral"] },
      ],
    })
  })

  it("rejects a duplicate label and a select without options", () => {
    expect(addCustomField(base, { label: " tier ", type: "text" }).ok).toBe(false)
    expect(addCustomField(base, { label: "Stage", type: "select", options: [" "] }).ok).toBe(false)
  })

  it("drops options for non-select types", () => {
    const result = addCustomField([], { label: "Seats", type: "number", options: ["a"] })
    expect(result.ok && result.defs[0]).toEqual({ key: "seats", label: "Seats", type: "number" })
  })

  it("keeps the key and type on rename", () => {
    const result = updateCustomField(base, "tier", { label: "Customer tier" })
    expect(result).toEqual({
      ok: true,
      defs: [{ key: "tier", label: "Customer tier", type: "text" }],
    })
  })

  it("fails for an unknown key", () => {
    expect(updateCustomField(base, "nope", { label: "X" }).ok).toBe(false)
    expect(removeCustomField(base, "nope").ok).toBe(false)
  })

  it("removes a definition", () => {
    expect(removeCustomField(base, "tier")).toEqual({ ok: true, defs: [] })
  })

  it("normalizes options", () => {
    expect(normalizeOptions([" A ", "a", "B", ""])).toEqual(["A", "B"])
  })
})

describe("stage order", () => {
  const ids = ["a", "b", "c"]

  it("moves a stage up and down", () => {
    expect(moveStage(ids, "b", "up")).toEqual(["b", "a", "c"])
    expect(moveStage(ids, "b", "down")).toEqual(["a", "c", "b"])
  })

  it("leaves the order alone at the edges", () => {
    expect(moveStage(ids, "a", "up")).toEqual(ids)
    expect(moveStage(ids, "c", "down")).toEqual(ids)
  })

  it("returns null for an unknown stage", () => {
    expect(moveStage(ids, "x", "up")).toBeNull()
  })

  it("protects the last open stage", () => {
    const stages = [
      { id: "a", kind: "open" as const },
      { id: "b", kind: "won" as const },
    ]
    expect(removesLastOpenStage(stages, "a", null)).toBe(true)
    expect(removesLastOpenStage(stages, "a", "lost")).toBe(true)
    expect(removesLastOpenStage(stages, "a", "open")).toBe(false)
    expect(removesLastOpenStage(stages, "b", null)).toBe(false)
    expect(
      removesLastOpenStage([...stages, { id: "c", kind: "open" as const }], "a", null)
    ).toBe(false)
  })
})

describe("custom domain rules", () => {
  const root = "yourcrm.com"

  it("normalizes pasted input", () => {
    expect(normalizeDomainInput("  HTTPS://CRM.Acme.com/login?x=1 ")).toBe("crm.acme.com")
    expect(normalizeDomainInput("crm.acme.com:443")).toBe("crm.acme.com")
    expect(normalizeDomainInput("crm.acme.com.")).toBe("crm.acme.com")
  })

  it("accepts a normal hostname", () => {
    expect(validateCustomDomain("crm.acme.com", root)).toEqual({ ok: true, domain: "crm.acme.com" })
  })

  it("rejects invalid hostnames", () => {
    for (const bad of ["", "acme", "crm..acme.com", "-a.com", "192.168.0.1", "a b.com", "*.acme.com"]) {
      expect(validateCustomDomain(bad, root).ok, bad).toBe(false)
    }
  })

  it("rejects the root domain and its subdomains", () => {
    expect(validateCustomDomain("yourcrm.com", root).ok).toBe(false)
    expect(validateCustomDomain("www.yourcrm.com", root).ok).toBe(false)
    expect(validateCustomDomain("acme.yourcrm.com", "yourcrm.com:3000").ok).toBe(false)
    // A different domain that merely ends with the same letters is fine.
    expect(validateCustomDomain("notyourcrm.com", root).ok).toBe(true)
  })

  it("rejects hosts that can never be custom domains", () => {
    expect(validateCustomDomain("acme.vercel.app", root).ok).toBe(false)
    expect(validateCustomDomain("app.localhost", "localhost:3000").ok).toBe(false)
  })

  it("picks the DNS record by domain shape", () => {
    expect(isApexDomain("acme.com")).toBe(true)
    expect(isApexDomain("acme.co.uk")).toBe(true)
    expect(isApexDomain("crm.acme.com")).toBe(false)
    expect(isApexDomain("crm.acme.co.uk")).toBe(false)
    expect(dnsRecordFor("acme.com")).toEqual({ type: "A", name: "@", value: "76.76.21.21" })
    expect(dnsRecordFor("crm.acme.com")).toEqual({
      type: "CNAME",
      name: "crm",
      value: "cname.vercel-dns.com",
    })
    expect(dnsRecordFor("a.b.acme.co.uk").name).toBe("a.b")
  })
})

describe("image sniffing", () => {
  const bytes = (...values: number[]) => new Uint8Array([...values, ...new Array(16).fill(0)])
  const text = (value: string) => new TextEncoder().encode(value)

  it("detects formats from the bytes", () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png")
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg")
    expect(sniffImageType(bytes(0, 0, 1, 0))).toBe("image/x-icon")
    expect(
      sniffImageType(new Uint8Array([...text("RIFF"), 0, 0, 0, 0, ...text("WEBPVP8 ")]))
    ).toBe("image/webp")
    expect(sniffImageType(text('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe(
      "image/svg+xml"
    )
    expect(sniffImageType(text("﻿  <svg viewBox='0 0 1 1'></svg>"))).toBe("image/svg+xml")
  })

  it("rejects everything else, whatever it claims to be", () => {
    expect(sniffImageType(text("<html><script>alert(1)</script></html>"))).toBeNull()
    expect(sniffImageType(text("MZ executable"))).toBeNull()
    expect(sniffImageType(new Uint8Array())).toBeNull()
    expect(sniffImageType(text("GIF89a"))).toBeNull()
  })
})

describe("brand preview", () => {
  it("returns defaults when no colors are set", () => {
    const preview = brandPreview({})
    expect(preview.light.primary).toMatch(/^#[0-9a-f]{6}$/)
    expect(preview.adjustments).toEqual([])
  })

  it("uses the theme values the app will apply", () => {
    const preview = brandPreview({ primaryColor: "#2563eb" })
    expect(preview.light.primary).toBe("#2563eb")
    expect(preview.light.primaryForeground).toBe("#ffffff")
    expect(preview.adjustments).toEqual([])
  })

  it("reports a color that had to be adjusted for contrast", () => {
    const preview = brandPreview({ primaryColor: "#ffffff" })
    expect(preview.light.primary).not.toBe("#ffffff")
    expect(preview.dark.primary).toBe("#ffffff")
    expect(preview.adjustments).toEqual([
      { color: "primary", mode: "light", from: "#ffffff", to: preview.light.primary },
    ])
  })

  it("ignores invalid input", () => {
    expect(brandPreview({ primaryColor: "red;}" }).adjustments).toEqual([])
  })
})
