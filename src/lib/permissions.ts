// Role-based access control. Pure, so it is shared by server checks and by the
// UI (to hide what a role cannot do). The UI check is cosmetic; the server
// check (requirePermission / tenantAction) and RLS are what enforce it.

export const ROLES = ["owner", "admin", "manager", "rep"] as const
export type MemberRole = (typeof ROLES)[number]

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  rep: "Sales rep",
}

export type Permission =
  /** White-label branding, pipeline stages, custom fields, domains. */
  | "settings.manage"
  | "billing.manage"
  /** Invite, change roles, remove members. */
  | "members.manage"
  /** See every contact/deal in the tenant, not just owned ones. */
  | "records.viewAll"
  /** Set or change the owner of a contact/deal, assign tasks to others. */
  | "records.assign"
  | "records.delete"
  | "records.import"
  | "records.export"
  | "analytics.viewTeam"
  /** Open the Data quality page and run bulk AI tagging/enrichment. */
  | "records.cleanup"
  /** Merge duplicate contacts and dismiss duplicate pairs. */
  | "records.merge"

const RANK: Record<MemberRole, number> = { rep: 0, manager: 1, admin: 2, owner: 3 }

const MIN_ROLE: Record<Permission, MemberRole> = {
  "settings.manage": "admin",
  "billing.manage": "admin",
  "members.manage": "admin",
  "records.viewAll": "manager",
  "records.assign": "manager",
  "records.delete": "manager",
  "records.import": "manager",
  "records.export": "manager",
  "analytics.viewTeam": "manager",
  "records.cleanup": "manager",
  "records.merge": "admin",
}

export function hasRole(role: MemberRole, atLeast: MemberRole) {
  return RANK[role] >= RANK[atLeast]
}

export function can(role: MemberRole, permission: Permission) {
  return hasRole(role, MIN_ROLE[permission])
}

/**
 * Visibility scope bound into the database session for RLS. Reps are limited
 * to their own records unless the tenant opted into `repVisibility: "all"`.
 */
export function recordScope(
  role: MemberRole,
  repVisibility: "own" | "all" | undefined
): "all" | "own" {
  if (can(role, "records.viewAll")) return "all"
  return repVisibility === "all" ? "all" : "own"
}

/** Roles `actor` may grant or revoke. Only an owner can create/alter owners and admins. */
export function assignableRoles(actor: MemberRole): MemberRole[] {
  if (actor === "owner") return ["owner", "admin", "manager", "rep"]
  if (actor === "admin") return ["manager", "rep"]
  return []
}

export function canManageMember(actor: MemberRole, target: MemberRole) {
  return assignableRoles(actor).includes(target)
}
