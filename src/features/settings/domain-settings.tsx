"use client"

import { CheckCircle2, CircleDashed, Loader2, RefreshCw, Trash2 } from "lucide-react"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ConfirmDialog } from "./confirm-dialog"
import {
  checkDomainAction,
  removeDomainAction,
  saveDomainAction,
  type DomainCheck,
} from "./domain-actions"
import { dnsRecordFor, isApexDomain, VERCEL_APEX_IP, VERCEL_CNAME_TARGET } from "./domain-rules"
import { FormError, Notice, SettingsSection } from "./ui"
import { useAction } from "./use-action"

type DnsRow = { type: string; name: string; value: string }

function DnsTable({ rows }: { rows: DnsRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="border-b text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Type</th>
            <th scope="col" className="px-3 py-2 font-medium">Name</th>
            <th scope="col" className="px-3 py-2 font-medium">Value</th>
          </tr>
        </thead>
        <tbody className="divide-y font-mono text-xs">
          {rows.map((row) => (
            <tr key={`${row.type}:${row.name}:${row.value}`}>
              <td className="px-3 py-2">{row.type}</td>
              <td className="px-3 py-2 break-all">{row.name}</td>
              <td className="px-3 py-2 break-all">{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function describe(check: DomainCheck) {
  if (!check.connected) return "Saved. DNS could not be checked automatically."
  if (check.verified) return `${check.domain} is verified and live.`
  if (check.challenges.length > 0) return "Ownership is not verified yet. Add the TXT record shown below."
  return "DNS is not pointing here yet. Changes can take up to an hour to spread."
}

export function DomainSettings({
  domain,
  verified,
  checkedAt,
  vercelConnected,
  subdomainHost,
}: {
  domain: string | null
  verified: boolean
  /** When verification was last checked, already formatted. */
  checkedAt: string | null
  vercelConnected: boolean
  /** The always-available address, e.g. acme.yourcrm.com. */
  subdomainHost: string
}) {
  const [input, setInput] = useState("")
  const [check, setCheck] = useState<DomainCheck | null>(null)
  const [confirming, setConfirming] = useState(false)
  const { run, pendingKey, error } = useAction()
  const busy = pendingKey !== null

  // Challenges only describe the domain they were fetched for.
  const challenges = check && check.domain === domain ? check.challenges : []

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    run(
      () => saveDomainAction({ domain: input }),
      {
        inline: true,
        onSuccess: (result) => {
          setCheck(result)
          setInput("")
          toast.success(describe(result))
        },
      },
      "save"
    )
  }

  const record = domain ? dnsRecordFor(domain) : null

  return (
    <div className="space-y-6">
      {!vercelConnected && (
        <Notice tone="warning" title="Not connected to Vercel">
          This platform is not connected to the Vercel Domains API, so a domain you save here is
          not attached or verified automatically. Add the DNS record below, then ask the platform
          operator to attach the domain to the deployment. Until it is verified, the workspace
          stays on <span className="font-mono">{subdomainHost}</span>.
        </Notice>
      )}

      {domain && record ? (
        <SettingsSection
          title="Custom domain"
          description={`Your workspace is always available at ${subdomainHost}.`}
        >
          <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate font-mono text-sm font-medium">{domain}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {checkedAt ? `Last checked ${checkedAt}.` : "Not checked yet."}
                </p>
              </div>
              {verified ? (
                <Badge>
                  <CheckCircle2 /> Verified
                </Badge>
              ) : (
                <Badge variant="outline">
                  <CircleDashed /> Not verified
                </Badge>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium">
                {verified ? "DNS record" : "Add this record at your DNS provider"}
              </h3>
              <DnsTable rows={[record]} />
              <p className="text-xs text-muted-foreground">
                {isApexDomain(domain)
                  ? `A root domain cannot use a CNAME, so it needs an A record. For a subdomain such as crm.${domain}, use a CNAME to ${VERCEL_CNAME_TARGET} instead.`
                  : `If your provider does not allow a CNAME here, use an A record to ${VERCEL_APEX_IP}.`}{" "}
                DNS changes can take up to an hour to take effect.
              </p>
            </div>

            {challenges.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Prove you own this domain</h3>
                <p className="text-sm text-muted-foreground">
                  This domain is already used elsewhere on Vercel. Add this record as well, then
                  check again.
                </p>
                <DnsTable
                  rows={challenges.map((item) => ({
                    type: item.type,
                    name: item.domain,
                    value: item.value,
                  }))}
                />
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                className="h-11 md:h-9"
                disabled={busy}
                onClick={() =>
                  run(
                    () => checkDomainAction(),
                    {
                      onSuccess: (result) => {
                        setCheck(result)
                        if (result.verified) toast.success(describe(result))
                        else toast.info(describe(result))
                      },
                    },
                    "check"
                  )
                }
              >
                {pendingKey === "check" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                Check verification
              </Button>
              <Button
                variant="ghost"
                className="h-11 text-destructive hover:text-destructive md:h-9"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                <Trash2 />
                Remove domain
              </Button>
            </div>
          </div>
        </SettingsSection>
      ) : null}

      <SettingsSection
        title={domain ? "Use a different domain" : "Connect a custom domain"}
        description={
          domain
            ? `Saving a new domain replaces ${domain}, which stops working for this workspace.`
            : "Serve the workspace from a domain you own, such as crm.yourcompany.com."
        }
      >
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="max-w-md space-y-1.5">
            <Label htmlFor="custom-domain">Domain</Label>
            <Input
              id="custom-domain"
              required
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="crm.yourcompany.com"
              inputMode="url"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={253}
              className="h-11 md:h-9"
              aria-invalid={Boolean(error)}
              aria-describedby="custom-domain-hint"
            />
            <p id="custom-domain-hint" className="text-xs text-muted-foreground">
              Without https:// or a path. A subdomain is the easiest to set up.
            </p>
          </div>
          <FormError message={error} />
          <Button type="submit" className="h-11 w-full sm:w-auto md:h-9" disabled={busy}>
            {pendingKey === "save" && <Loader2 className="animate-spin" />}
            {domain ? "Replace domain" : "Save domain"}
          </Button>
        </form>
      </SettingsSection>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove ${domain ?? "this domain"}?`}
        description={`The workspace stops answering on ${domain ?? "the domain"} right away, and links that use it break. It stays available at ${subdomainHost}. Anyone signed in on the custom domain has to sign in again there.`}
        confirmLabel="Remove domain"
        pending={pendingKey === "remove"}
        onConfirm={() =>
          run(
            () => removeDomainAction(),
            {
              onSuccess: ({ detached }) => {
                setConfirming(false)
                setCheck(null)
                if (detached) toast.success("Custom domain removed.")
                else {
                  toast.warning(
                    "Removed from the workspace, but it could not be detached from the deployment. Tell the platform operator."
                  )
                }
              },
            },
            "remove"
          )
        }
      />
    </div>
  )
}
