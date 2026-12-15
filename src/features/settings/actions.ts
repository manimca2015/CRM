"use server"

import { z } from "zod"
import type { TenantBranding } from "@/db/schema"
import { ActionError, runTenantAction } from "@/lib/action"
import { normalizeHex } from "@/lib/branding"
import {
  BRANDING_MIME_TYPES,
  MAX_BRANDING_BYTES,
  deleteBrandingAsset,
  keyBelongsToTenant,
  uploadBrandingAsset,
} from "@/lib/storage"
import { formatBytes } from "@/lib/format"
import { IMPORT_COUNTRY_CODES } from "./import-countries"
import { sniffImageType } from "./image-sniff"
import { mutateTenant, refreshTenant } from "./tenant-row"

// General, branding and email settings. Everything here needs settings.manage.

const generalSchema = z.object({
  name: z.string().trim().min(2, "Enter a workspace name.").max(80, "Keep the name under 80 characters."),
  repVisibility: z.enum(["own", "all"]),
  aiEnabled: z.boolean(),
  importCountry: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .refine((code) => IMPORT_COUNTRY_CODES.includes(code), "Choose a country from the list."),
})

export async function updateGeneralAction(raw: unknown) {
  return runTenantAction(
    { schema: generalSchema, raw, permission: "settings.manage" },
    async (input, ctx) => {
      const { after } = await mutateTenant(ctx, (row) => ({
        patch: {
          name: input.name,
          settings: {
            ...row.settings,
            repVisibility: input.repVisibility,
            ai: { ...row.settings.ai, enabled: input.aiEnabled },
            import: { ...row.settings.import, defaultCountry: input.importCountry },
          },
        },
      }))
      refreshTenant(after)
    }
  )
}

// --- Logo / favicon ---------------------------------------------------------

const assetKindSchema = z.enum(["logo", "favicon"])

const uploadSchema = z.object({
  kind: assetKindSchema,
  file: z.instanceof(File, { message: "Choose an image to upload." }),
})

const assetFields = (kind: "logo" | "favicon") =>
  kind === "logo"
    ? ({ key: "logoKey", url: "logoUrl" } as const)
    : ({ key: "faviconKey", url: "faviconUrl" } as const)

async function deleteOwnAsset(tenantId: string, key: string | undefined) {
  if (key && keyBelongsToTenant(key, tenantId)) await deleteBrandingAsset(key)
}

export async function uploadBrandAssetAction(formData: FormData) {
  const raw = { kind: formData.get("kind"), file: formData.get("file") }
  return runTenantAction(
    { schema: uploadSchema, raw, permission: "settings.manage" },
    async ({ kind, file }, ctx) => {
      // Judge the upload by its bytes; the name, type and size the browser
      // sent are only claims.
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (bytes.byteLength === 0) throw new ActionError("That file is empty.")
      if (bytes.byteLength > MAX_BRANDING_BYTES) {
        throw new ActionError(`Images can be up to ${formatBytes(MAX_BRANDING_BYTES)}.`)
      }
      const type = sniffImageType(bytes)
      if (!type || !BRANDING_MIME_TYPES.includes(type)) {
        throw new ActionError("Upload a PNG, JPEG, WebP, SVG or ICO image.")
      }

      const asset = await uploadBrandingAsset(ctx.tenant.id, kind, {
        name: file.name,
        type,
        bytes,
      })

      const fields = assetFields(kind)
      let previousKey: string | undefined
      try {
        const { before, after } = await mutateTenant(ctx, (row) => ({
          patch: {
            branding: { ...row.branding, [fields.key]: asset.key, [fields.url]: asset.url },
          },
        }))
        previousKey = before.branding[fields.key]
        refreshTenant(after)
      } catch (error) {
        // Nothing points at the new object; do not leave it behind.
        await deleteBrandingAsset(asset.key)
        throw error
      }

      await deleteOwnAsset(ctx.tenant.id, previousKey)
      return { url: asset.url }
    }
  )
}

export async function removeBrandAssetAction(raw: unknown) {
  return runTenantAction(
    { schema: z.object({ kind: assetKindSchema }), raw, permission: "settings.manage" },
    async ({ kind }, ctx) => {
      const fields = assetFields(kind)
      const { before, after } = await mutateTenant(ctx, (row) => {
        const branding: TenantBranding = { ...row.branding }
        delete branding[fields.key]
        delete branding[fields.url]
        return { patch: { branding } }
      })
      refreshTenant(after)
      await deleteOwnAsset(ctx.tenant.id, before.branding[fields.key])
    }
  )
}

// --- Colors -----------------------------------------------------------------

/** "" clears the color (back to the default theme); otherwise a hex value. */
const colorSchema = z
  .string()
  .trim()
  .max(9)
  .refine((value) => value === "" || normalizeHex(value) !== null, "Enter a hex color like #2563eb.")
  .transform((value) => normalizeHex(value))

const colorsSchema = z.object({
  primaryColor: colorSchema,
  secondaryColor: colorSchema,
  accentColor: colorSchema,
})

const COLOR_KEYS = ["primaryColor", "secondaryColor", "accentColor"] as const

export async function saveBrandColorsAction(raw: unknown) {
  return runTenantAction(
    { schema: colorsSchema, raw, permission: "settings.manage" },
    async (input, ctx) => {
      const { after } = await mutateTenant(ctx, (row) => {
        const branding: TenantBranding = { ...row.branding }
        for (const key of COLOR_KEYS) {
          const value = input[key]
          if (value) branding[key] = value
          else delete branding[key]
        }
        return { patch: { branding } }
      })
      refreshTenant(after)
    }
  )
}

/** Back to the default theme. Logo and favicon are kept. */
export async function resetBrandColorsAction() {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "settings.manage" },
    async (_input, ctx) => {
      const { after } = await mutateTenant(ctx, (row) => {
        const branding: TenantBranding = { ...row.branding }
        for (const key of COLOR_KEYS) delete branding[key]
        return { patch: { branding } }
      })
      refreshTenant(after)
    }
  )
}

// --- Email ------------------------------------------------------------------

const emailSchema = z.object({
  // Used as the display name of the From header.
  senderName: z
    .string()
    .trim()
    .max(60, "Keep the sender name under 60 characters.")
    .refine((value) => !/[<>"\r\n]/.test(value), "The sender name cannot contain < > or quotes."),
  replyTo: z.union([z.literal(""), z.email("Enter a valid email address.").max(254)]),
  footerText: z.string().trim().max(300, "Keep the footer under 300 characters."),
})

export async function saveEmailSettingsAction(raw: unknown) {
  const cleaned =
    raw && typeof raw === "object" && "replyTo" in raw && typeof raw.replyTo === "string"
      ? { ...raw, replyTo: raw.replyTo.trim().toLowerCase() }
      : raw
  return runTenantAction(
    { schema: emailSchema, raw: cleaned, permission: "settings.manage" },
    async (input, ctx) => {
      const { after } = await mutateTenant(ctx, (row) => {
        const email: NonNullable<typeof row.settings.email> = {}
        if (input.senderName) email.senderName = input.senderName
        if (input.replyTo) email.replyTo = input.replyTo
        if (input.footerText) email.footerText = input.footerText
        return { patch: { settings: { ...row.settings, email } } }
      })
      refreshTenant(after)
    }
  )
}
