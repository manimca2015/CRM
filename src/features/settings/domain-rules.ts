import { allowsTenantFallback, isValidHostname, stripPort } from "@/lib/tenant-routing"

// Pure rules for a tenant's custom domain.

export const VERCEL_CNAME_TARGET = "cname.vercel-dns.com"
export const VERCEL_APEX_IP = "76.76.21.21"

/** Reduces whatever was pasted (URL, trailing dot, port, caps) to a bare hostname. */
export function normalizeDomainInput(raw: string) {
  let value = raw.trim().toLowerCase()
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
  value = value.split(/[/?#]/)[0]
  value = stripPort(value)
  return value.replace(/\.$/, "")
}

export type DomainValidation = { ok: true; domain: string } | { ok: false; error: string }

/** `domain` must already be normalized. */
export function validateCustomDomain(domain: string, rootDomain: string): DomainValidation {
  if (!domain) return { ok: false, error: "Enter a domain, for example crm.yourcompany.com." }
  if (!isValidHostname(domain)) {
    return { ok: false, error: "Enter a valid domain, for example crm.yourcompany.com." }
  }
  const root = stripPort(rootDomain)
  if (domain === root || domain.endsWith(`.${root}`)) {
    return {
      ok: false,
      error: `Domains under ${root} are managed by the platform. Use a domain you own.`,
    }
  }
  if (allowsTenantFallback(domain) || domain.endsWith(".localhost")) {
    return { ok: false, error: "That host cannot be used as a custom domain." }
  }
  return { ok: true, domain }
}

// Common two-level public suffixes, so acme.co.uk is treated as a root domain.
const TWO_LEVEL_SUFFIX = /\.(?:co|com|org|net|gov|ac|edu)\.[a-z]{2}$/

function registrableLabels(domain: string) {
  return TWO_LEVEL_SUFFIX.test(domain) ? 3 : 2
}

/** A root ("apex") domain cannot have a CNAME record; it needs an A record. */
export function isApexDomain(domain: string) {
  return domain.split(".").length <= registrableLabels(domain)
}

export type DnsRecord = { type: "A" | "CNAME"; name: string; value: string }

/** The DNS record that points `domain` at the app. */
export function dnsRecordFor(domain: string): DnsRecord {
  if (isApexDomain(domain)) return { type: "A", name: "@", value: VERCEL_APEX_IP }
  const labels = domain.split(".")
  return {
    type: "CNAME",
    name: labels.slice(0, labels.length - registrableLabels(domain)).join("."),
    value: VERCEL_CNAME_TARGET,
  }
}
