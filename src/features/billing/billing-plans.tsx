"use client"

import { Check, Loader2, RefreshCw } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { PlanId } from "@/db/schema"
import { Notice, SettingsSection } from "@/features/settings/ui"
import { useAction } from "@/features/settings/use-action"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  checkPendingPaymentAction,
  startPlanPaymentAction,
  verifyPlanPaymentAction,
  type CheckoutDetails,
} from "./actions"

export type PlanCard = {
  id: PlanId
  name: string
  /** Already formatted, e.g. "₹6,499". */
  price: string
  description: string
  features: string[]
}

type CheckoutResponse = {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

type RazorpayCheckout = new (options: {
  key: string
  order_id: string
  amount: number
  currency: string
  name: string
  description: string
  prefill: { name: string; email: string }
  theme?: { color: string }
  handler: (response: CheckoutResponse) => void
  modal: { ondismiss: () => void }
}) => { open: () => void }

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js"

/** Loads Razorpay Checkout once, on demand. Resolves to its constructor, or null. */
function loadCheckout(): Promise<RazorpayCheckout | null> {
  const get = () => (window as unknown as { Razorpay?: RazorpayCheckout }).Razorpay ?? null
  if (get()) return Promise.resolve(get())
  return new Promise((resolve) => {
    const script = document.createElement("script")
    script.src = CHECKOUT_SRC
    script.async = true
    script.onload = () => resolve(get())
    script.onerror = () => {
      script.remove()
      resolve(null)
    }
    document.head.appendChild(script)
  })
}

const activeUntil = (planName: string, periodEnd: string | null) =>
  periodEnd ? `${planName} is active until ${formatDate(periodEnd)}.` : `${planName} is active.`

export function BillingPlans({
  plans,
  currentPlan,
  paidPlan,
  periodDays,
  configured,
  hasPendingPayment,
}: {
  plans: PlanCard[]
  /** The plan whose limits apply now. */
  currentPlan: PlanId
  /** The plan with an unexpired paid period, if any: paying for it again extends it. */
  paidPlan: PlanId | null
  periodDays: number
  /** Razorpay keys are set on the server. */
  configured: boolean
  /** A payment was started and has not been confirmed yet. */
  hasPendingPayment: boolean
}) {
  const [checkingOut, setCheckingOut] = useState<PlanId | null>(null)
  const { run, pendingKey } = useAction()
  const busy = pendingKey !== null || checkingOut !== null

  async function openCheckout(details: CheckoutDetails, plan: PlanCard) {
    const Razorpay = await loadCheckout()
    if (!Razorpay) {
      setCheckingOut(null)
      toast.error("Razorpay Checkout could not be loaded. Check your connection or ad blocker and try again.")
      return
    }
    const checkout = new Razorpay({
      key: details.keyId,
      order_id: details.orderId,
      amount: details.amount,
      currency: details.currency,
      name: details.name,
      description: details.description,
      prefill: details.prefill,
      ...(details.color ? { theme: { color: details.color } } : {}),
      handler: (response) => {
        run(
          () => verifyPlanPaymentAction(response),
          {
            success: ({ periodEnd }) => `Payment confirmed. ${activeUntil(plan.name, periodEnd)}`,
            transportError:
              "Your payment went through, but we could not confirm it from this page. Do not pay again; reload and use Check payment.",
          },
          `verify:${plan.id}`
        )
        setCheckingOut(null)
      },
      modal: { ondismiss: () => setCheckingOut(null) },
    })
    checkout.open()
  }

  function pay(plan: PlanCard) {
    setCheckingOut(plan.id)
    run(
      async () => {
        const result = await startPlanPaymentAction({ plan: plan.id })
        if (!result.ok) setCheckingOut(null)
        return result
      },
      { onSuccess: (details) => void openCheckout(details, plan) },
      `start:${plan.id}`
    )
  }

  return (
    <SettingsSection
      title="Plans"
      description={`Each payment covers ${periodDays} days. Nothing renews or is charged automatically: pay again before the period ends to keep your plan.`}
    >
      {!configured && (
        <Notice title="Online billing is not set up" className="mb-4">
          Razorpay is not configured on this platform, so plans cannot be purchased here yet.
          Contact the platform operator to change your plan.
        </Notice>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const current = plan.id === currentPlan
          const renewing = plan.id === paidPlan
          const working = pendingKey?.endsWith(`:${plan.id}`) || checkingOut === plan.id
          return (
            <div
              key={plan.id}
              className={cn(
                "flex flex-col rounded-xl border p-5",
                current && "border-primary ring-1 ring-primary"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{plan.name}</h3>
                {current && <Badge>Current plan</Badge>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
              <p className="mt-4 text-3xl font-semibold tabular-nums">
                {plan.price}
                <span className="text-sm font-normal text-muted-foreground"> / {periodDays} days</span>
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                    {feature}
                  </li>
                ))}
              </ul>

              {configured && (
                <div className="mt-5">
                  <Button
                    variant={renewing ? "outline" : "default"}
                    className="h-11 w-full md:h-9"
                    disabled={busy}
                    onClick={() => pay(plan)}
                  >
                    {working && <Loader2 className="animate-spin" />}
                    {renewing ? `Add ${periodDays} days` : `Pay ${plan.price}`}
                  </Button>
                  {paidPlan && !renewing && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Starts a new {periodDays}-day period today. Days left on your current plan
                      are not carried over.
                    </p>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {configured && hasPendingPayment && (
        <div className="mt-4 flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            A payment was started but not confirmed here. If you paid and your plan has not
            changed, check it. If you did not pay, you can ignore this.
          </p>
          <Button
            variant="outline"
            className="h-11 shrink-0 md:h-9"
            disabled={busy}
            onClick={() =>
              run(
                () => checkPendingPaymentAction(),
                {
                  success: (result) =>
                    result.paid
                      ? `Payment found. ${activeUntil(plans.find((p) => p.id === result.plan)?.name ?? "Your plan", result.periodEnd)}`
                      : null,
                  onSuccess: (result) => {
                    if (!result.paid) toast.info("Razorpay has no completed payment for it yet.")
                  },
                },
                "check"
              )
            }
          >
            {pendingKey === "check" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Check payment
          </Button>
        </div>
      )}
    </SettingsSection>
  )
}
