import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { AuthCard, AuthCardSkeleton } from "@/features/auth/auth-card"
import { CreateWorkspaceForm } from "@/features/platform/create-workspace-form"
import { getSessionUser } from "@/lib/context"
import { getRootDomain } from "@/lib/tenant-routing"

export const metadata: Metadata = { title: "Create a workspace" }

const appName = process.env.NEXT_PUBLIC_APP_NAME || "CRM"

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
      brandName={appName}
      title="Create your workspace"
      description="Your own branded CRM, ready in a minute."
      footer={
        <Link href="/" className="underline-offset-4 hover:underline">
          Back to home
        </Link>
      }
    >
      <CreateWorkspaceForm rootDomain={getRootDomain()} signedInAs={user?.email ?? null} />
    </AuthCard>
  )
}
