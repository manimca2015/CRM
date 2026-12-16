import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { AuthCard, AuthCardSkeleton } from "@/features/auth/auth-card"
import { CreateWorkspaceForm } from "@/features/platform/create-workspace-form"
import { getSessionUser } from "@/lib/context"
import { getRootDomain, getTenantRouting } from "@/lib/tenant-routing"

export const metadata: Metadata = { title: "Create a workspace" }

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM"

export default function SignupPage() {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <Signup />
    </Suspense>
  )
}

async function Signup() {
  const user = await getSessionUser()
  return (
    <AuthCard
      platform
      brandName={appName}
      title="Create your workspace"
      description="Your own branded CRM, ready in a minute."
      footer={
        <Link href="/" className="underline-offset-4 hover:underline">
          Back to home
        </Link>
      }
    >
      <CreateWorkspaceForm rootDomain={getRootDomain()} routing={getTenantRouting()} signedInAs={user?.email ?? null} />
    </AuthCard>
  )
}
