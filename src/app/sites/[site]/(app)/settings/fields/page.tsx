import type { Metadata } from "next"
import { Suspense } from "react"
import { CustomFieldsEditor } from "@/features/settings/custom-fields-editor"
import { SettingsSkeleton } from "@/features/settings/ui"
import { requirePermission } from "@/lib/context"

export const metadata: Metadata = { title: "Custom fields" }

export default function CustomFieldsSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <Fields />
    </Suspense>
  )
}

async function Fields() {
  const { tenant } = await requirePermission("settings.manage")
  const fields = tenant.settings.customFields
  return <CustomFieldsEditor contact={fields?.contact ?? []} company={fields?.company ?? []} />
}
