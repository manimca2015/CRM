import "server-only"

import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { nextCookies } from "better-auth/next-js"
import { magicLink } from "better-auth/plugins/magic-link"
import { headers } from "next/headers"
import * as schema from "@/db/schema"
import { db } from "@/lib/db"
import { sendEmail } from "@/lib/email"
import { getTenantBySite } from "@/lib/tenant"
import {
  SITE_HEADER,
  getRootDomain,
  isCustomDomainSite,
  stripPort,
} from "@/lib/tenant-routing"

// One deployment answers on many hosts, and Better Auth derives two
// security-relevant things from its host config: which Origins may call it
// (CSRF protection) and which Domain its cookies are scoped to. So there is
// not one auth instance but one per kind of host:
//
//   platform      the root domain and its tenant subdomains. One login covers
//                 all of them (cross-subdomain cookie) in production.
//   custom domain one instance per tenant domain, trusting exactly that host,
//                 with a host-only cookie.
//
// Never widen these to wildcards like "*" or "*.vercel.app": a trusted host
// pattern is also a trusted Origin, so that would let any site drive sign-in.

const rootDomain = getRootDomain()
const rootHostname = stripPort(rootDomain)
const isLocalRoot = rootHostname === "localhost" || rootHostname === "127.0.0.1"

const googleEnabled = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
)

/** Exact hosts of this Vercel deployment (preview + branch URLs), if any. */
const deploymentHosts = [
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
].filter((host): host is string => Boolean(host))

/**
 * Extra hosts this deployment answers on, e.g. a second port when running a
 * production build locally ("localhost:3100,*.localhost:3100"). Each entry is
 * also a trusted Origin, so list only hosts you control.
 */
const extraHosts = (process.env.AUTH_EXTRA_HOSTS ?? "")
  .split(",")
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean)

/** The tenant whose (white-labeled) host the auth request came in on. */
async function tenantFromHeaders(requestHeaders: Headers | undefined | null) {
  const site = requestHeaders?.get(SITE_HEADER)
  return site ? getTenantBySite(site) : null
}

type HostMode = { kind: "platform" } | { kind: "custom-domain"; hostname: string }

function createAuth(mode: HostMode) {
  return betterAuth({
    appName: process.env.NEXT_PUBLIC_APP_NAME || "Aura CRM",
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL:
      mode.kind === "custom-domain"
        ? `https://${mode.hostname}`
        : {
            allowedHosts: [rootDomain, `*.${rootDomain}`, ...deploymentHosts, ...extraHosts],
            fallback: `${isLocalRoot ? "http" : "https"}://${rootDomain}`,
          },
    database: drizzleAdapter(db, { provider: "pg", usePlural: true, schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      sendResetPassword: async ({ user, url }, request) => {
        await sendEmail({
          to: user.email,
          subject: "Reset your password",
          tenant: await tenantFromHeaders(request?.headers),
          content: {
            heading: "Reset your password",
            paragraphs: ["We received a request to reset your password."],
            cta: { label: "Choose a new password", url },
            note: "If you did not ask for this, you can ignore this email.",
          },
        })
      },
    },
    socialProviders: googleEnabled
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          },
        }
      : undefined,
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
      // Signed copy of the session in a cookie, so most requests skip the
      // session lookup. A revoked session therefore stays usable for up to
      // this many seconds; keep it short.
      cookieCache: { enabled: true, maxAge: 60 },
    },
    // Stored in Postgres so limits hold across serverless instances.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/sign-in/magic-link": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
      },
    },
    advanced: {
      crossSubDomainCookies:
        mode.kind === "platform" && !isLocalRoot
          ? { enabled: true, domain: rootHostname }
          : undefined,
      useSecureCookies: process.env.NODE_ENV === "production",
    },
    plugins: [
      magicLink({
        // Magic links only sign existing users in; accounts are created by
        // workspace sign-up or by accepting an invitation.
        disableSignUp: true,
        expiresIn: 60 * 10,
        sendMagicLink: async ({ email, url }, ctx) => {
          const tenant = await tenantFromHeaders(ctx?.headers ?? ctx?.request?.headers)
          await sendEmail({
            to: email,
            subject: `Your sign-in link${tenant ? ` for ${tenant.name}` : ""}`,
            tenant,
            content: {
              heading: "Sign in",
              paragraphs: [
                "Use the button below to sign in. The link works once and expires in 10 minutes.",
              ],
              cta: { label: "Sign in", url },
              note: "If you did not request this, you can ignore this email.",
            },
          })
        },
      }),
      // Must stay last: lets Server Actions set auth cookies.
      nextCookies(),
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>

const globalForAuth = globalThis as unknown as {
  __crmPlatformAuth?: Auth
  __crmDomainAuth?: Map<string, Auth>
}

const platformAuth = (globalForAuth.__crmPlatformAuth ??= createAuth({ kind: "platform" }))
const domainAuth = (globalForAuth.__crmDomainAuth ??= new Map<string, Auth>())
const MAX_DOMAIN_INSTANCES = 200

/**
 * The auth instance for a request, chosen by the `x-site` header the proxy
 * set. A custom-domain instance is only created for a domain that belongs to a
 * real tenant; returns null for a custom-domain host we do not know.
 */
export async function getAuthForSite(site: string | null): Promise<Auth | null> {
  if (!site || !isCustomDomainSite(site)) return platformAuth

  const hostname = site.toLowerCase()
  const cached = domainAuth.get(hostname)
  if (cached) return cached

  if (!(await getTenantBySite(hostname))) return null

  if (domainAuth.size >= MAX_DOMAIN_INSTANCES) {
    domainAuth.delete(domainAuth.keys().next().value!)
  }
  const instance = createAuth({ kind: "custom-domain", hostname })
  domainAuth.set(hostname, instance)
  return instance
}

/** Auth for the current request (pages, Server Actions). */
export async function getAuth(): Promise<Auth> {
  const site = (await headers()).get(SITE_HEADER)
  // Sessions live in the shared database under the same cookie name, so the
  // platform instance can always read one; a host-specific instance is only
  // needed to write cookies with the right scope.
  return (await getAuthForSite(site)) ?? platformAuth
}

export const authProviders = { google: googleEnabled }
