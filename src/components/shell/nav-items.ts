import {
  Building2,
  CheckSquare,
  KanbanSquare,
  LayoutDashboard,
  Settings,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from "lucide-react"
import type { Permission } from "@/lib/permissions"

export type NavItem = {
  href: string
  label: string
  icon: LucideIcon
  /** Hidden unless the member has this permission. */
  permission?: Permission
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/contacts", label: "Contacts", icon: UsersRound },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/deals", label: "Deals", icon: KanbanSquare },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/data-quality", label: "Data quality", icon: Sparkles, permission: "records.cleanup" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings.manage" },
]
