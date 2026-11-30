"use client"

import { Loader2, Plus } from "lucide-react"
import { useRouter } from "next/navigation"
import { useId, useLayoutEffect, useState, type FormEvent, type ReactNode } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useWorkspace } from "@/components/workspace-provider"
import type {
  CompanyOption,
  ContactOption,
  MemberOption,
  StageOption,
} from "@/features/shared/options"
import { createDeal, deleteDeal, updateDeal } from "./actions"
import type { DealRecord } from "./queries"
import { CURRENCIES, createDealSchema } from "./schemas"

export type DealFormOptions = {
  stages: StageOption[]
  members: MemberOption[]
  contacts: ContactOption[]
  companies: CompanyOption[]
}

const NONE = "none"
const NETWORK_ERROR = "Couldn't reach the server. Check your connection and try again."

type Item = { value: string; label: string }

function Field({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string
  label: string
  error?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1.5">
        {label}
      </Label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function PickSelect({
  id,
  items,
  value,
  onChange,
  invalid,
}: {
  id: string
  items: Item[]
  value: string
  onChange: (value: string) => void
  invalid?: boolean
}) {
  return (
    <Select items={items} value={value} onValueChange={(next) => onChange(String(next ?? NONE))}>
      <SelectTrigger
        id={id}
        className="h-11 w-full md:h-9"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} className="min-h-11 md:min-h-0">
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function DealForm({
  deal,
  options,
  defaultStageId,
  onDone,
  onCancel,
}: {
  deal?: DealRecord
  options: DealFormOptions
  defaultStageId?: string
  onDone: () => void
  onCancel: () => void
}) {
  const { user, can } = useWorkspace()
  const router = useRouter()
  const uid = useId()
  const canAssign = can("records.assign")
  const firstStage = options.stages.find((s) => s.id === defaultStageId) ?? options.stages[0]

  const [title, setTitle] = useState(deal?.title ?? "")
  const [value, setValue] = useState(deal ? String(Number(deal.value)) : "")
  const [currency, setCurrency] = useState(deal?.currency ?? "USD")
  const [stageId, setStageId] = useState(deal?.stageId ?? firstStage?.id ?? "")
  const [probability, setProbability] = useState(
    String(deal?.probability ?? firstStage?.probability ?? 0)
  )
  const [closeDate, setCloseDate] = useState(deal?.expectedCloseDate ?? "")
  const [ownerId, setOwnerId] = useState(deal ? (deal.ownerId ?? NONE) : user.id)
  const [contactId, setContactId] = useState(deal?.contactId ?? NONE)
  const [companyId, setCompanyId] = useState(deal?.companyId ?? NONE)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  // A rep can own a deal whose contact belongs to someone else: the link
  // exists but the name is hidden. Show that instead of "No contact".
  const hiddenContact = Boolean(deal?.contactId && !options.contacts.some((c) => c.id === deal.contactId))

  const stageItems = options.stages.map((s) => ({ value: s.id, label: s.name }))
  const currencyItems = [...new Set([...CURRENCIES, currency])].map((c) => ({ value: c, label: c }))
  const ownerItems = [
    { value: NONE, label: "Unassigned" },
    ...options.members.map((m) => ({ value: m.id, label: m.name })),
  ]
  const contactItems = [
    { value: NONE, label: "No contact" },
    ...(hiddenContact ? [{ value: deal!.contactId!, label: "Linked contact (not visible to you)" }] : []),
    ...options.contacts.map((c) => ({
      value: c.id,
      label: `${c.firstName} ${c.lastName}`.trim() || c.email || "Unnamed contact",
    })),
  ]
  const companyItems = [
    { value: NONE, label: "No company" },
    ...options.companies.map((c) => ({ value: c.id, label: c.name })),
  ]

  function onStageChange(next: string) {
    setStageId(next)
    // Follow the stage's default, as moving a card on the board does.
    const stage = options.stages.find((s) => s.id === next)
    if (stage) setProbability(String(stage.probability))
  }

  function onContactChange(next: string) {
    setContactId(next)
    const contact = options.contacts.find((c) => c.id === next)
    if (contact?.companyId && companyId === NONE) setCompanyId(contact.companyId)
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const fields = {
      title,
      value: value.trim() === "" ? 0 : value,
      currency,
      stageId,
      expectedCloseDate: closeDate || null,
      probability: probability.trim() === "" ? 0 : probability,
      contactId: contactId === NONE ? null : contactId,
      companyId: companyId === NONE ? null : companyId,
      ...(canAssign && { ownerId: ownerId === NONE ? null : ownerId }),
    }

    const parsed = createDealSchema.safeParse(fields)
    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message
      setErrors(next)
      return
    }
    setErrors({})

    setPending(true)
    try {
      const result = deal
        ? await updateDeal({
            ...fields,
            id: deal.id,
            // Only send links that changed, so an unseen contact is never unlinked by accident.
            contactId: fields.contactId === deal.contactId ? undefined : fields.contactId,
            companyId: fields.companyId === deal.companyId ? undefined : fields.companyId,
          })
        : await createDeal(fields)

      if (!result.ok) {
        const next: Record<string, string> = {}
        for (const [key, messages] of Object.entries(result.fieldErrors ?? {})) next[key] = messages[0]
        setErrors(next)
        setFormError(result.error)
        return
      }
      toast.success(deal ? "Deal updated." : "Deal created.")
      onDone()
      router.refresh()
    } catch {
      setFormError(NETWORK_ERROR)
    } finally {
      setPending(false)
    }
  }

  const describe = (id: string, error?: string) => ({
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  })
  const ids = {
    title: `${uid}-title`,
    value: `${uid}-value`,
    currency: `${uid}-currency`,
    stage: `${uid}-stage`,
    probability: `${uid}-probability`,
    closeDate: `${uid}-close`,
    owner: `${uid}-owner`,
    contact: `${uid}-contact`,
    company: `${uid}-company`,
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Field id={ids.title} label="Title" error={errors.title} className="col-span-2">
          <Input
            id={ids.title}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            autoComplete="off"
            className="h-11 md:h-9"
            {...describe(ids.title, errors.title)}
          />
        </Field>

        <Field id={ids.value} label="Value" error={errors.value}>
          <Input
            id={ids.value}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            placeholder="0"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-11 md:h-9"
            {...describe(ids.value, errors.value)}
          />
        </Field>
        <Field id={ids.currency} label="Currency" error={errors.currency}>
          <PickSelect
            id={ids.currency}
            items={currencyItems}
            value={currency}
            onChange={setCurrency}
            invalid={Boolean(errors.currency)}
          />
        </Field>

        <Field id={ids.stage} label="Stage" error={errors.stageId}>
          <PickSelect
            id={ids.stage}
            items={stageItems}
            value={stageId}
            onChange={onStageChange}
            invalid={Boolean(errors.stageId)}
          />
        </Field>
        <Field id={ids.probability} label="Probability (%)" error={errors.probability}>
          <Input
            id={ids.probability}
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            step={1}
            value={probability}
            onChange={(e) => setProbability(e.target.value)}
            className="h-11 md:h-9"
            {...describe(ids.probability, errors.probability)}
          />
        </Field>

        <Field
          id={ids.closeDate}
          label="Expected close date"
          error={errors.expectedCloseDate}
          className={canAssign ? undefined : "col-span-2"}
        >
          <Input
            id={ids.closeDate}
            type="date"
            value={closeDate}
            onChange={(e) => setCloseDate(e.target.value)}
            className="h-11 md:h-9"
            {...describe(ids.closeDate, errors.expectedCloseDate)}
          />
        </Field>
        {canAssign && (
          <Field id={ids.owner} label="Owner" error={errors.ownerId}>
            <PickSelect
              id={ids.owner}
              items={ownerItems}
              value={ownerId}
              onChange={setOwnerId}
              invalid={Boolean(errors.ownerId)}
            />
          </Field>
        )}

        <Field id={ids.contact} label="Contact" error={errors.contactId} className="col-span-2 sm:col-span-1">
          <PickSelect
            id={ids.contact}
            items={contactItems}
            value={contactId}
            onChange={onContactChange}
            invalid={Boolean(errors.contactId)}
          />
        </Field>
        <Field id={ids.company} label="Company" error={errors.companyId} className="col-span-2 sm:col-span-1">
          <PickSelect
            id={ids.company}
            items={companyItems}
            value={companyId}
            onChange={setCompanyId}
            invalid={Boolean(errors.companyId)}
          />
        </Field>
      </div>

      {formError && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" className="h-11 md:h-8" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" className="h-11 md:h-8" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {deal ? "Save changes" : "Create deal"}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Create (no `deal`) or edit dialog. The form mounts fresh every time it opens. */
export function DealDialog({
  open,
  onOpenChange,
  deal,
  options,
  defaultStageId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  deal?: DealRecord
  options: DealFormOptions
  defaultStageId?: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{deal ? "Edit deal" : "New deal"}</DialogTitle>
          <DialogDescription>
            {deal
              ? "Changing the stage moves the deal to the end of that column."
              : "The deal is added to the end of the stage you pick."}
          </DialogDescription>
        </DialogHeader>
        <DealForm
          key={deal?.id ?? "new"}
          deal={deal}
          options={options}
          defaultStageId={defaultStageId}
          onDone={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

/** Closes transient dialogs when Next hides the page instead of unmounting it. */
function useCloseWhenHidden(close: () => void) {
  useLayoutEffect(() => close, []) // eslint-disable-line react-hooks/exhaustive-deps
}

export function NewDealButton({
  options,
  label = "New deal",
}: {
  options: DealFormOptions
  label?: string
}) {
  const [open, setOpen] = useState(false)
  useCloseWhenHidden(() => setOpen(false))
  if (options.stages.length === 0) return null
  return (
    <>
      <Button type="button" className="h-11 md:h-8" onClick={() => setOpen(true)}>
        <Plus /> {label}
      </Button>
      <DealDialog open={open} onOpenChange={setOpen} options={options} />
    </>
  )
}

export function DeleteDealDialog({
  deal,
  onOpenChange,
  onDeleted,
}: {
  /** The deal to confirm deleting; null keeps the dialog closed. */
  deal: Pick<DealRecord, "id" | "title"> | null
  onOpenChange: (open: boolean) => void
  onDeleted?: () => void
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function confirm() {
    if (!deal) return
    setPending(true)
    try {
      const result = await deleteDeal({ id: deal.id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Deal deleted.")
      onOpenChange(false)
      if (onDeleted) onDeleted()
      else router.refresh()
    } catch {
      toast.error(NETWORK_ERROR)
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog
      open={deal !== null}
      onOpenChange={(open) => {
        if (!pending) onOpenChange(open)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this deal?</AlertDialogTitle>
          <AlertDialogDescription>
            {deal?.title} and its files will be deleted for everyone. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11 md:h-8" disabled={pending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="h-11 md:h-8" disabled={pending} onClick={confirm}>
            {pending && <Loader2 className="animate-spin" />}
            Delete deal
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
