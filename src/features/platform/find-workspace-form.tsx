"use client"

import { Loader2 } from "lucide-react"
import { useState, useTransition, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { findWorkspaceAction } from "./find-workspace"

export function FindWorkspaceForm() {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const workspace = new FormData(event.currentTarget).get("workspace")
    setError(null)
    startTransition(async () => {
      try {
        const result = await findWorkspaceAction({ workspace })
        if (result && !result.ok) setError(result.error)
      } catch {
        setError("Couldn't reach the server. Check your connection and try again.")
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="workspace">Workspace name</Label>
        <Input
          id="workspace"
          name="workspace"
          required
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="acme"
          className="h-11"
          aria-invalid={Boolean(error)}
          aria-describedby="workspace-hint"
        />
        <p id="workspace-hint" className="text-xs text-muted-foreground">
          The name in your workspace&apos;s address. You can also paste the link you were given.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Continue to sign in
      </Button>
    </form>
  )
}
