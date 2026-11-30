import type { Metadata } from "next"
import { Suspense } from "react"
import { BrandAssets } from "@/features/settings/brand-assets"
import { BrandColors } from "@/features/settings/brand-colors"
import { EmailSettingsForm } from "@/features/settings/email-settings-form"
import { SettingsSkeleton } from "@/features/settings/ui"
import { requirePermission } from "@/lib/context"
import { emailConfigured, renderEmail } from "@/lib/email"
import { BRANDING_MIME_TYPES, MAX_BRANDING_BYTES } from "@/lib/storage"
import { tenantUrl } from "@/lib/tenant-routing"

export const metadata: Metadata = { title: "Branding" }

export default function BrandingSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <Branding />
    </Suspense>
  )
}

async function Branding() {
  const { tenant } = await requirePermission("settings.manage")
  const { branding, settings } = tenant

  const preview = renderEmail(tenant, {
    heading: `Join ${tenant.name}`,
    paragraphs: [`Alex Morgan invited you to join ${tenant.name} as Sales rep.`],
    cta: {
      label: "Accept invitation",
      url: tenantUrl({ ...tenant, domainVerified: settings.domain?.verified }, "/invite/example"),
    },
    note: "This invitation expires in 7 days. If you were not expecting it, you can ignore this email.",
  })

  return (
    <div className="space-y-6">
      <BrandAssets
        logoUrl={branding.logoUrl ?? null}
        faviconUrl={branding.faviconUrl ?? null}
        maxBytes={MAX_BRANDING_BYTES}
        accept={BRANDING_MIME_TYPES}
      />
      <BrandColors
        initial={{
          primaryColor: branding.primaryColor ?? "",
          secondaryColor: branding.secondaryColor ?? "",
          accentColor: branding.accentColor ?? "",
        }}
      />
      <EmailSettingsForm
        initial={{
          senderName: settings.email?.senderName ?? "",
          replyTo: settings.email?.replyTo ?? "",
          footerText: settings.email?.footerText ?? "",
        }}
        workspaceName={tenant.name}
        previewHtml={preview.html}
        emailConfigured={emailConfigured()}
      />
    </div>
  )
}
