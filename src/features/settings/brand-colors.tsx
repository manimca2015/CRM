"use client"

import { Loader2, RotateCcw } from "lucide-react"
import { useMemo, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { normalizeHex } from "@/lib/branding"
import { resetBrandColorsAction, saveBrandColorsAction } from "./actions"
import { brandPreview, type PreviewPalette } from "./brand-preview"
import { ConfirmDialog } from "./confirm-dialog"
import { FieldError, FormError, Notice, SettingsSection } from "./ui"
import { useAction } from "./use-action"

type ColorKey = "primaryColor" | "secondaryColor" | "accentColor"
type Colors = Record<ColorKey, string>

const FIELDS: Array<{ key: ColorKey; label: string; hint: string }> = [
  { key: "primaryColor", label: "Primary", hint: "Buttons, links and focus rings." },
  { key: "secondaryColor", label: "Secondary", hint: "A soft tint for secondary buttons and badges." },
  { key: "accentColor", label: "Accent", hint: "Hover and selected states, such as the active menu item." },
]

/** What the native picker shows while a field is empty or mid-edit. */
const PICKER_FALLBACK = "#4f35e8"

function ColorField({
  field,
  value,
  onChange,
  errors,
}: {
  field: (typeof FIELDS)[number]
  value: string
  onChange: (value: string) => void
  errors?: string[]
}) {
  const id = `color-${field.key}`
  const valid = value === "" || normalizeHex(value) !== null
  const problem = errors ?? (valid ? undefined : ["Enter a hex color like #2563eb."])
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${field.label} color picker`}
          value={normalizeHex(value) ?? PICKER_FALLBACK}
          onChange={(e) => onChange(e.target.value)}
          className="size-11 shrink-0 cursor-pointer rounded-lg border bg-transparent p-1 md:size-9"
        />
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Default"
          maxLength={7}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          className="h-11 font-mono md:h-9"
          aria-invalid={Boolean(problem)}
          aria-describedby={`${id}-hint`}
        />
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {field.hint}
      </p>
      <FieldError errors={problem} />
    </div>
  )
}

const ratio = (value: number) => `${value.toFixed(1)}:1`

/** A fixed-palette mock of the UI in one color mode, independent of the page theme. */
function PreviewPanel({ mode, palette }: { mode: "Light" | "Dark"; palette: PreviewPalette }) {
  return (
    <div
      className="rounded-lg border p-4"
      style={{ background: palette.background, color: palette.foreground }}
    >
      <p className="text-xs font-medium tracking-wide uppercase opacity-60">{mode} mode</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span
          className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium"
          style={{ background: palette.primary, color: palette.primaryForeground }}
        >
          Save deal
        </span>
        <span
          className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium"
          style={{ background: palette.secondary, color: palette.secondaryForeground }}
        >
          Cancel
        </span>
        <span
          className="text-sm font-medium underline underline-offset-4"
          style={{ color: palette.primary }}
        >
          View contact
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          className="inline-flex h-5 items-center rounded-full px-2 text-xs font-medium"
          style={{ background: palette.primary, color: palette.primaryForeground }}
        >
          Won
        </span>
        <span
          className="inline-flex h-5 items-center rounded-full px-2 text-xs font-medium"
          style={{ background: palette.secondary, color: palette.secondaryForeground }}
        >
          Qualified
        </span>
        <span
          className="inline-flex h-7 items-center rounded-md px-2 text-xs font-medium"
          style={{ background: palette.accent, color: palette.accentForeground }}
        >
          Selected item
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-xs opacity-70">
        <div>
          <dt>Button text contrast</dt>
          <dd className="font-mono">{ratio(palette.textOnPrimary)}</dd>
        </div>
        <div>
          <dt>Primary on background</dt>
          <dd className="font-mono">{ratio(palette.primaryOnBackground)}</dd>
        </div>
      </dl>
    </div>
  )
}

export function BrandColors({ initial }: { initial: Colors }) {
  const [colors, setColors] = useState<Colors>(initial)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const { run, pendingKey, error, fieldErrors } = useAction()

  const preview = useMemo(() => brandPreview(colors), [colors])
  const allValid = FIELDS.every(({ key }) => colors[key] === "" || normalizeHex(colors[key]) !== null)
  const hasColors = FIELDS.some(({ key }) => colors[key] !== "" || initial[key] !== "")

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    run(() => saveBrandColorsAction(colors), { success: "Brand colors saved.", inline: true }, "save")
  }

  return (
    <SettingsSection
      title="Brand colors"
      description="Leave a color empty to use the default theme. The preview updates as you type; nothing changes for your team until you save."
    >
      <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="space-y-4">
          {FIELDS.map((field) => (
            <ColorField
              key={field.key}
              field={field}
              value={colors[field.key]}
              onChange={(value) => setColors((current) => ({ ...current, [field.key]: value }))}
              errors={fieldErrors[field.key]}
            />
          ))}
        </div>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2" aria-label="Preview">
            <PreviewPanel mode="Light" palette={preview.light} />
            <PreviewPanel mode="Dark" palette={preview.dark} />
          </div>
          {preview.adjustments.map((adjustment) => (
            <Notice key={adjustment.mode} title="Adjusted for contrast">
              <span className="font-mono">{adjustment.from}</span> is too close to the{" "}
              {adjustment.mode} background to stay visible, so {adjustment.mode} mode uses{" "}
              <span className="font-mono">{adjustment.to}</span> instead. Your saved color is not
              changed.
            </Notice>
          ))}
        </div>

        <div className="space-y-3 lg:col-span-2">
          <FormError message={error} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="submit"
              className="h-11 md:h-9"
              disabled={pendingKey !== null || !allValid}
            >
              {pendingKey === "save" && <Loader2 className="animate-spin" />}
              Save colors
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              disabled={pendingKey !== null || !hasColors}
              onClick={() => setConfirmingReset(true)}
            >
              <RotateCcw />
              Reset to default
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmingReset}
        onOpenChange={setConfirmingReset}
        title="Reset brand colors?"
        description="All three colors are cleared and everyone in the workspace sees the default theme. Your logo and favicon are kept."
        confirmLabel="Reset colors"
        pending={pendingKey === "reset"}
        onConfirm={() =>
          run(
            () => resetBrandColorsAction(),
            {
              success: "Brand colors reset to the default theme.",
              onSuccess: () => {
                setColors({ primaryColor: "", secondaryColor: "", accentColor: "" })
                setConfirmingReset(false)
              },
            },
            "reset"
          )
        }
      />
    </SettingsSection>
  )
}
