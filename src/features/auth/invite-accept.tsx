"use client"

import { Loader2 } from "lucide-react"
import { useState, useTransition, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { acceptInviteAction, acceptInviteWithSignupAction } from "./actions"

function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  )
}

/** Invitee is already signed in with the invited address. */
export function JoinWorkspaceButton({ token }: { token: string }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="space-y-3">
      <ErrorNote message={error} />
      <Button
        className="h-11 w-full"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await acceptInviteAction(token)
            if (result && !result.ok) setError(result.error)
          })
        }
      >
        {pending && <Loader2 className="animate-spin" />}
        Join workspace
      </Button>
    </div>
  )
}

/** Invitee has no account yet: create it and join. */
export function InviteSignupForm({ token, email }: { token: string; email: string }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(null)
    setFieldErrors({})
    startTransition(async () => {
      const result = await acceptInviteWithSignupAction({
        token,
        name: form.get("name"),
        password: form.get("password"),
      })
      if (result && !result.ok) {
        setError(result.fieldErrors ? null : result.error)
        setFieldErrors(result.fieldErrors ?? {})
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="invite-email">Email</Label>
        <Input id="invite-email" value={email} readOnly disabled className="h-11" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="invite-name">Your name</Label>
        <Input
          id="invite-name"
          name="name"
          autoComplete="name"
          required
          maxLength={100}
          className="h-11"
          aria-invalid={Boolean(fieldErrors.name)}
        />
        {fieldErrors.name && <p className="text-xs text-destructive">{fieldErrors.name[0]}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="invite-password">Choose a password</Label>
        <Input
          id="invite-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          className="h-11"
          aria-invalid={Boolean(fieldErrors.password)}
        />
        <p className="text-xs text-muted-foreground">At least 8 characters.</p>
        {fieldErrors.password && (
          <p className="text-xs text-destructive">{fieldErrors.password[0]}</p>
        )}
      </div>
      <ErrorNote message={error} />
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Create account and join
      </Button>
    </form>
  )
}
