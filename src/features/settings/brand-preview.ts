import type { TenantBranding } from "@/db/schema"
import { brandCss, contrastRatio, ensureContrast, normalizeHex, readableTextOn } from "@/lib/branding"

// What the branding settings preview shows. The theme values come from
// `brandCss` itself (parsed back out of the CSS it generates), so the preview
// cannot drift from what the app really applies.

export type PreviewPalette = {
  background: string
  foreground: string
  primary: string
  primaryForeground: string
  secondary: string
  secondaryForeground: string
  accent: string
  accentForeground: string
  /** Contrast of the primary color against the page background (links, focus rings). */
  primaryOnBackground: number
  /** Contrast of button text on the primary color. */
  textOnPrimary: number
}

export type ContrastAdjustment = {
  color: "primary"
  mode: "light" | "dark"
  from: string
  to: string
}

const BASE = {
  light: {
    background: "#ffffff",
    foreground: "#0a0a0a",
    primary: "#171717",
    secondary: "#f5f5f5",
    accent: "#f5f5f5",
  },
  dark: {
    background: "#0a0a0a",
    foreground: "#fafafa",
    primary: "#e5e5e5",
    secondary: "#262626",
    accent: "#262626",
  },
}

function parseBlock(css: string, selector: string) {
  const start = css.indexOf(`${selector}{`)
  if (start === -1) return {}
  const body = css.slice(start + selector.length + 1, css.indexOf("}", start))
  const vars: Record<string, string> = {}
  for (const declaration of body.split(";")) {
    const [name, value] = declaration.split(":")
    if (name && value) vars[name.trim()] = value.trim()
  }
  return vars
}

function palette(vars: Record<string, string>, mode: "light" | "dark"): PreviewPalette {
  const base = BASE[mode]
  const primary = vars["--primary"] ?? base.primary
  const secondary = vars["--secondary"] ?? base.secondary
  const accent = vars["--accent"] ?? base.accent
  const primaryForeground = vars["--primary-foreground"] ?? readableTextOn(primary)
  return {
    background: base.background,
    foreground: base.foreground,
    primary,
    primaryForeground,
    secondary,
    secondaryForeground: vars["--secondary-foreground"] ?? readableTextOn(secondary),
    accent,
    accentForeground: vars["--accent-foreground"] ?? readableTextOn(accent),
    primaryOnBackground: contrastRatio(primary, base.background),
    textOnPrimary: contrastRatio(primary, primaryForeground),
  }
}

export function brandPreview(branding: TenantBranding) {
  const css = brandCss(branding)
  const light = palette(parseBlock(css, ":root"), "light")
  const dark = palette(parseBlock(css, ".dark"), "dark")

  const adjustments: ContrastAdjustment[] = []
  const primary = normalizeHex(branding.primaryColor)
  if (primary) {
    for (const mode of ["light", "dark"] as const) {
      const to = ensureContrast(primary, BASE[mode].background)
      if (to !== primary) adjustments.push({ color: "primary", mode, from: primary, to })
    }
  }
  return { light, dark, adjustments }
}
