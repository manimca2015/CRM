"use client"

import { Check, Loader2, RefreshCw } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { PlanId } from "@/db/schema"
import { ConfirmDialog } from "@/features/settings/confirm-dialog"
import { Notice, SettingsSection } from "@/features/settings/ui"
import { useAction } from "@/features/settings/use-action"
import { cn } from "@/lib/utils"
import { statusLabel } from "./status"
import {
  cancelSubscriptionAction,
  changePlanAction,
  refreshSubscriptionAction,
  startSubscriptionAction,
  verifySubscriptionPaymentAction,
  type CheckoutDetails,
} from "./actions"

export type PlanCard = {
  id: PlanId
  name: string
  priceMonthly: number
  description: string
  features: string[]
  /** A Razorpay plan id is configured for this plan. */
  purchasable: boolean
}

type CheckoutResponse = {
  razorpay_payment_id: string
  razorpay_subscription_id: string
  razorpay_signature: string
}

type RazorpayCheckout = new (options: {
  key: string
  subscription_id: string
  name: string
  description: string
  prefill: { name: string; email: string }
  theme?: { color: string }
  handler: (response: CheckoutResponse) => void
  modal: { ondismiss: () => void }
}) => { open: () => void; on: (event: string, handler: () => void) => void }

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

export function BillingPlans({
  plans,
  currentPlan,
  configured,
  webhookConfigured,
  refreshable,
  subscribed,
  cancellable,
  periodEnd,
}: {
  plans: PlanCard[]
  currentPlan: PlanId
  /** Razorpay keys are set on the server. */
  configured: boolean
  /** The Razorpay webhook secret is set, so changes at Razorpay sync on their own. */
  webhookConfigured: boolean
  /** A subscription id is stored, so its status can be re-read from Razorpay. */
  refreshable: boolean
  /** The workspace has a Razorpay subscription that has not ended. */
  subscribed: boolean
  cancellable: boolean
  /** End of the current paid period, already formatted. */
  periodEnd: string | null
}) {
  const [checkingOut, setCheckingOut] = useState<PlanId | null>(null)
  const [changing, setChanging] = useState<PlanCard | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const { run, pendingKey } = useAction()
  const busy = pendingKey !== null || checkingOut !== null

  async function openCheckout(details: CheckoutDetails, plan: PlanId) {
    const Razorpay = await loadCheckout()
    if (!Razorpay) {
      setCheckingOut(null)
      toast.error("Razorpay Checkout could not be loaded. Check your connection or ad blocker and try again.")
      return
    }
    const checkout = new Razorpay({
      key: details.keyId,
      subscription_id: details.subscriptionId,
      name: details.name,
      description: details.description,
      prefill: details.prefill,
      ...(details.color ? { theme: { color: details.color } } : {}),
      handler: (response) => {
        run(
          () => verifySubscriptionPaymentAction(response),
          {
            success: ({ status }) => `Payment confirmed. Your subscription is ${statusLabel(status).toLowerCase()}.`,
            transportError:
              "Your payment went through, but we could not confirm it from this page. Do not pay again; reload and use Refresh status.",
          },
          `verify:${plan}`
        )
        setCheckingOut(null)
      },
      modal: { ondismiss: () => setCheckingOut(null) },
    })
    checkout.open()
  }

  function subscribe(plan: PlanCard) {
    setCheckingOut(plan.id)
    run(
      async () => {
        const result = await startSubscriptionAction({ plan: plan.id })
        if (!result.ok) setCheckingOut(null)
        return result
      },
      { onSuccess: (details) => void openCheckout(details, plan.id) },
      `start:${plan.id}`
    )
  }

  return (
    <SettingsSection
      title="Plans"
      description="Prices are indicative monthly amounts in USD. The exact amount, currency and taxes are the ones shown by Razorpay at checkout."
    >
      {!configured && (
        <Notice title="Online billing is not set up" className="mb-4">
          Razorpay is not configured on this platform, so plans cannot be purchased or changed
          here yet. Contact the platform operator to change your plan.
        </Notice>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const current = plan.id === currentPlan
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
                ${plan.priceMonthly}
                <span className="text-sm font-normal text-muted-foreground"> / month</span>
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
                  {current && subscribed ? (
                    <p className="text-sm text-muted-foreground">You are subscribed to this plan.</p>
                  ) : !plan.purchasable ? (
                    <Button variant="outline" className="h-11 w-full md:h-9" disabled>
                      Plan not set up
                    </Button>
                  ) : (
                    <Button
                      variant={current ? "outline" : "default"}
                      className="h-11 w-full md:h-9"
                      disabled={busy}
                      onClick={() => (subscribed ? setChanging(plan) : subscribe(plan))}
                    >
                      {working && <Loader2 className="animate-spin" />}
                      {subscribed ? `Switch to ${plan.name}` : `Subscribe to ${plan.name}`}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {configured && !webhookConfigured && (
        <Notice title="Automatic sync is not set up" className="mt-4">
          The Razorpay webhook is not configured on this platform yet. Subscribing works, but
          renewals, failed payments and cancellations made at Razorpay do not show here on their
          own: use Refresh status to update this page.
        </Notice>
      )}

      {configured && refreshable && (
        <div className="mt-4">
          <Button
            variant="outline"
            className="h-11 w-full sm:w-auto md:h-9"
            disabled={busy}
            onClick={() =>
              run(
                () => refreshSubscriptionAction(),
                { success: ({ status }) => `Status refreshed: ${statusLabel(status)}.` },
                "refresh"
              )
            }
          >
            {pendingKey === "refresh" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Refresh status
          </Button>
        </div>
      )}

      {configured && cancellable && (
        <div className="mt-6 flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Cancelling stops future charges. There is no separate billing portal: to change your
            payment method, cancel and subscribe again.
          </p>
          <Button
            variant="ghost"
            className="h-11 shrink-0 text-destructive hover:text-destructive md:h-9"
            disabled={busy}
            onClick={() => setCancelling(true)}
          >
            Cancel subscription
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={changing !== null}
        onOpenChange={(open) => !open && setChanging(null)}
        destructive={false}
        title={`Switch to ${changing?.name ?? ""}?`}
        description="The plan changes right away on your existing subscription, and Razorpay charges or credits the difference according to the plan's terms. Limits for members, contacts and storage change with it. If you are over the new plan's limits you keep your data, but cannot add more."
        confirmLabel="Switch plan"
        pending={pendingKey?.startsWith("change:")}
        onConfirm={() =>
          changing &&
          run(
            () => changePlanAction({ plan: changing.id }),
            {
              success: ({ changed }) =>
                changed
                  ? `You are now on ${changing.name}.`
                  : `Razorpay accepted the change to ${changing.name}. Use Refresh status if it does not show here shortly.`,
              onSuccess: () => setChanging(null),
            },
            `change:${changing.id}`
          )
        }
      />

      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="Cancel the subscription?"
        description={
          periodEnd
            ? `You keep your current plan until ${periodEnd} and are not charged again. After that the workspace moves to the Starter plan: your data stays, but you cannot add members, contacts or files beyond Starter limits, and a custom domain can no longer be changed.`
            : "The subscription ends now and you are not charged again. The workspace moves to the Starter plan: your data stays, but you cannot add members, contacts or files beyond Starter limits."
        }
        confirmLabel="Cancel subscription"
        pending={pendingKey === "cancel"}
        onConfirm={() =>
          run(
            () => cancelSubscriptionAction(),
            {
              success: ({ atCycleEnd }) =>
                atCycleEnd
                  ? "Subscription cancelled. Your plan stays active until the end of the paid period."
                  : "Subscription cancelled. The workspace is now on the Starter plan.",
              onSuccess: () => setCancelling(false),
            },
            "cancel"
          )
        }
      />
    </SettingsSection>
  )
}
