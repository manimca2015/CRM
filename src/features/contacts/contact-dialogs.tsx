"use client"

import { Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { useRouter } from "next/navigation"
import {
  createContext,
  useContext,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react"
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
import { fullName } from "@/lib/format"
import { createContact, deleteContact, updateContact } from "./actions"
import {
  CONTROL_HEIGHT,
  CustomFieldInputs,
  Field,
  NativeSelect,
  errorProps,
  formText,
  readCustomFields,
  useCloseOnHide,
} from "./form-fields"

export type PickerOption = { id: string; name: string }

export type ContactFormValues = {
  id: string
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  companyId: string | null
  companyName: string | null
  ownerId: string | null
  customFields: Record<string, unknown>
}

type Options = { companies: PickerOption[]; members: PickerOption[] }

const OptionsContext = createContext<Options>({ companies: [], members: [] })

/** Company and owner choices for every contact dialog under it, sent to the browser once. */
export function ContactOptionsProvider({
  companies,
  members,
  children,
}: Options & { children: ReactNode }) {
  return <OptionsContext value={{ companies, members }}>{children}</OptionsContext>
}

export function ContactFormDialog({
  open,
  onOpenChange,
  contact,
  defaultCompanyId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Present when editing. */
  contact?: ContactFormValues
  defaultCompanyId?: string
}) {
  const [pending, startTransition] = useTransition()
  return (
    <Dialog open={open} onOpenChange={(next) => (!pending || next) && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{contact ? "Edit contact" : "New contact"}</DialogTitle>
          <DialogDescription>
            {contact ? "Update this contact's details." : "Add a person to your workspace."}
          </DialogDescription>
        </DialogHeader>
        <ContactForm
          contact={contact}
          defaultCompanyId={defaultCompanyId}
          pending={pending}
          startTransition={startTransition}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function ContactForm({
  contact,
  defaultCompanyId,
  pending,
  startTransition,
  onDone,
}: {
  contact?: ContactFormValues
  defaultCompanyId?: string
  pending: boolean
  startTransition: (action: () => Promise<void>) => void
  onDone: () => void
}) {
  const workspace = useWorkspace()
  const { companies, members } = useContext(OptionsContext)
  const defs = workspace.tenant.customFields.contact
  const canAssign = workspace.can("records.assign")
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const prefix = contact ? `contact-${contact.id}` : "contact-new"

  const companyOptions =
    contact?.companyId && contact.companyName && !companies.some((c) => c.id === contact.companyId)
      ? [{ id: contact.companyId, name: contact.companyName }, ...companies]
      : companies

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = {
      firstName: formText(form, "firstName"),
      lastName: formText(form, "lastName"),
      email: formText(form, "email"),
      phone: formText(form, "phone"),
      companyId: formText(form, "companyId"),
      ownerId: canAssign ? formText(form, "ownerId") : undefined,
      customFields: readCustomFields(form, defs),
    }
    setErrors({})
    setFormError(null)
    startTransition(async () => {
      try {
        const result = contact
          ? await updateContact({ ...payload, id: contact.id })
          : await createContact(payload)
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {})
          setFormError(result.fieldErrors ? null : result.error)
          toast.error(result.error)
          return
        }
        toast.success(contact ? "Contact updated." : "Contact added.")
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
        <Field id={`${prefix}-first`} label="First name" error={err("firstName")}>
          <Input
            id={`${prefix}-first`}
            name="firstName"
            autoComplete="off"
            required
            maxLength={100}
            defaultValue={contact?.firstName ?? ""}
            disabled={pending}
            className={CONTROL_HEIGHT}
            {...errorProps(`${prefix}-first`, err("firstName"))}
          />
        </Field>
        <Field id={`${prefix}-last`} label="Last name" error={err("lastName")}>
          <Input
            id={`${prefix}-last`}
            name="lastName"
            autoComplete="off"
            maxLength={100}
            defaultValue={contact?.lastName ?? ""}
            disabled={pending}
            className={CONTROL_HEIGHT}
            {...errorProps(`${prefix}-last`, err("lastName"))}
          />
        </Field>
        <Field id={`${prefix}-email`} label="Email" error={err("email")}>
          <Input
            id={`${prefix}-email`}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            maxLength={254}
            defaultValue={contact?.email ?? ""}
            disabled={pending}
            className={CONTROL_HEIGHT}
            {...errorProps(`${prefix}-email`, err("email"))}
          />
        </Field>
        <Field id={`${prefix}-phone`} label="Phone" error={err("phone")}>
          <Input
            id={`${prefix}-phone`}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            maxLength={50}
            defaultValue={contact?.phone ?? ""}
            disabled={pending}
            className={CONTROL_HEIGHT}
            {...errorProps(`${prefix}-phone`, err("phone"))}
          />
        </Field>
        <Field id={`${prefix}-company`} label="Company" error={err("companyId")}>
          <NativeSelect
            id={`${prefix}-company`}
            name="companyId"
            defaultValue={contact ? (contact.companyId ?? "") : (defaultCompanyId ?? "")}
            disabled={pending}
            {...errorProps(`${prefix}-company`, err("companyId"))}
          >
            <option value="">No company</option>
            {companyOptions.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {canAssign && (
          <Field id={`${prefix}-owner`} label="Owner" error={err("ownerId")}>
            <NativeSelect
              id={`${prefix}-owner`}
              name="ownerId"
              defaultValue={contact ? (contact.ownerId ?? "") : workspace.user.id}
              disabled={pending}
              {...errorProps(`${prefix}-owner`, err("ownerId"))}
            >
              <option value="">Unassigned</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <CustomFieldInputs
          defs={defs}
          values={contact?.customFields}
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
        <Button
          type="button"
          variant="outline"
          className={CONTROL_HEIGHT}
          onClick={onDone}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" className={CONTROL_HEIGHT} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {contact ? "Save changes" : "Add contact"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function DeleteContactDialog({
  open,
  onOpenChange,
  contact,
  onDeleted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  contact: Pick<ContactFormValues, "id" | "firstName" | "lastName">
  onDeleted?: () => void
}) {
  const [pending, startTransition] = useTransition()

  function onConfirm() {
    startTransition(async () => {
      try {
        const result = await deleteContact({ id: contact.id })
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success("Contact deleted.")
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
          <AlertDialogTitle>Delete {fullName(contact)}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the contact and its attachments. Deals and activities are kept
            but no longer linked to it. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={CONTROL_HEIGHT} disabled={pending}>
            Cancel
          </AlertDialogCancel>
          <Button
            variant="destructive"
            className={CONTROL_HEIGHT}
            onClick={onConfirm}
            disabled={pending}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Delete contact
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function NewContactButton({
  defaultCompanyId,
  variant = "default",
  label = "New contact",
}: {
  defaultCompanyId?: string
  variant?: "default" | "outline"
  label?: string
}) {
  const [open, setOpen] = useState(false)
  useCloseOnHide(() => setOpen(false))
  return (
    <>
      <Button variant={variant} className={CONTROL_HEIGHT} onClick={() => setOpen(true)}>
        <Plus /> {label}
      </Button>
      <ContactFormDialog open={open} onOpenChange={setOpen} defaultCompanyId={defaultCompanyId} />
    </>
  )
}

/** "…" menu on a list row: edit, and delete for roles that may. */
export function ContactRowMenu({ contact }: { contact: ContactFormValues }) {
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
              aria-label={`Actions for ${fullName(contact)}`}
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
      <ContactFormDialog
        open={dialog === "edit"}
        onOpenChange={(open) => setDialog(open ? "edit" : null)}
        contact={contact}
      />
      <DeleteContactDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        contact={contact}
      />
    </>
  )
}

/** Edit / Delete buttons in the contact detail header. */
export function ContactDetailActions({ contact }: { contact: ContactFormValues }) {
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
      <ContactFormDialog
        open={dialog === "edit"}
        onOpenChange={(open) => setDialog(open ? "edit" : null)}
        contact={contact}
      />
      <DeleteContactDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        contact={contact}
        onDeleted={() => router.push("/contacts")}
      />
    </>
  )
}
