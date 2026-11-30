import "server-only"

// Thin client for the Vercel REST API endpoints that attach a tenant's custom
// domain to this project. Optional: without the env vars the domain settings
// page shows manual DNS instructions instead.
//
//   POST   /v10/projects/{id}/domains                  add
//   GET    /v9/projects/{id}/domains/{domain}          ownership status
//   POST   /v9/projects/{id}/domains/{domain}/verify   re-check ownership
//   DELETE /v9/projects/{id}/domains/{domain}          remove
//   GET    /v6/domains/{domain}/config                 DNS configuration

const API = "https://api.vercel.com"

export const vercelConfigured = () =>
  Boolean(process.env.VERCEL_API_TOKEN && process.env.VERCEL_PROJECT_ID)

/** A failed Vercel call. `message` is safe to show to a workspace admin. */
export class VercelApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null
  ) {
    super(message)
  }
}

/** A DNS record Vercel asks for to prove the domain's owner agrees. */
export type DomainChallenge = { type: string; domain: string; value: string }

export type ProjectDomain = {
  name: string
  /** Ownership is established. False when the domain is claimed elsewhere on Vercel. */
  verified: boolean
  verification: DomainChallenge[]
}

export type DomainConfig = {
  /** DNS does not point at Vercel (yet). */
  misconfigured: boolean
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const url = new URL(path, API)
  if (process.env.VERCEL_TEAM_ID) url.searchParams.set("teamId", process.env.VERCEL_TEAM_ID)

  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.VERCEL_API_TOKEN}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new VercelApiError("The domain service could not be reached. Try again.", 0, null)
  }

  const data = (await response.json().catch(() => null)) as
    | { error?: { code?: string; message?: string } }
    | null
  if (!response.ok) {
    const code = data?.error?.code ?? null
    // 401/403 mean our own token is wrong: not something to show a tenant.
    const message =
      response.status === 401 || response.status === 403
        ? "The domain service rejected the request. Contact support."
        : (data?.error?.message ?? "The domain service returned an error. Try again.")
    throw new VercelApiError(message, response.status, code)
  }
  return data as T
}

const project = () => encodeURIComponent(process.env.VERCEL_PROJECT_ID ?? "")
const domainPath = (domain: string) =>
  `/v9/projects/${project()}/domains/${encodeURIComponent(domain)}`

function toProjectDomain(raw: {
  name: string
  verified?: boolean
  verification?: DomainChallenge[]
}): ProjectDomain {
  return {
    name: raw.name,
    verified: Boolean(raw.verified),
    verification: (raw.verification ?? []).map(({ type, domain, value }) => ({ type, domain, value })),
  }
}

/** Attaches the domain to the project. Adding one that is already attached is not an error. */
export async function addProjectDomain(domain: string): Promise<ProjectDomain> {
  try {
    return toProjectDomain(await call("POST", `/v10/projects/${project()}/domains`, { name: domain }))
  } catch (error) {
    if (error instanceof VercelApiError && error.status === 409) {
      // Already on this project is fine; in use by another project is not.
      if (error.code === "domain_already_in_use") {
        throw new VercelApiError(
          "That domain is already in use by another project.",
          error.status,
          error.code
        )
      }
      return getProjectDomain(domain)
    }
    throw error
  }
}

export async function getProjectDomain(domain: string): Promise<ProjectDomain> {
  return toProjectDomain(await call("GET", domainPath(domain)))
}

/** Asks Vercel to re-check the ownership challenge. */
export async function verifyProjectDomain(domain: string): Promise<ProjectDomain> {
  return toProjectDomain(await call("POST", `${domainPath(domain)}/verify`))
}

/** Detaches the domain. Already gone counts as success. */
export async function removeProjectDomain(domain: string): Promise<void> {
  try {
    await call("DELETE", domainPath(domain))
  } catch (error) {
    if (error instanceof VercelApiError && error.status === 404) return
    throw error
  }
}

export async function getDomainConfig(domain: string): Promise<DomainConfig> {
  const raw = await call<{ misconfigured?: boolean }>(
    "GET",
    `/v6/domains/${encodeURIComponent(domain)}/config`
  )
  return { misconfigured: Boolean(raw.misconfigured) }
}
