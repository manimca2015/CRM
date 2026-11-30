"use client"

import { Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, useTransition, type FormEvent } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useWorkspace } from "@/components/workspace-provider"
import {
  CONTROL_HEIGHT,
  CustomFieldInputs,
  Field,
  errorProps,
  formText,
  readCustomFields,
  useCloseOnHide,
} from "@/features/contacts/form-fields"
import { createCompany, deleteCompany, updateCompany } from "./actions"

export type CompanyFormValues = {
  id: string
  name: string
  domain: string | null
  industry: string | null
  customFields: Record<string, unknown>
}

export function CompanyFormDialog({
  open,
  onOpenChange,
  company,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Present when editing. */
  company?: CompanyFormValues
}) {
  const [pending, startTransition] = useTransition()
  return (
    <Dialog open={open} onOpenChange={(next) => (!pending || next) && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{company ? "Edit company" : "New company"}</DialogTitle>
          <DialogDescription>
            {company ? "Update this company's details." : "Add an organisation you work with."}
          </DialogDescription>
        </DialogHeader>
        <CompanyForm
          company={company}
          pending={pending}
          startTransition={startTransition}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function CompanyForm({
  company,
  pending,
  startTransition,
  onDone,
}: {
  company?: CompanyFormValues
  pending: boolean
  startTransition: (action: () => Promise<void>) => void
  onDone: () => void
}) {
  const workspace = useWorkspace()
  const defs = workspace.tenant.customFields.company
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const prefix = company ? `company-${company.id}` : "company-new"

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = {
      name: formText(form, "name"),
      domain: formText(form, "domain"),
      industry: formText(form, "industry"),
      customFields: readCustomFields(form, defs),
    }
    setErrors({})
    setFormError(null)
    startTransition(async () => {
      try {
        const result = company
          ? await updateCompany({ ...payload, id: company.id })
          : await createCompany(payload)
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {})
          setFormError(result.fieldErrors ? null : result.error)
          toast.error(result.error)
          return
        }
        toast.success(company ? "Company updated." : "Company added.")
        onDone()
      } catch {
        setFormError("Couldn't reach the server. Check your connection and try again.")
      }
    })
  }

  const err = (name: string) => errors[name]?.[0]

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${prefix}-name`} label="Name" error={err("name")} className="sm:col-span-2">
          <Input
            id={`${prefix}-name`}
            name="name"
            autoComplete="off"
            required
            maxLength={200}
            defaultValue={company?.name ?? ""}
            disabled={pending}
            className={CONTROL_HEIGHT}
            {...errorProps(`${prefix}-name`, err("name"))}
          />
        </Field>
        <Field id={`${prefix}-domain`} label="Website domain" error={err("domain")} hint="For example acme.com">
          <Input
            id={`${prefix}-domain`}
            name="domain"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={300}
            defaultValue={company?.domain ?? ""}
            disabled={pending}
            className={CONTROL_HEIGHT}
            {...errorProps(`${prefix}-domain`, err("domain"))}
          />
        </Field>
        <Field id={`${prefix}-industry`} label="Industry" error={err("industry")}>
          <Input
            id={`${prefix}-industry`}
            name="industry"
            autoComplete="off"
            maxLength={100}
            defaultValue={company?.industry ?? ""}
            disabled={pending}
            className={CONTROL_HEIGHT}
            {...errorProps(`${prefix}-industry`, err("industry"))}
          />
        </Field>
        <CustomFieldInputs
          defs={defs}
          values={company?.customFields}
          errors={errors}
          idPrefix={prefix}
          disabled={pending}
        />
      </div>

      {formError && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" className={CONTROL_HEIGHT} onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" className={CONTROL_HEIGHT} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {company ? "Save changes" : "Add company"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function DeleteCompanyDialog({
  open,
  onOpenChange,
  company,
  onDeleted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  company: Pick<CompanyFormValues, "id" | "name">
  onDeleted?: () => void
}) {
  const [pending, startTransition] = useTransition()

  function onConfirm() {
    startTransition(async () => {
      try {
        const result = await deleteCompany({ id: company.id })
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success("Company deleted.")
        onOpenChange(false)
        onDeleted?.()
      } catch {
        toast.error("Couldn't reach the server. Check your connection and try again.")
      }
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => (!pending || next) && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {company.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the company. Its contacts and deals are kept but no longer
            linked to it. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={CONTROL_HEIGHT} disabled={pending}>
            Cancel
          </AlertDialogCancel>
          <Button variant="destructive" className={CONTROL_HEIGHT} onClick={onConfirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Delete company
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function NewCompanyButton() {
  const [open, setOpen] = useState(false)
  useCloseOnHide(() => setOpen(false))
  return (
    <>
      <Button className={CONTROL_HEIGHT} onClick={() => setOpen(true)}>
        <Plus /> New company
      </Button>
      <CompanyFormDialog open={open} onOpenChange={setOpen} />
    </>
  )
}

/** "…" menu on a list row: edit, and delete for roles that may. */
export function CompanyRowMenu({ company }: { company: CompanyFormValues }) {
  const { can } = useWorkspace()
  const [dialog, setDialog] = useState<null | "edit" | "delete">(null)
  useCloseOnHide(() => setDialog(null))
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="size-11 md:size-8"
              aria-label={`Actions for ${company.name}`}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem className="min-h-11 md:min-h-8" onClick={() => setDialog("edit")}>
            <Pencil /> Edit
          </DropdownMenuItem>
          {can("records.delete") && (
            <DropdownMenuItem
              variant="destructive"
              className="min-h-11 md:min-h-8"
              onClick={() => setDialog("delete")}
            >
              <Trash2 /> Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <CompanyFormDialog
        open={dialog === "edit"}
        onOpenChange={(open) => setDialog(open ? "edit" : null)}
        company={company}
      />
      <DeleteCompanyDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        company={company}
      />
    </>
  )
}

/** Edit / Delete buttons in the company detail header. */
export function CompanyDetailActions({ company }: { company: CompanyFormValues }) {
  const router = useRouter()
  const { can } = useWorkspace()
  const [dialog, setDialog] = useState<null | "edit" | "delete">(null)
  useCloseOnHide(() => setDialog(null))
  return (
    <>
      <Button variant="outline" className={CONTROL_HEIGHT} onClick={() => setDialog("edit")}>
        <Pencil /> Edit
      </Button>
      {can("records.delete") && (
        <Button variant="destructive" className={CONTROL_HEIGHT} onClick={() => setDialog("delete")}>
          <Trash2 /> Delete
        </Button>
      )}
      <CompanyFormDialog
        open={dialog === "edit"}
        onOpenChange={(open) => setDialog(open ? "edit" : null)}
        company={company}
      />
      <DeleteCompanyDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        company={company}
        onDeleted={() => router.push("/companies")}
      />
    </>
  )
}
