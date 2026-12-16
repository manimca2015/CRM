import Link from "next/link"
import type { ReactNode } from "react"
import { PlatformLogo } from "@/components/shell/platform-logo"
import { ThemeToggle } from "@/components/shell/theme-toggle"

// Shared frame and facts for the platform's legal pages (privacy, terms).

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM"

/**
 * Who the documents are from. Set these before going live:
 *   NEXT_PUBLIC_LEGAL_ENTITY  the registered business that operates the service
 *   NEXT_PUBLIC_LEGAL_EMAIL   where privacy and legal requests are sent
 * Until they are set, the pages say so in brackets rather than inventing them.
 */
export const legal = {
  appName,
  entity: process.env.NEXT_PUBLIC_LEGAL_ENTITY || `[legal name of the business operating ${appName}]`,
  email: process.env.NEXT_PUBLIC_LEGAL_EMAIL || null,
  /** Shown as "Last updated". Change it whenever the text changes. */
  updated: "5 December 2026",
}

export function LegalContact() {
  return legal.email ? (
    <a href={`mailto:${legal.email}`} className="font-medium text-foreground underline underline-offset-4">
      {legal.email}
    </a>
  ) : (
    <span>[contact email address]</span>
  )
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-4 leading-relaxed text-muted-foreground [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  )
}

const footerLink =
  "rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"

export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string
  intro: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 md:px-6">
          <Link
            href="/"
            aria-label={`${appName} home`}
            className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <PlatformLogo />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[70ch] flex-1 px-4 py-12 md:py-16">
        <h1 className="text-4xl font-semibold tracking-tight text-balance">{title}</h1>
        <p className="mt-3 text-sm text-muted-foreground">Last updated {legal.updated}</p>
        <div className="mt-6 space-y-4 text-lg leading-relaxed text-muted-foreground">{intro}</div>
        {children}
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground md:px-6">
          <p>
            © {legal.updated.slice(-4)} {appName}. All rights reserved.
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/" className={footerLink}>
              Home
            </Link>
            <Link href="/privacy" className={footerLink}>
              Privacy Policy
            </Link>
            <Link href="/terms" className={footerLink}>
              Terms and Conditions
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
