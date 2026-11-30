"use client"

import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { normalizeHex } from "@/lib/branding"
import { ConfirmDialog } from "./confirm-dialog"
import {
  createStageAction,
  deleteStageAction,
  moveStageAction,
  updateStageAction,
} from "./pipeline-actions"
import type { StageRow } from "./queries"
import { STAGE_KINDS, STAGE_KIND_LABELS, removesLastOpenStage, type StageKind } from "./stage-order"
import { FieldError, FormError, SettingsSection } from "./ui"
import { useAction } from "./use-action"

const KIND_ITEMS = STAGE_KINDS.map((kind) => ({ value: kind, label: STAGE_KIND_LABELS[kind] }))

const KIND_HELP: Record<StageKind, string> = {
  open: "Deals here are still in progress.",
  won: "Moving a deal here closes it as won and counts it as revenue.",
  lost: "Moving a deal here closes it as lost.",
}

type Draft = { name: string; color: string; probability: string; kind: StageKind }

const NEW_STAGE: Draft = { name: "", color: "#64748b", probability: "50", kind: "open" }

function StageDialog({
  stage,
  onClose,
}: {
  /** The stage being edited, or "new". */
  stage: StageRow | "new"
  onClose: () => void
}) {
  const editing = stage === "new" ? null : stage
  const [draft, setDraft] = useState<Draft>(
    editing
      ? {
          name: editing.name,
          color: editing.color,
          probability: String(editing.probability),
          kind: editing.kind,
        }
      : NEW_STAGE
  )
  const { run, pending, error, fieldErrors } = useAction()
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  const closesDeals = editing && editing.dealCount > 0 && editing.kind !== draft.kind

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const payload = {
      name: draft.name,
      color: draft.color,
      probability: draft.probability.trim() === "" ? Number.NaN : Number(draft.probability),
      kind: draft.kind,
    }
    run(
      () =>
        editing ? updateStageAction({ id: editing.id, ...payload }) : createStageAction(payload),
      { success: editing ? "Stage updated." : "Stage added.", inline: true, onSuccess: onClose }
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit stage" : "Add stage"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes apply to every deal in this stage."
              : "New stages are added to the end of the pipeline."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="stage-name">Name</Label>
            <Input
              id="stage-name"
              required
              maxLength={40}
              value={draft.name}
              onChange={(e) => set("name", e.target.value)}
              className="h-11 md:h-9"
              aria-invalid={Boolean(fieldErrors.name)}
            />
            <FieldError errors={fieldErrors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="stage-color">Color</Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Stage color picker"
                  value={normalizeHex(draft.color) ?? "#64748b"}
                  onChange={(e) => set("color", e.target.value)}
                  className="size-11 shrink-0 cursor-pointer rounded-lg border bg-transparent p-1 md:size-9"
                />
                <Input
                  id="stage-color"
                  value={draft.color}
                  onChange={(e) => set("color", e.target.value)}
                  maxLength={7}
                  spellCheck={false}
                  autoCapitalize="none"
                  className="h-11 font-mono md:h-9"
                  aria-invalid={Boolean(fieldErrors.color)}
                />
              </div>
              <FieldError errors={fieldErrors.color} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stage-probability">Win probability (%)</Label>
              <Input
                id="stage-probability"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                required
                value={draft.probability}
                onChange={(e) => set("probability", e.target.value)}
                className="h-11 md:h-9"
                aria-invalid={Boolean(fieldErrors.probability)}
              />
              <FieldError errors={fieldErrors.probability} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="stage-kind">Type</Label>
            <Select
              items={KIND_ITEMS}
              value={draft.kind}
              onValueChange={(value) => value && set("kind", value as StageKind)}
            >
              <SelectTrigger id="stage-kind" className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KIND_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value} className="min-h-11 md:min-h-8">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{KIND_HELP[draft.kind]}</p>
            <FieldError errors={fieldErrors.kind} />
          </div>

          {closesDeals && (
            <p role="alert" className="rounded-lg bg-muted px-3 py-2 text-sm">
              {draft.kind === "open"
                ? `The ${editing.dealCount} deal${editing.dealCount === 1 ? "" : "s"} in this stage will be reopened.`
                : `The ${editing.dealCount} deal${editing.dealCount === 1 ? "" : "s"} in this stage will be marked as ${draft.kind} and closed today.`}
            </p>
          )}

          <FormError message={error} />

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="h-11 md:h-9"
              disabled={pending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" className="h-11 md:h-9" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {editing ? "Save stage" : "Add stage"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function PipelineEditor({ stages }: { stages: StageRow[] }) {
  const [dialog, setDialog] = useState<StageRow | "new" | null>(null)
  const [deleting, setDeleting] = useState<StageRow | null>(null)
  const { run, pendingKey } = useAction()
  const busy = pendingKey !== null

  const move = (stage: StageRow, direction: "up" | "down") =>
    run(() => moveStageAction({ id: stage.id, direction }), {}, `${direction}:${stage.id}`)

  return (
    <SettingsSection
      title="Pipeline stages"
      description="The columns of the deals board, in order. Deals move left to right until they are won or lost."
    >
      <ol className="divide-y rounded-lg border">
        {stages.map((stage, index) => {
          const lastOpen = removesLastOpenStage(stages, stage.id, null)
          const blocked =
            stage.dealCount > 0
              ? `Has ${stage.dealCount} deal${stage.dealCount === 1 ? "" : "s"}. Move them to another stage to delete this one.`
              : lastOpen
                ? "The only open stage cannot be deleted."
                : null
          return (
            <li key={stage.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  aria-hidden
                  className="mt-1 size-3 shrink-0 rounded-full border"
                  style={{ backgroundColor: stage.color }}
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{stage.name}</span>
                    <Badge variant={stage.kind === "open" ? "outline" : "secondary"}>
                      {STAGE_KIND_LABELS[stage.kind]}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {stage.probability}% win probability · {stage.dealCount} deal
                    {stage.dealCount === 1 ? "" : "s"}
                  </p>
                  {blocked && <p className="mt-1 text-xs text-muted-foreground">{blocked}</p>}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-8"
                  aria-label={`Move ${stage.name} up`}
                  disabled={busy || index === 0}
                  onClick={() => move(stage, "up")}
                >
                  {pendingKey === `up:${stage.id}` ? <Loader2 className="animate-spin" /> : <ArrowUp />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-8"
                  aria-label={`Move ${stage.name} down`}
                  disabled={busy || index === stages.length - 1}
                  onClick={() => move(stage, "down")}
                >
                  {pendingKey === `down:${stage.id}` ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <ArrowDown />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-8"
                  aria-label={`Edit ${stage.name}`}
                  disabled={busy}
                  onClick={() => setDialog(stage)}
                >
                  <Pencil />
                </Button>
                {/* Nothing destructive is offered while the stage cannot be deleted. */}
                {!blocked && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 text-destructive hover:text-destructive md:size-8"
                    aria-label={`Delete ${stage.name}`}
                    disabled={busy}
                    onClick={() => setDeleting(stage)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      <Button
        variant="outline"
        className="mt-4 h-11 w-full sm:w-auto md:h-9"
        disabled={busy}
        onClick={() => setDialog("new")}
      >
        <Plus />
        Add stage
      </Button>

      {dialog && (
        <StageDialog
          key={dialog === "new" ? "new" : dialog.id}
          stage={dialog}
          onClose={() => setDialog(null)}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete "${deleting?.name ?? ""}"?`}
        description="The stage is removed from the pipeline and the deals board. It has no deals, so no deals are affected. This cannot be undone."
        confirmLabel="Delete stage"
        pending={pendingKey === "delete"}
        onConfirm={() =>
          deleting &&
          run(
            () => deleteStageAction({ id: deleting.id }),
            { success: "Stage deleted.", onSuccess: () => setDeleting(null) },
            "delete"
          )
        }
      />
    </SettingsSection>
  )
}
