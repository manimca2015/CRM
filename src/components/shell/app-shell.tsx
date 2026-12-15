import { Suspense, type ReactNode } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { WorkspaceProvider, type Workspace } from "@/components/workspace-provider"
import { CommandPalette } from "@/features/search/command-palette"
import { importCountry, isAiAvailable } from "@/lib/ai"
import { requireTenantContext } from "@/lib/context"
import { BrandLogo } from "./brand-logo"
import { MobileNav } from "./mobile-nav"
import { SidebarNav, SidebarNavFallback } from "./sidebar-nav"
import { ThemeToggle } from "./theme-toggle"
import { UserMenu } from "./user-menu"

/**
 * Signed-in chrome: sidebar (drawer on mobile), top bar, and the workspace
 * context for Client Components. Layouts do not re-run on client navigation,
 * so this is not the access check; every page and action calls
 * requireTenantContext() itself.
 */
export async function AppShell({ children }: { children: ReactNode }) {
  const ctx = await requireTenantContext()
  const { tenant } = ctx

  const workspace: Workspace = {
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      logoUrl: tenant.branding.logoUrl ?? null,
      aiAvailable: isAiAvailable(tenant.settings),
      importCountry: importCountry(tenant.settings),
      customFields: {
        contact: tenant.settings.customFields?.contact ?? [],
        company: tenant.settings.customFields?.company ?? [],
      },
    },
    user: ctx.user,
    role: ctx.role,
    scope: ctx.scope,
  }

  const brand = <BrandLogo name={tenant.name} logoUrl={tenant.branding.logoUrl} />

  return (
    <WorkspaceProvider value={workspace}>
      <div className="flex min-h-dvh w-full">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
          <div className="flex h-14 items-center px-4">{brand}</div>
          <div className="flex-1 overflow-y-auto px-3 py-2">
            <Suspense fallback={<SidebarNavFallback />}>
              <SidebarNav />
            </Suspense>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur supports-backdrop-filter:bg-background/70 md:px-6">
            <Suspense fallback={<div className="size-11 md:hidden" />}>
              <MobileNav brand={brand} />
            </Suspense>
            <div className="min-w-0 flex-1">
              <CommandPalette />
            </div>
            <ThemeToggle />
            <UserMenu />
          </header>
          <main className="flex-1 px-4 py-6 md:px-6 lg:px-8">{children}</main>
        </div>
      </div>
    </WorkspaceProvider>
  )
}

export function AppShellSkeleton() {
  return (
    <div className="flex min-h-dvh w-full" aria-busy="true" aria-label="Loading workspace">
      <aside className="hidden h-dvh w-60 shrink-0 flex-col gap-2 border-r border-sidebar-border bg-sidebar p-4 md:flex">
        <Skeleton className="mb-4 h-8 w-32" />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b px-4 md:px-6">
          <Skeleton className="h-9 w-full max-w-sm" />
          <Skeleton className="ml-auto size-8 rounded-full" />
        </header>
        <main className="flex-1 space-y-4 px-4 py-6 md:px-6 lg:px-8">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </main>
      </div>
    </div>
  )
}
