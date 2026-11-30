"use client"

import { Check, Copy, Loader2, MailPlus, RefreshCw, Trash2, UserMinus, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useLayoutEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ConfirmDialog } from "@/features/settings/confirm-dialog"
import { FieldError, FormError, Notice, SettingsSection } from "@/features/settings/ui"
import { useAction } from "@/features/settings/use-action"
import { ROLE_LABELS, canManageMember, type MemberRole } from "@/lib/permissions"
import {
  changeMemberRoleAction,
  inviteMemberAction,
  removeMemberAction,
  resendInviteAction,
  revokeInviteAction,
  type InviteDelivery,
} from "./actions"

export type MemberView = {
  id: string
  userId: string
  name: string
  email: string
  role: MemberRole
  joined: string
}

export type InviteView = {
  id: string
  email: string
  role: MemberRole
  expires: string
  expired: boolean
}

const ROLE_HELP: Record<MemberRole, string> = {
  owner: "Full control, including other owners and admins.",
  admin: "Manages settings, billing and the team (managers and sales reps).",
  manager: "Sees every record and the team dashboard; can assign, import and export.",
  rep: "Works their own contacts and deals.",
}

const roleItems = (roles: MemberRole[]) => roles.map((role) => ({ value: role, label: ROLE_LABELS[role] }))

function RoleSelect({
  id,
  label,
  roles,
  value,
  disabled,
  onChange,
}: {
  id?: string
  label?: string
  roles: MemberRole[]
  value: MemberRole
  disabled?: boolean
  onChange: (role: MemberRole) => void
}) {
  // The current role is always listed, even if this actor could not grant it.
  const items = roleItems(roles.includes(value) ? roles : [value, ...roles])
  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => next && next !== value && onChange(next as MemberRole)}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className="w-full data-[size=default]:h-11 md:data-[size=default]:h-9"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} className="min-h-11 md:min-h-8">
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** A link that could not be emailed, shown once for the admin to copy. */
function InviteLink({ delivery, email, onDismiss }: { delivery: InviteDelivery; email: string; onDismiss: () => void }) {
  const [copied, setCopied] = useState(false)
  if (!delivery.inviteUrl) return null
  const url = delivery.inviteUrl

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success("Invitation link copied.")
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.")
    }
  }

  return (
    <Notice tone="warning" title={`Invitation for ${email} was not emailed`}>
      <p>{delivery.notice}</p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Input
          readOnly
          value={url}
          aria-label="Invitation link"
          onFocus={(e) => e.target.select()}
          className="h-11 font-mono text-xs text-foreground md:h-9"
        />
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11 flex-1 md:h-9" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            Copy link
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 md:size-9"
            aria-label="Hide invitation link"
            onClick={onDismiss}
          >
            <X />
          </Button>
        </div>
      </div>
      <p className="mt-2 text-xs">
        This link is shown only once. Anyone who has it can join as {email}, so share it privately.
        If you lose it, use Resend to create a new one.
      </p>
    </Notice>
  )
}

export function TeamManager({
  members,
  invites,
  currentUserId,
  actorRole,
  assignable,
  seats,
  emailConfigured,
}: {
  members: MemberView[]
  invites: InviteView[]
  currentUserId: string
  actorRole: MemberRole
  /** Roles the signed-in member may grant. */
  assignable: MemberRole[]
  seats: { used: number; limit: number | null; planName: string }
  emailConfigured: boolean
}) {
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<MemberRole>(assignable.includes("rep") ? "rep" : assignable[0])
  const [shown, setShown] = useState<{ delivery: InviteDelivery; email: string } | null>(null)
  const [removing, setRemoving] = useState<MemberView | null>(null)
  const [revoking, setRevoking] = useState<InviteView | null>(null)
  const router = useRouter()
  const invite = useAction()
  const rows = useAction()

  // The app keeps this page's state when you navigate away; an invitation
  // link must not still be sitting here when you come back.
  useLayoutEffect(() => () => setShown(null), [])

  const seatsFull = seats.limit !== null && seats.used >= seats.limit

  function delivered(delivery: InviteDelivery, to: string) {
    if (delivery.emailed) {
      setShown(null)
      toast.success(`Invitation sent to ${to}.`)
    } else {
      setShown({ delivery, email: to })
      toast.warning(`Invitation created for ${to}, but not emailed.`)
    }
  }

  function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const to = email.trim()
    invite.run(() => inviteMemberAction({ email: to, role }), {
      inline: true,
      onSuccess: (delivery) => {
        setEmail("")
        delivered(delivery, to)
      },
    })
  }

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Invite a teammate"
        description={
          seats.limit === null
            ? `${seats.used} seats in use. The ${seats.planName} plan has unlimited seats.`
            : `${seats.used} of ${seats.limit} seats in use on the ${seats.planName} plan. Pending invitations count as seats.`
        }
      >
        <form onSubmit={onInvite} className="grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem_auto] md:items-start">
          <div className="space-y-1.5">
            <Label htmlFor="invite-email">Email</Label>
            <Input
              id="invite-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="h-11 md:h-9"
              aria-invalid={Boolean(invite.fieldErrors.email)}
            />
            <FieldError errors={invite.fieldErrors.email} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invite-role">Role</Label>
            <RoleSelect id="invite-role" roles={assignable} value={role} onChange={setRole} />
          </div>
          <Button
            type="submit"
            className="h-11 md:mt-[1.625rem] md:h-9"
            disabled={invite.pending || seatsFull}
          >
            {invite.pending ? <Loader2 className="animate-spin" /> : <MailPlus />}
            Send invitation
          </Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">{ROLE_HELP[role]}</p>

        <div className="mt-4 space-y-3">
          <FormError message={invite.error} />
          {seatsFull && (
            <Notice title="Every seat is taken">
              Remove a member, revoke a pending invitation, or upgrade your plan in Settings →
              Billing to invite more people.
            </Notice>
          )}
          {!emailConfigured && (
            <Notice title="Email is not configured">
              Invitations are not emailed on this platform yet. After you create one, its link is
              shown here once so you can send it yourself.
            </Notice>
          )}
          {shown && (
            <InviteLink
              delivery={shown.delivery}
              email={shown.email}
              onDismiss={() => setShown(null)}
            />
          )}
        </div>
      </SettingsSection>

      <SettingsSection title="Members" description={`${members.length} ${members.length === 1 ? "person has" : "people have"} access to this workspace.`}>
        <ul className="divide-y rounded-lg border">
          <li
            aria-hidden
            className="hidden grid-cols-[minmax(0,2fr)_12rem_8rem_2.5rem] gap-3 px-3 py-2 text-xs font-medium text-muted-foreground md:grid"
          >
            <span>Member</span>
            <span>Role</span>
            <span>Joined</span>
            <span />
          </li>
          {members.map((member) => {
            const manageable = canManageMember(actorRole, member.role)
            const isSelf = member.userId === currentUserId
            return (
              <li
                key={member.id}
                className="grid gap-3 p-3 md:grid-cols-[minmax(0,2fr)_12rem_8rem_2.5rem] md:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {member.name}
                    {isSelf && <span className="ml-2 text-xs font-normal text-muted-foreground">You</span>}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">{member.email}</p>
                </div>
                <div>
                  {manageable ? (
                    <RoleSelect
                      label={`Role of ${member.name}`}
                      roles={assignable}
                      value={member.role}
                      disabled={rows.pending}
                      onChange={(next) =>
                        rows.run(
                          () => changeMemberRoleAction({ memberId: member.id, role: next }),
                          { success: `${member.name} is now ${ROLE_LABELS[next]}.` },
                          `role:${member.id}`
                        )
                      }
                    />
                  ) : (
                    <Badge variant="outline">{ROLE_LABELS[member.role]}</Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  <span className="md:hidden">Joined </span>
                  {member.joined}
                </p>
                <div className="flex md:justify-end">
                  {manageable && (
                    <Button
                      variant="ghost"
                      className="h-11 text-destructive hover:text-destructive md:size-8 md:p-0"
                      aria-label={isSelf ? "Leave workspace" : `Remove ${member.name}`}
                      disabled={rows.pending}
                      onClick={() => setRemoving(member)}
                    >
                      {rows.pendingKey === `role:${member.id}` ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <UserMinus />
                      )}
                      <span className="md:hidden">{isSelf ? "Leave workspace" : "Remove"}</span>
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </SettingsSection>

      <SettingsSection
        title="Pending invitations"
        description="People who have been invited but have not joined yet."
      >
        {invites.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pending invitations.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {invites.map((item) => {
              const manageable = assignable.includes(item.role)
              return (
                <li key={item.id} className="flex flex-col gap-3 p-3 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.email}</p>
                    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      {ROLE_LABELS[item.role]}
                      <span aria-hidden>·</span>
                      {item.expired ? (
                        <Badge variant="destructive">Expired {item.expires}</Badge>
                      ) : (
                        <span>Expires {item.expires}</span>
                      )}
                    </p>
                  </div>
                  {manageable && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="h-11 flex-1 md:h-9 md:flex-none"
                        disabled={rows.pending}
                        onClick={() =>
                          rows.run(
                            () => resendInviteAction({ id: item.id }),
                            { onSuccess: (delivery) => delivered(delivery, item.email) },
                            `resend:${item.id}`
                          )
                        }
                      >
                        {rows.pendingKey === `resend:${item.id}` ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <RefreshCw />
                        )}
                        Resend
                      </Button>
                      <Button
                        variant="ghost"
                        className="h-11 flex-1 text-destructive hover:text-destructive md:h-9 md:flex-none"
                        disabled={rows.pending}
                        onClick={() => setRevoking(item)}
                      >
                        <Trash2 />
                        Revoke
                      </Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Resending creates a new link and the old one stops working.
        </p>
      </SettingsSection>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={
          removing?.userId === currentUserId
            ? "Leave this workspace?"
            : `Remove ${removing?.name ?? ""}?`
        }
        description={
          removing?.userId === currentUserId
            ? "You lose access immediately and need a new invitation to come back. Contacts and deals you own stay in the workspace."
            : `${removing?.name ?? "They"} loses access immediately. Contacts, deals and activity they own stay in the workspace and keep their name; reassign them if someone else should take over.`
        }
        confirmLabel={removing?.userId === currentUserId ? "Leave workspace" : "Remove member"}
        pending={rows.pendingKey === "remove"}
        onConfirm={() =>
          removing &&
          rows.run(
            () => removeMemberAction({ memberId: removing.id }),
            {
              success: `${removing.name} was removed.`,
              onSuccess: ({ removedSelf }) => {
                setRemoving(null)
                // No longer a member of this workspace.
                if (removedSelf) router.replace("/no-access")
              },
            },
            "remove"
          )
        }
      />

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title="Revoke this invitation?"
        description={`The link sent to ${revoking?.email ?? "them"} stops working and the seat is freed. You can invite them again later.`}
        confirmLabel="Revoke invitation"
        pending={rows.pendingKey === "revoke"}
        onConfirm={() =>
          revoking &&
          rows.run(
            () => revokeInviteAction({ id: revoking.id }),
            { success: "Invitation revoked.", onSuccess: () => setRevoking(null) },
            "revoke"
          )
        }
      />
    </div>
  )
}
