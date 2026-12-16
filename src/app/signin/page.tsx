import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { AuthCard, AuthCardSkeleton } from "@/features/auth/auth-card"
import { LoginForm } from "@/features/auth/login-form"
import { SignOutButton } from "@/features/auth/sign-out-button"
import { authProviders } from "@/lib/auth"
import { getSessionUser, isSuperAdmin } from "@/lib/context"

// Sign-in for the platform itself (root domain). Workspace members sign in on
// their workspace's own address instead.

export const metadata: Metadata = { title: "Platform sign in", robots: { index: false } }

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM"

export default function PlatformSignInPage() {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <SignIn />
    </Suspense>
  )
}

async function SignIn() {
  const user = await getSessionUser()
  if (user && isSuperAdmin(user)) redirect("/admin")

  const footer = (
    <Link href="/" className="underline-offset-4 hover:underline">
      Back to home
    </Link>
  )

  if (user) {
    return (
      <AuthCard
        platform
      brandName={appName}
        title="No platform access"
        description={
          <>
            You&apos;re signed in as <span className="font-medium text-foreground">{user.email}</span>,
            which is not a platform administrator. To use your CRM, open your workspace&apos;s own
            address.
          </>
        }
        footer={footer}
      >
        <SignOutButton redirectTo="/signin" />
      </AuthCard>
    )
  }

  return (
    <AuthCard
      platform
      brandName={appName}
      title="Platform sign in"
      description="For platform administrators. Workspace members sign in at their workspace's address."
      footer={footer}
    >
      <LoginForm next="/admin" googleEnabled={authProviders.google} />
    </AuthCard>
  )
}
