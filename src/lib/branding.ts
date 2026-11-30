// Turns a tenant's brand colors into CSS custom properties for the shadcn theme,
// keeping text on brand colors readable (WCAG contrast) in light and dark mode.

import type { TenantBranding } from "@/db/schema"

type Rgb = [number, number, number]

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_RE.test(value.trim())
}

/** Normalizes to lowercase `#rrggbb`, or null if not a hex color. */
export function normalizeHex(value: unknown): string | null {
  if (!isHexColor(value)) return null
  let hex = value.trim().replace(/^#/, "").toLowerCase()
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c)
  return `#${hex}`
}

function toRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex([r, g, b]: Rgb) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`
}

export function relativeLuminance(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string) {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const LIGHT_TEXT = "#ffffff"
const DARK_TEXT = "#0a0a0a"
const LIGHT_BG = "#ffffff"
const DARK_BG = "#0a0a0a"

/** White or near-black, whichever reads better on `background`. */
export function readableTextOn(background: string) {
  return contrastRatio(background, LIGHT_TEXT) >= contrastRatio(background, DARK_TEXT)
    ? LIGHT_TEXT
    : DARK_TEXT
}

function mix(a: string, b: string, amount: number) {
  const ra = toRgb(a)
  const rb = toRgb(b)
  return toHex([0, 1, 2].map((i) => ra[i] + (rb[i] - ra[i]) * amount) as Rgb)
}

/**
 * Nudges `color` toward white/black until it has at least `min` contrast
 * against `background`, so a brand color stays visible as a UI element
 * (buttons, focus rings) on that surface.
 */
export function ensureContrast(color: string, background: string, min = 3) {
  if (contrastRatio(color, background) >= min) return color
  const target = relativeLuminance(background) < 0.5 ? LIGHT_TEXT : DARK_TEXT
  for (let step = 1; step <= 10; step++) {
    const candidate = mix(color, target, step / 10)
    if (contrastRatio(candidate, background) >= min) return candidate
  }
  return target
}

function varsFor(branding: TenantBranding, background: string) {
  const vars: Record<string, string> = {}
  const primary = normalizeHex(branding.primaryColor)
  const secondary = normalizeHex(branding.secondaryColor)
  const accent = normalizeHex(branding.accentColor)

  if (primary) {
    const p = ensureContrast(primary, background)
    vars["--primary"] = p
    vars["--primary-foreground"] = readableTextOn(p)
    vars["--ring"] = p
    vars["--sidebar-primary"] = p
    vars["--sidebar-primary-foreground"] = readableTextOn(p)
    vars["--sidebar-ring"] = p
    vars["--chart-1"] = p
  }
  if (secondary) {
    // Secondary is a quiet surface color: tint the background with it.
    const s = mix(background, secondary, 0.16)
    vars["--secondary"] = s
    vars["--secondary-foreground"] = readableTextOn(s)
    vars["--chart-2"] = ensureContrast(secondary, background)
  }
  if (accent) {
    const a = mix(background, accent, 0.14)
    vars["--accent"] = a
    vars["--accent-foreground"] = readableTextOn(a)
    vars["--sidebar-accent"] = a
    vars["--sidebar-accent-foreground"] = readableTextOn(a)
    vars["--chart-3"] = ensureContrast(accent, background)
  }
  return vars
}

function block(selector: string, vars: Record<string, string>) {
  const body = Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join("")
  return body ? `${selector}{${body}}` : ""
}

/**
 * CSS overriding the theme variables with the tenant's brand colors.
 * Only validated hex values are ever interpolated, so the result is safe to
 * put in a <style> tag.
 */
export function brandCss(branding: TenantBranding | null | undefined) {
  if (!branding) return ""
  return (
    block(":root", varsFor(branding, LIGHT_BG)) +
    block(".dark", varsFor(branding, DARK_BG))
  )
}
