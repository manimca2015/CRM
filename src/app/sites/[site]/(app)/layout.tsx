import { Suspense, type ReactNode } from "react"
import { AppShell, AppShellSkeleton } from "@/components/shell/app-shell"

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AppShellSkeleton />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  )
}
