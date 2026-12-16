import "server-only"

import { Resend } from "resend"
import { normalizeHex, readableTextOn } from "@/lib/branding"
import { tenantUrl } from "@/lib/tenant-routing"
import type { TenantBranding, TenantSettings } from "@/db/schema"

// White-label transactional email. Each tenant's sender name, logo, brand color
// and footer are applied to every system notification. Without RESEND_API_KEY
// (local dev) the message is logged to the server console instead of sent.

export type EmailTenant = {
  name: string
  slug: string
  customDomain?: string | null
  branding: TenantBranding
  settings: TenantSettings
}

type EmailContent = {
  heading: string
  /** Plain-text paragraphs. Escaped before rendering. */
  paragraphs: string[]
  cta?: { label: string; url: string }
  /** Small print under the button. */
  note?: string
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

const PLATFORM_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM"

export function renderEmail(tenant: EmailTenant | null, content: EmailContent) {
  const brandName = tenant?.settings.email?.senderName || tenant?.name || PLATFORM_NAME
  const color = normalizeHex(tenant?.branding.primaryColor) ?? "#4f35e8"
  const footer =
    tenant?.settings.email?.footerText || `Sent by ${brandName}.`
  let logoUrl = tenant?.branding.logoUrl
  if (logoUrl && logoUrl.startsWith("/") && tenant) {
    logoUrl = tenantUrl(
      { ...tenant, domainVerified: tenant.settings.domain?.verified },
      logoUrl
    )
  }

  const header = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brandName)}" height="36" style="height:36px;max-width:200px;display:block" />`
    : `<div style="font-size:18px;font-weight:600;color:#171717">${escapeHtml(brandName)}</div>`

  const html = `<!doctype html>
<html><body style="margin:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#171717">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;border:1px solid #e5e5e5">
<tr><td style="padding:28px 32px 0">${header}</td></tr>
<tr><td style="padding:24px 32px 8px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(content.heading)}</h1>
${content.paragraphs.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#404040">${escapeHtml(p)}</p>`).join("")}
${
  content.cta
    ? `<p style="margin:20px 0"><a href="${escapeHtml(content.cta.url)}" style="display:inline-block;background:${color};color:${readableTextOn(color)};text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">${escapeHtml(content.cta.label)}</a></p>`
    : ""
}
${content.note ? `<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#737373">${escapeHtml(content.note)}</p>` : ""}
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #e5e5e5;font-size:12px;line-height:1.5;color:#737373">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`

  const text = [
    content.heading,
    "",
    ...content.paragraphs,
    ...(content.cta ? ["", `${content.cta.label}: ${content.cta.url}`] : []),
    ...(content.note ? ["", content.note] : []),
    "",
    footer,
  ].join("\n")

  return { html, text, brandName }
}

let resend: Resend | null = null

export async function sendEmail(input: {
  to: string
  subject: string
  tenant: EmailTenant | null
  content: EmailContent
}) {
  const { html, text, brandName } = renderEmail(input.tenant, input.content)
  const fromAddress = process.env.EMAIL_FROM || "onboarding@resend.dev"
  const from = `${brandName.replace(/[<>"]/g, "")} <${fromAddress}>`

  if (!process.env.RESEND_API_KEY) {
    console.info(
      `[email:not-sent] RESEND_API_KEY is not set.\n  to: ${input.to}\n  subject: ${input.subject}\n${text
        .split("\n")
        .map((line) => `  | ${line}`)
        .join("\n")}`
    )
    return { sent: false as const }
  }

  resend ??= new Resend(process.env.RESEND_API_KEY)
  const { error } = await resend.emails.send({
    from,
    to: input.to,
    subject: input.subject,
    html,
    text,
    replyTo: input.tenant?.settings.email?.replyTo || undefined,
  })
  if (error) throw new Error(`Email could not be sent: ${error.message}`)
  return { sent: true as const }
}

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY)
