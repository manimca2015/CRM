"use client"

import { Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"

export function SignOutButton({
  label = "Sign in with a different account",
  redirectTo = "/login",
}: {
  label?: string
  redirectTo?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <Button
      variant="outline"
      className="h-11 w-full"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await authClient.signOut()
          router.push(redirectTo)
          router.refresh()
        })
      }
    >
      {pending && <Loader2 className="animate-spin" />}
      {label}
    </Button>
  )
}
