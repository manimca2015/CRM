import { Globe, KanbanSquare, Palette, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { BrandLogo } from "@/components/shell/brand-logo"
import { ThemeToggle } from "@/components/shell/theme-toggle"
import { Button } from "@/components/ui/button"
import { formatCurrency } from "@/lib/format"
import { BILLING_CURRENCY, BILLING_PERIOD_DAYS, PLANS, PLAN_ORDER } from "@/lib/plans"

// Platform (root domain) landing page. Tenant hosts never reach this file:
// the proxy rewrites them into /sites/[site].

const appName = process.env.NEXT_PUBLIC_APP_NAME || "CRM"

const features = [
  {
    icon: Palette,
    title: "Your brand, not ours",
    body: "Logo, colors, login page and emails all carry your identity.",
  },
  {
    icon: Globe,
    title: "Your own domain",
    body: "Start on a subdomain, then point crm.yourcompany.com at it.",
  },
  {
    icon: KanbanSquare,
    title: "Pipeline your team will use",
    body: "Drag-and-drop deals, contacts, companies, tasks and a live dashboard.",
  },
  {
    icon: ShieldCheck,
    title: "Isolated by design",
    body: "Every workspace is separated at the database level, with role-based access.",
  },
]

export default function PlatformHome() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 md:px-6">
        <BrandLogo name={appName} />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button
            variant="ghost"
            className="h-11 md:h-9"
            nativeButton={false}
            render={<Link href="/login" />}
          >
            Sign in
          </Button>
          <Button className="h-11 md:h-9" nativeButton={false} render={<Link href="/signup" />}>
            Create workspace
          </Button>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-3xl px-4 pt-16 pb-12 text-center md:pt-24">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
            A CRM your clients think you built
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground text-pretty">
            Launch a white-label CRM on your own domain. Manage contacts, deals and your team in
            one place, under your brand.
          </p>
          <div className="mt-8 flex justify-center">
            <Button size="lg" className="h-12 px-6 text-base" nativeButton={false} render={<Link href="/signup" />}>
              Create your workspace
            </Button>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-2 md:px-6 lg:grid-cols-4">
          {features.map((feature) => (
            <div key={feature.title} className="rounded-xl border bg-card p-5">
              <feature.icon className="size-5 text-primary" aria-hidden />
              <h2 className="mt-3 font-medium">{feature.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{feature.body}</p>
            </div>
          ))}
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-24 md:px-6">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Plans</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {PLAN_ORDER.map((id) => {
              const plan = PLANS[id]
              const { limits } = plan
              return (
                <div key={id} className="flex flex-col rounded-xl border bg-card p-6">
                  <h3 className="font-medium">{plan.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
                  <p className="mt-4 text-3xl font-semibold tabular-nums">
                    {formatCurrency(plan.priceMonthly, BILLING_CURRENCY)}
                    <span className="text-sm font-normal text-muted-foreground">
                      {" "}
                      / {BILLING_PERIOD_DAYS} days
                    </span>
                  </p>
                  <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">
                    <li>{limits.users === null ? "Unlimited" : limits.users} team members</li>
                    <li>
                      {limits.contacts === null ? "Unlimited" : limits.contacts.toLocaleString("en-US")}{" "}
                      contacts
                    </li>
                    <li>
                      {limits.storageMb && limits.storageMb >= 1024
                        ? `${limits.storageMb / 1024} GB`
                        : `${limits.storageMb} MB`}{" "}
                      file storage
                    </li>
                    <li>
                      {limits.customDomains === 0
                        ? "Subdomain only"
                        : `${limits.customDomains} custom domain${limits.customDomains > 1 ? "s" : ""}`}
                    </li>
                  </ul>
                </div>
              )
            })}
          </div>
        </section>
      </main>
    </div>
  )
}
