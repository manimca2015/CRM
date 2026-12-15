"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useWorkspace } from "@/components/workspace-provider"
import { cn } from "@/lib/utils"

export const SETTINGS_TABS = [
  { href: "/settings", label: "General" },
  { href: "/settings/branding", label: "Branding" },
  { href: "/settings/pipeline", label: "Pipeline" },
  { href: "/settings/fields", label: "Custom fields" },
  { href: "/settings/tags", label: "Tags" },
  { href: "/settings/team", label: "Team" },
  { href: "/settings/domain", label: "Domain" },
  { href: "/settings/billing", label: "Billing" },
]

const tabClass =
  "inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-10"

/** Settings sections: a tab row that scrolls sideways on narrow screens. */
export function SettingsNav() {
  const pathname = usePathname()
  const { can } = useWorkspace()
  // Members without access get a not-found page; don't frame it with tabs.
  if (!can("settings.manage")) return null
  return (
    <nav
      aria-label="Settings"
      className="-mx-4 mb-6 flex overflow-x-auto border-b px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {SETTINGS_TABS.map((tab) => {
        const active =
          tab.href === "/settings" ? pathname === "/settings" : pathname.startsWith(tab.href)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              tabClass,
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** Same row without reading the URL, shown until the real nav hydrates. */
export function SettingsNavFallback() {
  return (
    <div
      aria-hidden
      className="-mx-4 mb-6 flex overflow-hidden border-b px-4 md:mx-0 md:px-0"
    >
      {SETTINGS_TABS.map((tab) => (
        <span key={tab.href} className={cn(tabClass, "border-transparent text-muted-foreground")}>
          {tab.label}
        </span>
      ))}
    </div>
  )
}
