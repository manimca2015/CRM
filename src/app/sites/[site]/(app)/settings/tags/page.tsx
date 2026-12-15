import type { Metadata } from "next"
import { Suspense } from "react"
import { TagsSettings } from "@/features/settings/tags-settings"
import { SettingsSkeleton } from "@/features/settings/ui"
import { listTags } from "@/features/tags/queries"
import { requirePermission } from "@/lib/context"

export const metadata: Metadata = { title: "Tags" }

export default function TagsSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <TagList />
    </Suspense>
  )
}

async function TagList() {
  const ctx = await requirePermission("settings.manage")
  return <TagsSettings tags={await listTags(ctx)} />
}
