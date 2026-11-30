import type { MemberRole } from "@/lib/permissions"

/**
 * Whether changing member `memberId` to `nextRole` (null = removing them)
 * would leave the workspace without an owner.
 */
export function leavesWithoutOwner(
  members: ReadonlyArray<{ id: string; role: MemberRole }>,
  memberId: string,
  nextRole: MemberRole | null
) {
  const target = members.find((member) => member.id === memberId)
  if (!target || target.role !== "owner" || nextRole === "owner") return false
  return !members.some((member) => member.id !== memberId && member.role === "owner")
}
