"use client"

import { Loader2 } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { updateGeneralAction } from "./actions"
import { FieldError, FormError, SettingsSection } from "./ui"
import { useAction } from "./use-action"

type Visibility = "own" | "all"

const VISIBILITY_OPTIONS: Array<{ value: Visibility; title: string; body: string }> = [
  {
    value: "own",
    title: "Only their own records",
    body: "A sales rep sees the contacts and deals they own, and nothing else. Managers, admins and owners still see everything.",
  },
  {
    value: "all",
    title: "Everything in the workspace",
    body: "Sales reps can see and work on every contact and deal, including ones owned by other people.",
  },
]

export function GeneralForm({ name, repVisibility }: { name: string; repVisibility: Visibility }) {
  const [workspaceName, setWorkspaceName] = useState(name)
  const [visibility, setVisibility] = useState<Visibility>(repVisibility)
  const { run, pending, error, fieldErrors } = useAction()

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    run(() => updateGeneralAction({ name: workspaceName, repVisibility: visibility }), {
      success: "Settings saved.",
      inline: true,
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <SettingsSection
        title="Workspace"
        description="The name shown in the sidebar, on the sign-in page and in emails."
      >
        <div className="max-w-md space-y-1.5">
          <Label htmlFor="workspace-name">Workspace name</Label>
          <Input
            id="workspace-name"
            required
            maxLength={80}
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            className="h-11 md:h-9"
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "workspace-name-error" : undefined}
          />
          <FieldError id="workspace-name-error" errors={fieldErrors.name} />
        </div>
      </SettingsSection>

      <SettingsSection
        title="What sales reps can see"
        description="Applies to members with the Sales rep role. It takes effect the next time they load a page."
      >
        <fieldset className="grid gap-3 md:grid-cols-2">
          <legend className="sr-only">Sales rep visibility</legend>
          {VISIBILITY_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={cn(
                "flex cursor-pointer gap-3 rounded-lg border p-4 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                visibility === option.value ? "border-primary bg-primary/5" : "hover:bg-muted/50"
              )}
            >
              <input
                type="radio"
                name="repVisibility"
                value={option.value}
                checked={visibility === option.value}
                onChange={() => setVisibility(option.value)}
                className="mt-0.5 size-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block text-sm font-medium">{option.title}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{option.body}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </SettingsSection>

      <FormError message={error} />

      <Button type="submit" className="h-11 w-full sm:w-auto md:h-9" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Save changes
      </Button>
    </form>
  )
}
