"use client"

import { ListPlus, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { useState, type FormEvent } from "react"
import { EmptyState } from "@/components/empty-state"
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
import { Textarea } from "@/components/ui/textarea"
import type { CustomFieldDef } from "@/db/schema"
import { ConfirmDialog } from "./confirm-dialog"
import {
  MAX_CUSTOM_FIELDS,
  MAX_LABEL_LENGTH,
  type CustomFieldEntity,
  type CustomFieldType,
} from "./custom-fields"
import {
  addCustomFieldAction,
  removeCustomFieldAction,
  updateCustomFieldAction,
} from "./field-actions"
import { FormError, SettingsSection } from "./ui"
import { useAction } from "./use-action"

const TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  select: "Dropdown",
}
const TYPE_ITEMS = (Object.keys(TYPE_LABELS) as CustomFieldType[]).map((value) => ({
  value,
  label: TYPE_LABELS[value],
}))

const ENTITY_COPY: Record<CustomFieldEntity, { title: string; noun: string; description: string }> = {
  contact: {
    title: "Contact fields",
    noun: "contacts",
    description: "Extra fields on every contact, shown on the contact form and detail page.",
  },
  company: {
    title: "Company fields",
    noun: "companies",
    description: "Extra fields on every company, shown on the company form and detail page.",
  },
}

function FieldDialog({
  entity,
  field,
  onClose,
}: {
  entity: CustomFieldEntity
  /** The definition being edited, or "new". */
  field: CustomFieldDef | "new"
  onClose: () => void
}) {
  const editing = field === "new" ? null : field
  const [label, setLabel] = useState(editing?.label ?? "")
  const [type, setType] = useState<CustomFieldType>(editing?.type ?? "text")
  const [options, setOptions] = useState((editing?.options ?? []).join("\n"))
  const { run, pending, error, fieldErrors } = useAction()

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const optionList = type === "select" ? options.split("\n") : undefined
    run(
      () =>
        editing
          ? updateCustomFieldAction({ entity, key: editing.key, label, options: optionList })
          : addCustomFieldAction({ entity, label, type, options: optionList }),
      { success: editing ? "Field updated." : "Field added.", inline: true, onSuccess: onClose }
    )
  }

  const message = error ?? fieldErrors.label?.[0] ?? fieldErrors.options?.[0] ?? null

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit field" : "Add field"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Renaming a field keeps the data already stored in it."
              : "The field type cannot be changed after the field is created."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="field-label">Label</Label>
            <Input
              id="field-label"
              required
              maxLength={MAX_LABEL_LENGTH}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Lead source"
              className="h-11 md:h-9"
              aria-invalid={Boolean(fieldErrors.label)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="field-type">Type</Label>
            {editing ? (
              <p id="field-type" className="text-sm text-muted-foreground">
                {TYPE_LABELS[editing.type]} (fixed)
              </p>
            ) : (
              <Select
                items={TYPE_ITEMS}
                value={type}
                onValueChange={(value) => value && setType(value as CustomFieldType)}
              >
                <SelectTrigger id="field-type" className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value} className="min-h-11 md:min-h-8">
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {type === "select" && (
            <div className="space-y-1.5">
              <Label htmlFor="field-options">Options</Label>
              <Textarea
                id="field-options"
                rows={5}
                value={options}
                onChange={(e) => setOptions(e.target.value)}
                placeholder={"Website\nReferral\nEvent"}
                aria-describedby="field-options-hint"
              />
              <p id="field-options-hint" className="text-xs text-muted-foreground">
                One option per line. Records that hold an option you remove keep their value.
              </p>
            </div>
          )}

          <FormError message={message} />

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
              {editing ? "Save field" : "Add field"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EntityFields({ entity, fields }: { entity: CustomFieldEntity; fields: CustomFieldDef[] }) {
  const copy = ENTITY_COPY[entity]
  const [dialog, setDialog] = useState<CustomFieldDef | "new" | null>(null)
  const [removing, setRemoving] = useState<CustomFieldDef | null>(null)
  const { run, pending } = useAction()
  const full = fields.length >= MAX_CUSTOM_FIELDS

  const addButton = (
    <Button
      variant="outline"
      className="h-11 w-full sm:w-auto md:h-9"
      disabled={full}
      onClick={() => setDialog("new")}
    >
      <Plus />
      Add field
    </Button>
  )

  return (
    <SettingsSection title={copy.title} description={copy.description}>
      {fields.length === 0 ? (
        <EmptyState
          icon={ListPlus}
          title="No custom fields yet"
          description={`Add a field to track something specific to your ${copy.noun}.`}
          action={addButton}
          className="py-10"
        />
      ) : (
        <>
          <ul className="divide-y rounded-lg border">
            {fields.map((field) => (
              <li key={field.key} className="flex items-start gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{field.label}</span>
                    <Badge variant="outline">{TYPE_LABELS[field.type]}</Badge>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                    {field.key}
                  </p>
                  {field.type === "select" && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {(field.options ?? []).join(", ")}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 md:size-8"
                    aria-label={`Edit ${field.label}`}
                    onClick={() => setDialog(field)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 text-destructive hover:text-destructive md:size-8"
                    aria-label={`Remove ${field.label}`}
                    onClick={() => setRemoving(field)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            {addButton}
            {full && (
              <p className="text-sm text-muted-foreground">
                You have reached the limit of {MAX_CUSTOM_FIELDS} fields.
              </p>
            )}
          </div>
        </>
      )}

      {dialog && (
        <FieldDialog
          key={dialog === "new" ? "new" : dialog.key}
          entity={entity}
          field={dialog}
          onClose={() => setDialog(null)}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove "${removing?.label ?? ""}"?`}
        description={`The field disappears from ${copy.noun} forms and pages. Values already saved on ${copy.noun} are not deleted: adding a field with the same label later brings them back.`}
        confirmLabel="Remove field"
        pending={pending}
        onConfirm={() =>
          removing &&
          run(() => removeCustomFieldAction({ entity, key: removing.key }), {
            success: "Field removed. Stored values were kept.",
            onSuccess: () => setRemoving(null),
          })
        }
      />
    </SettingsSection>
  )
}

export function CustomFieldsEditor({
  contact,
  company,
}: {
  contact: CustomFieldDef[]
  company: CustomFieldDef[]
}) {
  return (
    <div className="space-y-6">
      <EntityFields entity="contact" fields={contact} />
      <EntityFields entity="company" fields={company} />
    </div>
  )
}
