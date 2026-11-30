import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { AuthCard, AuthCardSkeleton } from "@/features/auth/auth-card"
import { SignOutButton } from "@/features/auth/sign-out-button"
import { getCurrentTenant, getMembershipRole, getSessionUser } from "@/lib/context"

export const metadata: Metadata = { title: "No access" }

export default function NoAccessPage() {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <NoAccess />
    </Suspense>
  )
}

async function NoAccess() {
  const [tenant, user] = await Promise.all([getCurrentTenant(), getSessionUser()])
  if (!user) redirect("/login")
  if (await getMembershipRole(tenant.id, user.id)) redirect("/dashboard")

  return (
    <AuthCard
      brandName={tenant.name}
      logoUrl={tenant.branding.logoUrl}
      title="You're not a member of this workspace"
      description={
        <>
          You&apos;re signed in as <span className="font-medium text-foreground">{user.email}</span>,
          which hasn&apos;t been added to {tenant.name}. Ask a workspace admin for an invitation, or
          sign in with a different account.
        </>
      }
    >
      <SignOutButton />
    </AuthCard>
  )
}
