"use client"

import { Loader2 } from "lucide-react"
import { useState, useTransition, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { createWorkspaceAction } from "./actions"

function toSlug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
}

export function CreateWorkspaceForm({
  rootDomain,
  routing,
  signedInAs,
}: {
  rootDomain: string
  /** How workspaces are addressed, so the preview shows the address they will really get. */
  routing: "subdomain" | "query"
  /** Email of the current session, if any; hides the account fields. */
  signedInAs: string | null
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [workspaceName, setWorkspaceName] = useState("")
  const [slug, setSlug] = useState("")
  const [slugEdited, setSlugEdited] = useState(false)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(null)
    setFieldErrors({})
    startTransition(async () => {
      const result = await createWorkspaceAction({
        workspaceName,
        slug,
        name: form.get("name") ?? undefined,
        email: form.get("email") ?? undefined,
        password: form.get("password") ?? undefined,
      })
      if (result && !result.ok) {
        setFieldErrors(result.fieldErrors ?? {})
        setError(result.fieldErrors ? null : result.error)
      }
    })
  }

  const fieldError = (name: string) =>
    fieldErrors[name] ? (
      <p className="text-xs text-destructive">{fieldErrors[name][0]}</p>
    ) : null

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="workspaceName">Workspace name</Label>
        <Input
          id="workspaceName"
          required
          maxLength={80}
          placeholder="Acme Agency"
          value={workspaceName}
          onChange={(e) => {
            setWorkspaceName(e.target.value)
            if (!slugEdited) setSlug(toSlug(e.target.value))
          }}
          className="h-11"
          aria-invalid={Boolean(fieldErrors.workspaceName)}
        />
        {fieldError("workspaceName")}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="slug">Workspace URL</Label>
        <div
          className={cn(
            "flex h-11 items-center rounded-lg border bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
            routing === "query" ? "pl-3" : "pr-3"
          )}
        >
          {routing === "query" && (
            <span className="shrink-0 text-sm text-muted-foreground">{rootDomain}/?tenant=</span>
          )}
          <input
            id="slug"
            required
            value={slug}
            onChange={(e) => {
              setSlugEdited(true)
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))
            }}
            maxLength={40}
            autoCapitalize="none"
            spellCheck={false}
            className={cn(
              "h-full min-w-0 flex-1 bg-transparent text-sm outline-none",
              routing === "query" ? "pr-2.5 pl-0.5" : "px-2.5"
            )}
            aria-invalid={Boolean(fieldErrors.slug)}
          />
          {routing === "subdomain" && (
            <span className="shrink-0 text-sm text-muted-foreground">.{rootDomain}</span>
          )}
        </div>
        {fieldError("slug")}
      </div>

      {signedInAs ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          You&apos;ll be the owner, signed in as <span className="font-medium">{signedInAs}</span>.
        </p>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="name">Your name</Label>
            <Input id="name" name="name" required autoComplete="name" maxLength={100} className="h-11" aria-invalid={Boolean(fieldErrors.name)} />
            {fieldError("name")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Work email</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" inputMode="email" className="h-11" aria-invalid={Boolean(fieldErrors.email)} />
            {fieldError("email")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" className="h-11" aria-invalid={Boolean(fieldErrors.password)} />
            <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            {fieldError("password")}
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Create workspace
      </Button>
    </form>
  )
}
