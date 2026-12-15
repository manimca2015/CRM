"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { CustomFieldDef } from "@/db/schema"
import { can as roleCan, type MemberRole, type Permission } from "@/lib/permissions"

// What Client Components may know about the signed-in member and workspace.
// Deliberately narrow: no subscription ids, no other members.
export type Workspace = {
  tenant: {
    id: string
    name: string
    slug: string
    logoUrl: string | null
    /** AI is configured on the server and not switched off for this company. */
    aiAvailable: boolean
    /** ISO country used to clean phone numbers on import. */
    importCountry: string
    customFields: { contact: CustomFieldDef[]; company: CustomFieldDef[] }
  }
  user: { id: string; name: string; email: string; image: string | null }
  role: MemberRole
  /** "own": this member only sees records they own. */
  scope: "all" | "own"
}

const WorkspaceContext = createContext<Workspace | null>(null)

export function WorkspaceProvider({
  value,
  children,
}: {
  value: Workspace
  children: ReactNode
}) {
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>
}

/**
 * Current member + workspace, for Client Components inside the app shell.
 * `can()` only decides what to show; the server re-checks every action.
 */
export function useWorkspace() {
  const workspace = useContext(WorkspaceContext)
  if (!workspace) {
    throw new Error("useWorkspace must be used inside the app shell.")
  }
  return {
    ...workspace,
    can: (permission: Permission) => roleCan(workspace.role, permission),
  }
}
