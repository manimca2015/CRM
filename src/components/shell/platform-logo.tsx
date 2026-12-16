import { cn } from "@/lib/utils"

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM"

/**
 * The platform's own logo (symbol + wordmark), for pages that belong to the
 * platform: landing, create workspace, platform sign-in, admin. Workspaces
 * never show it; they carry their own brand (see BrandLogo).
 *
 * Two files, swapped by theme, because the wordmark is dark ink on light
 * surfaces and white on dark ones. Source artwork lives in /brand.
 */
export function PlatformLogo({ className }: { className?: string }) {
  // Static SVGs with a fixed ~4:1 ratio (1026x256); next/image adds nothing for these.
  /* eslint-disable @next/next/no-img-element */
  return (
    <span className={cn("inline-flex h-8 shrink-0 items-center", className)}>
      <img
        src="/brand/aura-crm-logo.svg"
        alt={appName}
        width={128}
        height={32}
        className="h-full w-auto dark:hidden"
      />
      <img
        src="/brand/aura-crm-logo-on-dark.svg"
        alt={appName}
        width={128}
        height={32}
        className="hidden h-full w-auto dark:block"
      />
    </span>
  )
  /* eslint-enable @next/next/no-img-element */
}
