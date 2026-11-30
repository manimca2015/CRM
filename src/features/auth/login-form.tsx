"use client"

import { Loader2, Mail } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { authClient } from "@/lib/auth-client"

type Mode = "password" | "magic-link" | "forgot"

export function LoginForm({
  next,
  defaultEmail = "",
  googleEnabled,
}: {
  /** Already validated same-site path to land on after sign-in. */
  next: string
  defaultEmail?: string
  googleEnabled: boolean
}) {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>("password")
  const [email, setEmail] = useState(defaultEmail)
  const [password, setPassword] = useState("")
  const [pending, setPending] = useState<null | "form" | "google">(null)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)

  function switchMode(nextMode: Mode) {
    setMode(nextMode)
    setError(null)
    setSent(null)
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSent(null)
    setPending("form")
    try {
      if (mode === "password") {
        const { error } = await authClient.signIn.email({ email, password })
        if (error) {
          setError(
            error.status === 429
              ? "Too many attempts. Wait a minute and try again."
              : "That email and password don't match. Check them and try again."
          )
          return
        }
        router.push(next)
        router.refresh()
        return
      }

      if (mode === "magic-link") {
        const { error } = await authClient.signIn.magicLink({ email, callbackURL: next })
        if (error && error.status === 429) {
          setError("Too many attempts. Wait a minute and try again.")
          return
        }
        // Same message whether or not the account exists.
        setSent(`If ${email} has an account here, a sign-in link is on its way.`)
        return
      }

      const { error } = await authClient.requestPasswordReset({
        email,
        redirectTo: "/reset-password",
      })
      if (error && error.status === 429) {
        setError("Too many attempts. Wait a minute and try again.")
        return
      }
      setSent(`If ${email} has an account here, a reset link is on its way.`)
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setPending(null)
    }
  }

  async function signInWithGoogle() {
    setError(null)
    setPending("google")
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: next })
    if (error) {
      setError("Google sign-in couldn't start. Try again.")
      setPending(null)
    }
  }

  const submitLabel =
    mode === "password" ? "Sign in" : mode === "magic-link" ? "Email me a sign-in link" : "Send reset link"

  return (
    <div className="space-y-4">
      {googleEnabled && mode !== "forgot" && (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={signInWithGoogle}
            disabled={pending !== null}
          >
            {pending === "google" ? <Loader2 className="animate-spin" /> : <GoogleMark />}
            Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <form onSubmit={onSubmit} className="space-y-4" noValidate={false}>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11"
          />
        </div>

        {mode === "password" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <button
                type="button"
                onClick={() => switchMode("forgot")}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11"
            />
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {sent && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
            {sent}
          </p>
        )}

        <Button type="submit" className="h-11 w-full" disabled={pending !== null}>
          {pending === "form" && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
      </form>

      <div className="text-center">
        {mode === "password" ? (
          <button
            type="button"
            onClick={() => switchMode("magic-link")}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <Mail className="size-4" /> Sign in with an email link instead
          </button>
        ) : (
          <button
            type="button"
            onClick={() => switchMode("password")}
            className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Back to password sign-in
          </button>
        )}
      </div>
    </div>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.07H2.18a11 11 0 0 0 0 9.87l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  )
}
