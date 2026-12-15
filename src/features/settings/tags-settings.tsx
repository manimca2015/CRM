"use client"

import { Loader2, Pencil, Tags, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { deleteTag, renameTag } from "@/features/tags/actions"
import { TAG_LIMITS, type Tag } from "@/features/tags/tags"
import { ConfirmDialog } from "./confirm-dialog"
import { FormError, SettingsSection } from "./ui"
import { useAction } from "./use-action"

export type TagWithCount = Tag & { contactCount: number }

const contactsLabel = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "contact" : "contacts"}`

function RenameForm({ tag, onDone }: { tag: TagWithCount; onDone: () => void }) {
  const router = useRouter()
  const [name, setName] = useState(tag.name)
  const { run, pending, error } = useAction()
  const inputId = `tag-name-${tag.id}`

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (name.trim() === tag.name) return onDone()
    run(() => renameTag({ tagId: tag.id, name }), {
      inline: true,
      success: "Tag renamed.",
      onSuccess: () => {
        onDone()
        router.refresh()
      },
    })
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-1 flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor={inputId} className="sr-only">
          New name for {tag.name}
        </label>
        <Input
          id={inputId}
          autoFocus
          required
          maxLength={TAG_LIMITS.nameMax}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !pending) onDone()
          }}
          aria-invalid={Boolean(error)}
          className="h-11 sm:max-w-xs md:h-9"
        />
        <div className="flex gap-2">
          <Button type="submit" className="h-11 md:h-9" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            Save
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-9"
            disabled={pending}
            onClick={onDone}
          >
            Cancel
          </Button>
        </div>
      </div>
      <FormError message={error} />
    </form>
  )
}

/** Settings → Tags: every tag with its usage, renamed inline or deleted. */
export function TagsSettings({ tags }: { tags: TagWithCount[] }) {
  const router = useRouter()
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<TagWithCount | null>(null)
  const { run, pending } = useAction()

  return (
    <SettingsSection
      title="Tags"
      description={`Labels people add to contacts. Anyone can create a tag by typing it on a contact. Up to ${TAG_LIMITS.perTenant} tags per workspace.`}
    >
      {tags.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="No tags yet"
          description="Tags appear here once someone adds one to a contact."
        />
      ) : (
        <ul className="divide-y rounded-lg border">
          {tags.map((tag) => (
            <li key={tag.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
              {editing === tag.id ? (
                <RenameForm tag={tag} onDone={() => setEditing(null)} />
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{tag.name}</p>
                    <p className="text-sm text-muted-foreground">{contactsLabel(tag.contactCount)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 md:size-8"
                      aria-label={`Rename ${tag.name}`}
                      disabled={pending}
                      onClick={() => setEditing(tag.id)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 text-destructive hover:text-destructive md:size-8"
                      aria-label={`Delete ${tag.name}`}
                      disabled={pending}
                      onClick={() => setDeleting(tag)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete "${deleting?.name ?? ""}"?`}
        description={`Removes it from ${contactsLabel(deleting?.contactCount ?? 0)}. This can't be undone.`}
        confirmLabel="Delete tag"
        pending={pending}
        onConfirm={() =>
          deleting &&
          run(() => deleteTag({ tagId: deleting.id }), {
            success: "Tag deleted.",
            onSuccess: () => {
              setDeleting(null)
              router.refresh()
            },
          })
        }
      />
    </SettingsSection>
  )
}
