import type { Metadata } from "next"
import { Suspense } from "react"
import { GeneralForm } from "@/features/settings/general-form"
import { SettingsSkeleton } from "@/features/settings/ui"
import { aiConfigured, importCountry } from "@/lib/ai"
import { requirePermission } from "@/lib/context"

export const metadata: Metadata = { title: "Settings" }

export default function GeneralSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <General />
    </Suspense>
  )
}

async function General() {
  const ctx = await requirePermission("settings.manage")
  return (
    <GeneralForm
      name={ctx.tenant.name}
      repVisibility={ctx.tenant.settings.repVisibility ?? "own"}
      aiEnabled={ctx.tenant.settings.ai?.enabled !== false}
      aiConfigured={aiConfigured()}
      importCountry={importCountry(ctx.tenant.settings)}
    />
  )
}
