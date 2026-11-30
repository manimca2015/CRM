"use client"

import { Loader2 } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { PlanId } from "@/db/schema"
import {
  SUBSCRIPTION_STATUSES,
  statusLabel,
  type SubscriptionStatus,
} from "@/features/billing/status"
import { FormError } from "@/features/settings/ui"
import { useAction } from "@/features/settings/use-action"
import { PLANS, PLAN_ORDER } from "@/lib/plans"
import { updateTenantPlanAction } from "./actions"

const PLAN_ITEMS = PLAN_ORDER.map((id) => ({ value: id, label: PLANS[id].name }))
const STATUS_ITEMS = SUBSCRIPTION_STATUSES.map((status) => ({
  value: status,
  label: statusLabel(status),
}))

const isKnownStatus = (status: string | undefined): status is SubscriptionStatus =>
  (SUBSCRIPTION_STATUSES as readonly string[]).includes(status ?? "")

/** "Change plan" button and its dialog for one workspace. */
export function TenantPlanDialog({
  tenantId,
  tenantName,
  plan: initialPlan,
  status: initialStatus,
  hasSubscription,
}: {
  tenantId: string
  tenantName: string
  plan: PlanId
  status: string | undefined
  /** The workspace has a paid period on record; saving here replaces it. */
  hasSubscription: boolean
}) {
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState<PlanId>(initialPlan)
  const [status, setStatus] = useState<SubscriptionStatus>(
    isKnownStatus(initialStatus) ? initialStatus : "active"
  )
  const { run, pending, error, clearErrors } = useAction()

  function onOpenChange(next: boolean) {
    if (pending) return
    if (next) {
      // Start from the saved values each time the dialog opens.
      setPlan(initialPlan)
      setStatus(isKnownStatus(initialStatus) ? initialStatus : "active")
      clearErrors()
    }
    setOpen(next)
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    run(() => updateTenantPlanAction({ tenantId, plan, status }), {
      success: `${tenantName} is now on ${PLANS[plan].name} (${statusLabel(status)}).`,
      inline: true,
      onSuccess: () => setOpen(false),
    })
  }

  return (
    <>
      <Button
        variant="outline"
        className="h-11 w-full md:h-8 md:w-auto"
        aria-label={`Change plan for ${tenantName}`}
        onClick={() => onOpenChange(true)}
      >
        Change plan
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change plan for {tenantName}</DialogTitle>
            <DialogDescription>
              Takes effect immediately and changes the workspace&apos;s limits. This does not
              charge or refund anything in Razorpay. A plan set here has no end date.
              {hasSubscription &&
                " This workspace has a paid period on record: saving replaces it, and its next payment will overwrite what you set here."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor={`plan-${tenantId}`}>Plan</Label>
              <Select
                items={PLAN_ITEMS}
                value={plan}
                onValueChange={(value) => value && setPlan(value as PlanId)}
              >
                <SelectTrigger id={`plan-${tenantId}`} className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PLAN_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value} className="min-h-11 md:min-h-8">
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`status-${tenantId}`}>Status</Label>
              <Select
                items={STATUS_ITEMS}
                value={status}
                onValueChange={(value) => value && setStatus(value as SubscriptionStatus)}
              >
                <SelectTrigger id={`status-${tenantId}`} className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value} className="min-h-11 md:min-h-8">
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <FormError message={error} />

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-11 md:h-9"
                disabled={pending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="h-11 md:h-9" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
