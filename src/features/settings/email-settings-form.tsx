"use client"

import { Loader2 } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { saveEmailSettingsAction } from "./actions"
import { FieldError, FormError, Notice, SettingsSection } from "./ui"
import { useAction } from "./use-action"

type EmailSettings = { senderName: string; replyTo: string; footerText: string }

export function EmailSettingsForm({
  initial,
  workspaceName,
  previewHtml,
  emailConfigured,
}: {
  initial: EmailSettings
  workspaceName: string
  /** The invitation email rendered with the saved settings. */
  previewHtml: string
  emailConfigured: boolean
}) {
  const [values, setValues] = useState<EmailSettings>(initial)
  const { run, pending, error, fieldErrors } = useAction()

  const set = (key: keyof EmailSettings) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }))

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    run(() => saveEmailSettingsAction(values), { success: "Email settings saved.", inline: true })
  }

  return (
    <SettingsSection
      title="Email"
      description="How invitations, sign-in links and other system emails look to the people who receive them."
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email-sender">Sender name</Label>
            <Input
              id="email-sender"
              value={values.senderName}
              onChange={(e) => set("senderName")(e.target.value)}
              placeholder={workspaceName}
              maxLength={60}
              className="h-11 md:h-9"
              aria-invalid={Boolean(fieldErrors.senderName)}
            />
            <p className="text-xs text-muted-foreground">
              Who the email appears to come from. Defaults to the workspace name.
            </p>
            <FieldError errors={fieldErrors.senderName} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email-reply-to">Reply-to address</Label>
            <Input
              id="email-reply-to"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={values.replyTo}
              onChange={(e) => set("replyTo")(e.target.value)}
              placeholder="support@yourcompany.com"
              maxLength={254}
              className="h-11 md:h-9"
              aria-invalid={Boolean(fieldErrors.replyTo)}
            />
            <p className="text-xs text-muted-foreground">Where replies go. Optional.</p>
            <FieldError errors={fieldErrors.replyTo} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email-footer">Footer text</Label>
            <Textarea
              id="email-footer"
              value={values.footerText}
              onChange={(e) => set("footerText")(e.target.value)}
              placeholder={`Sent by ${values.senderName || workspaceName}.`}
              maxLength={300}
              rows={3}
              aria-invalid={Boolean(fieldErrors.footerText)}
            />
            <p className="text-xs text-muted-foreground">
              For example your company name and address. Optional.
            </p>
            <FieldError errors={fieldErrors.footerText} />
          </div>

          <FormError message={error} />

          <Button type="submit" className="h-11 w-full sm:w-auto md:h-9" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Save email settings
          </Button>
        </form>

        <div className="min-w-0 space-y-3">
          <p className="text-sm font-medium">Preview</p>
          {/* Fully sandboxed: the email HTML cannot run scripts or reach the page. */}
          <iframe
            title="Email preview"
            sandbox=""
            srcDoc={previewHtml}
            className="h-112 w-full rounded-lg border bg-white"
          />
          <p className="text-xs text-muted-foreground">
            An example invitation with your saved logo, primary color and email settings. Save to
            update it.
          </p>
          {!emailConfigured && (
            <Notice title="Email is not configured">
              This platform has no email provider set up, so no emails are sent yet. Invitation
              links are shown on the Team page for you to share by hand.
            </Notice>
          )}
        </div>
      </div>
    </SettingsSection>
  )
}
