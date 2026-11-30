import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { Button } from "@/components/ui/button"
import { AuthCard, AuthCardSkeleton } from "@/features/auth/auth-card"
import { InviteSignupForm, JoinWorkspaceButton } from "@/features/auth/invite-accept"
import { SignOutButton } from "@/features/auth/sign-out-button"
import { findPendingInvite } from "@/features/team/invites"
import { getCurrentTenant, getMembershipRole, getSessionUser } from "@/lib/context"
import { ROLE_LABELS } from "@/lib/permissions"

export const metadata: Metadata = {
  title: "Invitation",
  // Invite links are secrets; keep them out of referrers and search engines.
  referrer: "no-referrer",
  robots: { index: false },
}

type Params = Promise<{ site: string; token: string }>

export default function InvitePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <Invite params={params} />
    </Suspense>
  )
}

async function Invite({ params }: { params: Params }) {
  const [{ token: rawToken }, tenant, user] = await Promise.all([
    params,
    getCurrentTenant(),
    getSessionUser(),
  ])
  const token = decodeURIComponent(rawToken)
  const invite = await findPendingInvite(token, tenant.id)
  const brand = { brandName: tenant.name, logoUrl: tenant.branding.logoUrl }

  if (!invite) {
    // Already a member (for example the link was opened twice): just go in.
    if (user && (await getMembershipRole(tenant.id, user.id))) redirect("/dashboard")
    return (
      <AuthCard
        {...brand}
        title="This invitation is no longer valid"
        description="It may have expired, been revoked, or already been used. Ask a workspace admin to send a new one."
      >
        <Button className="h-11 w-full" nativeButton={false} render={<Link href="/login" />}>
          Go to sign in
        </Button>
      </AuthCard>
    )
  }

  const description = (
    <>
      You&apos;ve been invited to join as{" "}
      <span className="font-medium text-foreground">{ROLE_LABELS[invite.role]}</span>.
    </>
  )
  const title = `Join ${tenant.name}`

  if (!user) {
    return (
      <AuthCard
        {...brand}
        title={title}
        description={description}
        footer={
          <>
            Already have an account?{" "}
            <Link
              href={`/login?email=${encodeURIComponent(invite.email)}&next=${encodeURIComponent(`/invite/${token}`)}`}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Sign in
            </Link>
          </>
        }
      >
        <InviteSignupForm token={token} email={invite.email} />
      </AuthCard>
    )
  }

  if (user.email.toLowerCase() !== invite.email.toLowerCase()) {
    return (
      <AuthCard
        {...brand}
        title={title}
        description={
          <>
            This invitation was sent to{" "}
            <span className="font-medium text-foreground">{invite.email}</span>, but you&apos;re signed
            in as <span className="font-medium text-foreground">{user.email}</span>.
          </>
        }
      >
        <SignOutButton
          label={`Sign in as ${invite.email}`}
          redirectTo={`/login?email=${encodeURIComponent(invite.email)}&next=${encodeURIComponent(`/invite/${token}`)}`}
        />
      </AuthCard>
    )
  }

  return (
    <AuthCard {...brand} title={title} description={description}>
      <JoinWorkspaceButton token={token} />
    </AuthCard>
  )
}
