import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import { Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import { PlatformLogo } from "@/components/shell/platform-logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import {
  BrandControls,
  BrandEmail,
  BrandLink,
  BrandName,
  BrandSignIn,
  BrandStage,
  BrandWindow,
  StrokeBackdrop,
} from "@/features/landing/brand-stage";
import "@/features/landing/landing.css";
import { formatCurrency, formatNumber } from "@/lib/format";
import {
  BILLING_CURRENCY,
  BILLING_PERIOD_DAYS,
  PLANS,
  PLAN_ORDER,
  type Plan,
} from "@/lib/plans";
import { cn } from "@/lib/utils";

// Platform (root domain) landing page. Workspace addresses never reach this
// file: the proxy rewrites them into /sites/[site].

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM";

// Read once when the page is built, not during render: this page is
// prerendered, so the year is refreshed by each deployment.
const year = new Date().getFullYear();

const heading =
  "font-[family-name:var(--font-display)] font-semibold tracking-tight text-balance";
const quietLink =
  "lp-navlink rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

const capabilities = [
  {
    title: "A pipeline people keep up to date",
    body: "Drag a deal from stage to stage. Each move is saved, logged on the deal, and counted in the forecast. Name the stages the way your client talks.",
  },
  {
    title: "Contacts and companies in one place",
    body: "Search by name, email or phone as you type. Add your own fields, bring an existing list in from CSV, and export it again whenever you want.",
  },
  {
    title: "Every call, note and file on the record",
    body: "Log calls, emails and meetings against a contact or deal, attach the quote, and assign the follow-up with a due date.",
  },
  {
    title: "Numbers without a spreadsheet",
    body: "Open pipeline, revenue won, win rate and a per-rep leaderboard, by date range. Each rep sees their own figures; managers see the team.",
  },
  {
    title: "The right access for each person",
    body: "Owners and admins run the workspace. Managers see every deal. Sales reps see only what is assigned to them, unless you choose otherwise.",
  },
  {
    title: "Each client's data kept apart",
    body: "Workspaces are separated inside the database itself, not just in the app. Files are private and opened through links that expire in a minute.",
  },
];

const steps = [
  {
    title: "Create a workspace",
    body: "Pick a name and you are in, with a ready-made pipeline.",
  },
  {
    title: "Make it yours",
    body: "Upload a logo, set your colors, and write your email footer.",
  },
  {
    title: "Invite the team",
    body: "Send invitations by email and choose what each person can see.",
  },
  {
    title: "Point your domain at it",
    body: "Serve it from crm.yourcompany.com so nobody sees our name.",
  },
];

const questions = [
  {
    q: "Will my clients see your name anywhere?",
    a: "No. The sign-in page, the app, the browser tab and the emails carry the workspace's own name, logo and colors. On a custom domain the address is yours as well.",
  },
  {
    q: "How does payment work?",
    a: `You pay for ${BILLING_PERIOD_DAYS} days at a time through Razorpay, by card, UPI or netbanking. Nothing renews or is charged automatically. If a period ends unpaid, the workspace drops to Starter limits and keeps all of its data.`,
  },
  {
    q: "Can one person belong to several workspaces?",
    a: "Yes. One account can be a member of any number of workspaces, with a different role in each.",
  },
  {
    q: "Can I get my data out?",
    a: "Yes. Managers and admins can export contacts to CSV at any time, with the current search and filters applied.",
  },
  {
    q: "What happens when I reach a plan limit?",
    a: "Nothing is deleted or locked. You are told which limit you reached, and you can keep working with what you have until you move to a larger plan.",
  },
];

function planFeatures({ limits }: Plan) {
  const storage =
    limits.storageMb === null
      ? "Unlimited file storage"
      : limits.storageMb >= 1024
        ? `${limits.storageMb / 1024} GB file storage`
        : `${limits.storageMb} MB file storage`;
  return [
    limits.users === null
      ? "Unlimited team members"
      : `${limits.users} team members`,
    limits.contacts === null
      ? "Unlimited contacts"
      : `${formatNumber(limits.contacts)} contacts`,
    storage,
    limits.customDomains === 0
      ? "Your own workspace address"
      : `${limits.customDomains} custom domain${limits.customDomains > 1 ? "s" : ""}`,
  ];
}

export default function PlatformHome() {
  return (
    <BrandStage>
      <div className={display.variable}>
        <header className="lp-header sticky top-0 z-40 border-b border-transparent bg-background/85 backdrop-blur supports-backdrop-filter:bg-background/70">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-4 md:px-6">
            <PlatformLogo />
            <nav
              aria-label="Page"
              className="ml-4 hidden items-center gap-6 md:flex"
            >
              <a href="#product" className={quietLink}>
                Product
              </a>
              <a href="#pricing" className={quietLink}>
                Pricing
              </a>
              <a href="#questions" className={quietLink}>
                Questions
              </a>
            </nav>
            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              <ThemeToggle />
              <Link
                href="/login"
                className="inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9"
              >
                Sign in
              </Link>
              <BrandLink href="/signup" className="hidden sm:inline-flex">
                Create workspace
              </BrandLink>
            </div>
          </div>
        </header>

        <main>
          {/* Hero: the claim on the left, the proof (try it) on the right. */}
          <section className="relative isolate">
            <StrokeBackdrop />
            <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pt-12 pb-20 md:px-6 md:pt-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:gap-14 lg:pt-24 lg:pb-32">
              <div>
                <h1
                  aria-label="A CRM your clients think you built"
                  className={cn(
                    heading,
                    "text-[2.6rem] leading-[1.02] sm:text-6xl lg:text-[4.2rem]",
                  )}
                >
                  {["A CRM your", "clients think", "you built"].map(
                    (line, i) => (
                      <span
                        key={line}
                        aria-hidden
                        className="lp-line"
                        style={{ "--i": i } as CSSProperties}
                      >
                        <span>{line}</span>
                      </span>
                    ),
                  )}
                </h1>
                <div className="lp-after-title">
                  <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground text-pretty">
                    Give every client their own sales workspace under your name,
                    your colors and your domain. We run it. Your brand is the
                    only one they see.
                  </p>
                  <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                    <BrandLink href="/signup" size="lg">
                      Create your workspace
                    </BrandLink>
                    <a href="#pricing" className={cn(quietLink, "text-base")}>
                      See pricing
                    </a>
                  </div>
                  <p className="mt-4 text-sm text-muted-foreground">
                    Free to set up. Pay only when you choose a plan.
                  </p>
                </div>
              </div>

              <div>
                <BrandWindow />
                <div className="lp-after-title mt-5">
                  <BrandControls />
                </div>
              </div>
            </div>
          </section>

          {/* The same brand, on the two other places a client meets it. */}
          <section className="border-y bg-muted/30">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:px-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14 lg:py-20">
              <div>
                <h2
                  className={cn(heading, "text-3xl leading-tight sm:text-4xl")}
                >
                  It follows them to the sign-in page and the inbox
                </h2>
                <p className="mt-4 max-w-sm leading-relaxed text-muted-foreground">
                  White-label usually stops at a logo in the corner. Here the
                  address bar, the sign-in screen and every email we send come
                  from <BrandName />, not from us.
                </p>
              </div>
              <div className="grid gap-6 pb-4 sm:grid-cols-2">
                <BrandSignIn />
                <BrandEmail />
              </div>
            </div>
          </section>

          <section
            id="product"
            className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 md:px-6 lg:py-24"
          >
            <h2
              className={cn(
                heading,
                "max-w-2xl text-3xl leading-tight sm:text-4xl",
              )}
            >
              Underneath the branding, a CRM a sales team will actually open
            </h2>
            <dl className="mt-10 grid gap-x-14 sm:grid-cols-2">
              {capabilities.map((item) => (
                <div key={item.title} className="lp-row border-t py-6">
                  <dt className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight">
                    {item.title}
                  </dt>
                  <dd className="mt-2 max-w-md leading-relaxed text-muted-foreground">
                    {item.body}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="border-y bg-muted/30">
            <div className="mx-auto max-w-6xl px-4 py-16 md:px-6 lg:py-20">
              <h2 className={cn(heading, "text-3xl leading-tight sm:text-4xl")}>
                From nothing to your client&apos;s first deal
              </h2>
              <ol className="relative mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
                <li
                  aria-hidden
                  className="lp-steps-line absolute top-[1.0625rem] right-[calc(25%-2.625rem)] left-[1.125rem] hidden h-0.5 bg-[var(--brand)]/30 lg:block"
                />
                {steps.map((step, index) => (
                  <li key={step.title} className="relative">
                    <span
                      aria-hidden
                      className="flex size-9 items-center justify-center rounded-full bg-[var(--brand)] font-[family-name:var(--font-display)] text-sm font-semibold text-[var(--brand-fg)] transition-colors duration-300"
                    >
                      {index + 1}
                    </span>
                    <h3 className="mt-4 font-semibold">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                      {step.body}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section
            id="pricing"
            className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 md:px-6 lg:py-24"
          >
            <div className="max-w-xl">
              <h2 className={cn(heading, "text-3xl leading-tight sm:text-4xl")}>
                Pay for {BILLING_PERIOD_DAYS} days at a time
              </h2>
              <p className="mt-4 leading-relaxed text-muted-foreground">
                No contract and no automatic renewal. Each payment covers{" "}
                {BILLING_PERIOD_DAYS} days of one workspace. Change plan
                whenever the next period starts.
              </p>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {PLAN_ORDER.map((id) => {
                const plan = PLANS[id];
                const featured = id === "pro";
                return (
                  <div key={id} className="lp-plan flex">
                    <div
                      className={cn(
                        "lp-plan-surface flex flex-1 flex-col rounded-2xl border p-6 sm:p-7",
                        featured ? "border-foreground bg-card" : "bg-card/60",
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold tracking-tight">
                          {plan.name}
                        </h3>
                        {featured && (
                          <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs font-medium text-background">
                            Most teams pick this
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {plan.description}
                      </p>
                      <p className="mt-6 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight tabular-nums">
                        {formatCurrency(plan.priceMonthly, BILLING_CURRENCY)}
                        <span className="font-sans text-sm font-normal tracking-normal text-muted-foreground">
                          {" "}
                          per {BILLING_PERIOD_DAYS} days
                        </span>
                      </p>
                      <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                        {planFeatures(plan).map((feature) => (
                          <li key={feature} className="flex gap-2.5">
                            <Check
                              aria-hidden
                              className="mt-0.5 size-4 shrink-0"
                            />
                            {feature}
                          </li>
                        ))}
                      </ul>
                      {featured ? (
                        <BrandLink href="/signup" className="mt-7 w-full">
                          Start with {plan.name}
                        </BrandLink>
                      ) : (
                        <Link
                          href="/signup"
                          className="mt-7 inline-flex h-11 w-full items-center justify-center rounded-lg border text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9"
                        >
                          Start with {plan.name}
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-5 text-sm text-muted-foreground">
              Prices are per workspace. Every plan includes branding, roles, the
              pipeline, tasks and the dashboard.
            </p>
          </section>

          <section id="questions" className="border-t">
            <div className="mx-auto grid max-w-6xl scroll-mt-20 gap-10 px-4 py-16 md:px-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14 lg:py-20">
              <h2 className={cn(heading, "text-3xl leading-tight sm:text-4xl")}>
                Questions agencies ask first
              </h2>
              <div className="divide-y border-y">
                {questions.map((item) => (
                  <details key={item.q} className="lp-faq group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                      {item.q}
                      <span
                        aria-hidden
                        className="relative size-4 shrink-0 before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-current after:absolute after:inset-y-0 after:left-1/2 after:w-px after:bg-current after:transition-transform group-open:after:scale-y-0"
                      />
                    </summary>
                    <p className="max-w-2xl pb-5 leading-relaxed text-muted-foreground">
                      {item.a}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </section>

          <section className="lp-band relative isolate overflow-hidden bg-[var(--brand)] text-[var(--brand-fg)]">
            <StrokeBackdrop light={false} />
            <div className="relative mx-auto flex max-w-6xl flex-col items-start gap-7 px-4 py-20 md:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-28">
              <h2
                className={cn(
                  heading,
                  "max-w-2xl text-4xl leading-[1.05] sm:text-5xl",
                )}
              >
                <BrandName /> could be live this afternoon
              </h2>
              <Link
                href="/signup"
                className="inline-flex h-12 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-fg)] px-6 text-base font-medium text-[var(--brand)] outline-none transition-shadow duration-300 hover:shadow-[0_16px_32px_-16px_rgb(0_0_0/0.6)] focus-visible:ring-3 focus-visible:ring-[var(--brand-fg)]/60 active:translate-y-px"
              >
                Create your workspace
              </Link>
            </div>
          </section>
        </main>

        <footer className="border-t">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground md:px-6 sm:flex-row sm:items-center sm:justify-between">
            <PlatformLogo />
            <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/login" className={quietLink}>
                Sign in
              </Link>
              <Link href="/signup" className={quietLink}>
                Create workspace
              </Link>
              <a href="#pricing" className={quietLink}>
                Pricing
              </a>
            </nav>
          </div>
          <div className="border-t">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between md:px-6">
              <p>
                © {year} {appName}. All rights reserved.
              </p>
              <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2">
                <Link href="/privacy" className={quietLink}>
                  Privacy Policy
                </Link>
                <Link href="/terms" className={quietLink}>
                  Terms and Conditions
                </Link>
              </nav>
            </div>
          </div>
        </footer>
      </div>
    </BrandStage>
  );
}
