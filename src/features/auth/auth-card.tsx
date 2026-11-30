import type { ReactNode } from "react"
import { BrandLogo } from "@/components/shell/brand-logo"

/** Centered card for sign-in style pages, carrying the tenant's own branding. */
export function AuthCard({
  brandName,
  logoUrl,
  title,
  description,
  children,
  footer,
}: {
  brandName: string
  logoUrl?: string | null
  title: string
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center bg-muted/40 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <BrandLogo name={brandName} logoUrl={logoUrl} className="h-10" />
        </div>
        <div className="rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description && (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          )}
          <div className="mt-6">{children}</div>
        </div>
        {footer && (
          <div className="mt-4 text-center text-sm text-muted-foreground">{footer}</div>
        )}
      </div>
    </main>
  )
}

export function AuthCardSkeleton() {
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center bg-muted/40 px-4" aria-busy="true">
      <div className="h-96 w-full max-w-sm animate-pulse rounded-xl border bg-card" />
    </main>
  )
}
