import type { Metadata } from "next"
import { Suspense } from "react"
import { PipelineEditor } from "@/features/settings/pipeline-editor"
import { listStagesWithCounts } from "@/features/settings/queries"
import { SettingsSkeleton } from "@/features/settings/ui"
import { requirePermission } from "@/lib/context"

export const metadata: Metadata = { title: "Pipeline" }

export default function PipelineSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <Pipeline />
    </Suspense>
  )
}

async function Pipeline() {
  const ctx = await requirePermission("settings.manage")
  return <PipelineEditor stages={await listStagesWithCounts(ctx)} />
}
