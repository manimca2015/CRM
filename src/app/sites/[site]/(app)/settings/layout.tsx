import { Suspense, type ReactNode } from "react"
import { PageHeader } from "@/components/page-header"
import { SettingsNav, SettingsNavFallback } from "@/features/settings/settings-nav"

// Static chrome only. Layouts do not re-run on client navigation, so access
// is checked by each settings page (requirePermission) and by every action.
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Settings"
        description="Branding, pipeline, team and billing for this workspace."
        className="mb-4"
      />
      <Suspense fallback={<SettingsNavFallback />}>
        <SettingsNav />
      </Suspense>
      {children}
    </div>
  )
}
