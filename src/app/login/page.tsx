import type { Metadata } from "next"
import Link from "next/link"
import { AuthCard } from "@/features/auth/auth-card"
import { FindWorkspaceForm } from "@/features/platform/find-workspace-form"

// "Sign in" on the platform (root) site. Members sign in on their workspace's
// own address, so this page only asks which workspace and sends them there.
// On a workspace address, /login is that workspace's own login page instead
// (the proxy rewrites it), and this file is never reached.

export const metadata: Metadata = { title: "Sign in" }

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM"

export default function PlatformLoginPage() {
  return (
    <AuthCard
      platform
      brandName={appName}
      title="Sign in to your workspace"
      description="Enter your workspace name and we'll take you to its sign-in page."
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="font-medium text-foreground underline-offset-4 hover:underline">
            Create a workspace
          </Link>
        </>
      }
    >
      <FindWorkspaceForm />
    </AuthCard>
  )
}
