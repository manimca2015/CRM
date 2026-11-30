import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { AuthCard, AuthCardSkeleton } from "@/features/auth/auth-card"
import { ResetPasswordForm } from "@/features/auth/reset-password-form"
import { getCurrentTenant } from "@/lib/context"

export const metadata: Metadata = { title: "Reset password" }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <ResetPassword searchParams={searchParams} />
    </Suspense>
  )
}

async function ResetPassword({ searchParams }: { searchParams: SearchParams }) {
  const [tenant, query] = await Promise.all([getCurrentTenant(), searchParams])
  const token = typeof query.token === "string" ? query.token : null

  return (
    <AuthCard
      brandName={tenant.name}
      logoUrl={tenant.branding.logoUrl}
      title="Choose a new password"
      footer={
        <Link href="/login" className="underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      }
    >
      {token ? (
        <ResetPasswordForm token={token} />
      ) : (
        <p className="text-sm text-muted-foreground">
          This reset link has expired or was already used. Request a new one from the sign-in page.
        </p>
      )}
    </AuthCard>
  )
}
