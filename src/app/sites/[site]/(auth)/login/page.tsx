import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { AuthCard, AuthCardSkeleton } from "@/features/auth/auth-card"
import { LoginForm } from "@/features/auth/login-form"
import { safeNext } from "@/features/auth/safe-next"
import { authProviders } from "@/lib/auth"
import { getCurrentTenant, getMembershipRole, getSessionUser } from "@/lib/context"

export const metadata: Metadata = { title: "Sign in" }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <Login searchParams={searchParams} />
    </Suspense>
  )
}

async function Login({ searchParams }: { searchParams: SearchParams }) {
  const [tenant, user, query] = await Promise.all([
    getCurrentTenant(),
    getSessionUser(),
    searchParams,
  ])
  const next = safeNext(query.next)

  if (user) {
    const role = await getMembershipRole(tenant.id, user.id)
    // Invite links must stay reachable for signed-in non-members.
    redirect(role || next.startsWith("/invite/") ? next : "/no-access")
  }

  const email = typeof query.email === "string" ? query.email.slice(0, 254) : ""

  return (
    <AuthCard
      brandName={tenant.name}
      logoUrl={tenant.branding.logoUrl}
      title={`Sign in to ${tenant.name}`}
      description="Use the account your team invited you with."
    >
      <LoginForm next={next} defaultEmail={email} googleEnabled={authProviders.google} />
    </AuthCard>
  )
}
