"use server"

import { eq } from "drizzle-orm"
import { z } from "zod"
import { tenants, type TenantSettings } from "@/db/schema"
import { ActionError, runTenantAction } from "@/lib/action"
import { limitMessage, withinLimit } from "@/lib/plans"
import { getRootDomain } from "@/lib/tenant-routing"
import {
  VercelApiError,
  addProjectDomain,
  getDomainConfig,
  getProjectDomain,
  removeProjectDomain,
  vercelConfigured,
  verifyProjectDomain,
  type DomainChallenge,
  type ProjectDomain,
} from "@/lib/vercel-domains"
import { normalizeDomainInput, validateCustomDomain } from "./domain-rules"
import { isUniqueViolation, lockTenantRow, mutateTenant, refreshTenant } from "./tenant-row"

export type DomainCheck = {
  domain: string
  /** False when the Vercel API is not configured: nothing was checked. */
  connected: boolean
  verified: boolean
  /** DNS does not point at the app yet. */
  misconfigured: boolean
  /** Extra TXT records needed to prove ownership, if any. */
  challenges: DomainChallenge[]
}

const vercelMessage = (error: unknown) =>
  error instanceof VercelApiError ? error.message : "The domain service returned an error. Try again."

/** Current state of an attached domain, nudging Vercel to re-verify first. */
async function inspect(domain: string, known?: ProjectDomain): Promise<DomainCheck> {
  let projectDomain = known ?? (await getProjectDomain(domain))
  if (!projectDomain.verified) {
    try {
      projectDomain = await verifyProjectDomain(domain)
    } catch (error) {
      // 4xx here means "challenge not satisfied yet", which is a normal state.
      if (!(error instanceof VercelApiError) || error.status >= 500 || error.status === 0) throw error
    }
  }
  const config = await getDomainConfig(domain)
  return {
    domain,
    connected: true,
    verified: projectDomain.verified && !config.misconfigured,
    misconfigured: config.misconfigured,
    challenges: projectDomain.verified ? [] : projectDomain.verification,
  }
}

const domainState = (verified: boolean): TenantSettings["domain"] => ({
  verified,
  checkedAt: new Date().toISOString(),
})

export async function saveDomainAction(raw: unknown) {
  return runTenantAction(
    {
      schema: z.object({ domain: z.string().max(300) }),
      raw,
      permission: "settings.manage",
    },
    async (input, ctx): Promise<DomainCheck> => {
      const validation = validateCustomDomain(normalizeDomainInput(input.domain), getRootDomain())
      if (!validation.ok) throw new ActionError(validation.error)
      const domain = validation.domain

      let outcome
      try {
        outcome = await ctx.db(async (tx) => {
          const row = await lockTenantRow(ctx, tx)
          if (!withinLimit(row.subscription, "customDomains", 0)) {
            throw new ActionError(limitMessage(row.subscription, "customDomains"))
          }

          // The unique index is what stops two workspaces claiming one domain;
          // write first so a conflict fails before anything external happens.
          await tx
            .update(tenants)
            .set({
              customDomain: domain,
              settings: { ...row.settings, domain: domainState(false) },
              updatedAt: new Date(),
            })
            .where(eq(tenants.id, ctx.tenant.id))

          let check: DomainCheck = {
            domain,
            connected: false,
            verified: false,
            misconfigured: true,
            challenges: [],
          }
          if (vercelConfigured()) {
            // A failure here rolls the row back: we never store a domain the
            // project does not serve.
            try {
              check = await inspect(domain, await addProjectDomain(domain))
            } catch (error) {
              throw new ActionError(vercelMessage(error))
            }
            if (check.verified) {
              await tx
                .update(tenants)
                .set({ settings: { ...row.settings, domain: domainState(true) } })
                .where(eq(tenants.id, ctx.tenant.id))
            }
          }
          return { before: row, check }
        })
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ActionError("That domain is already connected to another workspace.")
        }
        throw error
      }

      const { before, check } = outcome
      refreshTenant(before, { slug: before.slug, customDomain: domain })

      const previous = before.customDomain
      if (previous && previous !== domain && vercelConfigured()) {
        // Best effort: the workspace no longer answers on the old domain either way.
        await removeProjectDomain(previous).catch(() => undefined)
      }
      return check
    }
  )
}

export async function checkDomainAction() {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "settings.manage" },
    async (_input, ctx): Promise<DomainCheck> => {
      // Read the domain fresh: ctx.tenant is cached.
      const { before } = await mutateTenant(ctx, () => ({ patch: null }))
      const domain = before.customDomain
      if (!domain) throw new ActionError("No custom domain is set.")

      if (!vercelConfigured()) {
        return { domain, connected: false, verified: false, misconfigured: true, challenges: [] }
      }

      let check: DomainCheck
      try {
        check = await inspect(domain)
      } catch (error) {
        if (error instanceof VercelApiError && error.status === 404) {
          // Not on the project (removed out of band): attach it again.
          try {
            check = await inspect(domain, await addProjectDomain(domain))
          } catch (again) {
            throw new ActionError(vercelMessage(again))
          }
        } else {
          throw new ActionError(vercelMessage(error))
        }
      }

      const { after } = await mutateTenant(ctx, (row) =>
        // The domain may have been changed while we were asking Vercel.
        row.customDomain === domain
          ? { patch: { settings: { ...row.settings, domain: domainState(check.verified) } } }
          : { patch: null }
      )
      refreshTenant(after)
      return check
    }
  )
}

export async function removeDomainAction() {
  return runTenantAction(
    { schema: z.undefined(), raw: undefined, permission: "settings.manage" },
    async (_input, ctx) => {
      const { before, after } = await mutateTenant(ctx, (row) => {
        const settings = { ...row.settings }
        delete settings.domain
        return { patch: { customDomain: null, settings } }
      })
      refreshTenant(before, after)

      let detached = true
      if (before.customDomain && vercelConfigured()) {
        try {
          await removeProjectDomain(before.customDomain)
        } catch {
          detached = false
        }
      }
      return { detached }
    }
  )
}
