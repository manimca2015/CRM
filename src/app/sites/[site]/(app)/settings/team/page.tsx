import type { Metadata } from "next"
import { Suspense } from "react"
import { SettingsSkeleton } from "@/features/settings/ui"
import { listTeam } from "@/features/team/queries"
import { TeamManager } from "@/features/team/team-manager"
import { requirePermission } from "@/lib/context"
import { emailConfigured } from "@/lib/email"
import { formatDate } from "@/lib/format"
import { assignableRoles } from "@/lib/permissions"
import { getPlan } from "@/lib/plans"

export const metadata: Metadata = { title: "Team" }

export default function TeamSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <Team />
    </Suspense>
  )
}

async function Team() {
  const ctx = await requirePermission("members.manage")
  const { members, invites } = await listTeam(ctx)
  const now = new Date()
  const plan = getPlan(ctx.tenant.subscription)
  const live = invites.filter((invite) => invite.expiresAt > now)

  // Dates are formatted here so server and browser time zones cannot disagree.
  return (
    <TeamManager
      members={members.map((member) => ({
        id: member.id,
        userId: member.userId,
        name: member.name,
        email: member.email,
        role: member.role,
        joined: formatDate(member.joinedAt),
      }))}
      invites={invites.map((invite) => ({
        id: invite.id,
        email: invite.email,
        role: invite.role,
        expires: formatDate(invite.expiresAt),
        expired: invite.expiresAt <= now,
      }))}
      currentUserId={ctx.user.id}
      actorRole={ctx.role}
      assignable={assignableRoles(ctx.role)}
      seats={{ used: members.length + live.length, limit: plan.limits.users, planName: plan.name }}
      emailConfigured={emailConfigured()}
    />
  )
}
