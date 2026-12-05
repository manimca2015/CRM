import { Building2, Search } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"
import { EmptyState } from "@/components/empty-state"
import { PlatformLogo } from "@/components/shell/platform-logo"
import { ThemeToggle } from "@/components/shell/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ADMIN_PAGE_SIZE, listTenantsForAdmin, type AdminTenant } from "@/features/admin/queries"
import { TenantPlanDialog } from "@/features/admin/tenant-plan-dialog"
import { SignOutButton } from "@/features/auth/sign-out-button"
import { statusLabel } from "@/features/billing/status"
import { getSessionUser, isSuperAdmin } from "@/lib/context"
import { formatDate } from "@/lib/format"
import { getPlan } from "@/lib/plans"
import { tenantUrl } from "@/lib/tenant-routing"

export const metadata: Metadata = { title: "Platform admin", robots: { index: false } }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default function AdminPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <Admin searchParams={searchParams} />
    </Suspense>
  )
}

function AdminSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6 md:px-6" aria-busy="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-11 w-full max-w-sm" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

function PlanCell({ tenant }: { tenant: AdminTenant }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{getPlan(tenant.subscription).name}</span>
      <Badge variant={tenant.subscription.status === "active" ? "default" : "outline"}>
        {statusLabel(tenant.subscription.status)}
      </Badge>
    </span>
  )
}

function PlanAction({ tenant }: { tenant: AdminTenant }) {
  return (
    <TenantPlanDialog
      tenantId={tenant.id}
      tenantName={tenant.name}
      plan={getPlan(tenant.subscription).id}
      status={tenant.subscription.status}
      hasSubscription={Boolean(tenant.subscription.currentPeriodEnd)}
    />
  )
}

async function Admin({ searchParams }: { searchParams: SearchParams }) {
  const [user, query] = await Promise.all([getSessionUser(), searchParams])
  if (!user) redirect("/signin")
  // Not-found rather than "forbidden": the page does not exist for anyone else.
  if (!isSuperAdmin(user)) notFound()

  const search = typeof query.q === "string" ? query.q : ""
  const { tenants, hasMore } = await listTenantsForAdmin(search)

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4 md:px-6">
          <span className="flex items-center gap-3">
            <PlatformLogo className="h-7" />
            <span className="rounded-md border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
              Admin
            </span>
          </span>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
            <ThemeToggle />
            <div className="w-28">
              <SignOutButton label="Sign out" redirectTo="/signin" />
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">Workspaces</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every tenant on the platform, newest first.
        </p>

        <form action="/admin" className="mt-5 flex max-w-md gap-2" role="search">
          <label htmlFor="admin-search" className="sr-only">
            Search workspaces
          </label>
          <Input
            id="admin-search"
            name="q"
            type="search"
            defaultValue={search}
            placeholder="Search by name, slug or domain"
            maxLength={100}
            className="h-11 md:h-9"
          />
          <Button type="submit" variant="outline" className="h-11 md:h-9">
            <Search />
            Search
          </Button>
        </form>
        {search && (
          <p className="mt-2 text-sm text-muted-foreground">
            Results for &ldquo;{search}&rdquo;.{" "}
            <Link href="/admin" className="font-medium text-foreground underline-offset-4 hover:underline">
              Clear
            </Link>
          </p>
        )}

        {tenants.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={search ? "No workspaces match" : "No workspaces yet"}
            description={
              search
                ? "Try a different name, slug or domain."
                : "Workspaces appear here once someone signs up."
            }
            className="mt-6"
          />
        ) : (
          <>
            {/* Cards on small screens. */}
            <ul className="mt-6 space-y-3 md:hidden">
              {tenants.map((tenant) => (
                <li key={tenant.id} className="space-y-3 rounded-xl border bg-card p-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{tenant.name}</p>
                    <a
                      href={tenantUrl(tenant)}
                      className="block truncate text-sm text-muted-foreground underline-offset-4 hover:underline"
                    >
                      {tenant.slug}
                    </a>
                    {tenant.customDomain && (
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {tenant.customDomain}
                      </p>
                    )}
                  </div>
                  <PlanCell tenant={tenant} />
                  <p className="text-sm text-muted-foreground">
                    {tenant.memberCount} member{tenant.memberCount === 1 ? "" : "s"} · Created{" "}
                    {formatDate(tenant.createdAt)}
                  </p>
                  <PlanAction tenant={tenant} />
                </li>
              ))}
            </ul>

            {/* Table from md up. */}
            <div className="mt-6 hidden overflow-x-auto rounded-xl border md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 font-medium">Name</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Slug</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Custom domain</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Plan</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Members</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Created</th>
                    <th scope="col" className="px-3 py-2.5">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tenants.map((tenant) => (
                    <tr key={tenant.id}>
                      <td className="max-w-56 truncate px-3 py-2.5 font-medium">{tenant.name}</td>
                      <td className="px-3 py-2.5">
                        <a
                          href={tenantUrl(tenant)}
                          className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                        >
                          {tenant.slug}
                        </a>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                        {tenant.customDomain ?? "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <PlanCell tenant={tenant} />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{tenant.memberCount}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                        {formatDate(tenant.createdAt)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <PlanAction tenant={tenant} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {hasMore && (
              <p className="mt-3 text-sm text-muted-foreground">
                Showing the {ADMIN_PAGE_SIZE} newest matches. Search to narrow the list.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}
