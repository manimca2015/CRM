"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { useWorkspace } from "@/components/workspace-provider"
import { NAV_ITEMS } from "./nav-items"

/** Primary navigation. Used in the desktop sidebar and the mobile drawer. */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()
  const { can } = useWorkspace()

  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV_ITEMS.filter((item) => !item.permission || can(item.permission)).map(
        (item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`)
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                // 44px tall: comfortable tap target on touch screens.
                "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 md:min-h-9",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
              )}
            >
              <item.icon className="size-4 shrink-0" aria-hidden />
              {item.label}
            </Link>
          )
        }
      )}
    </nav>
  )
}

/** Same list without reading the URL, shown while the real nav streams in. */
export function SidebarNavFallback() {
  return (
    <div className="flex flex-col gap-1" aria-hidden>
      {NAV_ITEMS.slice(0, 5).map((item) => (
        <div
          key={item.href}
          className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-foreground/70 md:min-h-9"
        >
          <item.icon className="size-4 shrink-0" />
          {item.label}
        </div>
      ))}
    </div>
  )
}
