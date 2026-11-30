# White-Label CRM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A multi-tenant, white-label CRM SaaS: tenants brand it (domain, logo, colors, emails) and manage contacts, companies, deals, tasks and their team.

**Architecture:** One Next.js 16 App Router deployment. `src/proxy.ts` resolves the tenant from the host and rewrites to `src/app/sites/[site]/…`. All tenant data access goes through `requireTenantContext()` → `ctx.db(tx => …)`, a transaction running as the unprivileged `crm_app` Postgres role with RLS bound to the tenant, user and visibility scope. Feature code lives in `src/features/<feature>/`; routes in `src/app/sites/[site]/(app)/…` are thin.

**Tech Stack:** Next.js 16.4 (cacheComponents + partialPrefetching), React 19, Tailwind 4, shadcn (base-nova / Base UI), Lucide, Neon Postgres + `@neondatabase/serverless` Pool, Drizzle ORM, Better Auth, Neon Object Storage via AWS S3 SDK, Zod 4, dnd-kit, Razorpay, Resend, Vitest.

**Spec:** the requirements document supplied by the user ("Project Requirements & Development Plan: White-Label CRM").

## Global Constraints

- Read `node_modules/next/dist/docs/` before using a Next API you have not used in this repo. Middleware is `proxy.ts`. `cacheComponents: true`: anything reading cookies/headers/params/searchParams or the database must render inside `<Suspense>` (a sibling `loading.tsx` counts). No `new Date()`/`Math.random()` before such a read in a Server Component.
- Every tenant-scoped query runs inside `ctx.db(...)` **and** filters by `ctx.tenant.id`. The system `db` export bypasses RLS; it is only for auth, tenant resolution, invites, webhooks and platform admin.
- Every mutation is a Server Action built on `runTenantAction({ schema, raw, permission? }, handler)` (`src/lib/action.ts`): Zod-validated, session + membership re-verified, role-checked. Return `ActionResult<T>`; throw `ActionError` for user-facing failures.
- RBAC: `can(role, permission)` from `src/lib/permissions.ts`. Hide UI with `useWorkspace().can(...)`; enforce on the server. Reps have scope `"own"` (RLS limits contacts/deals to `owner_id = user`); only `records.assign` may set another owner.
- URLs users see have no `/sites/[site]` prefix: link to `/contacts`, `/deals/…`.
- UI: shadcn components in `src/components/ui` (Base UI: triggers take `render={<Button />}`, not `asChild`; a `Button` rendering a link needs `nativeButton={false}`). Mobile-first at 375 / 768 / 1440. Tap targets ≥ 44px on touch (`h-11`, `min-h-11`). Tables become card lists below `md`. Loading skeletons, `sonner` toasts for action results, `EmptyState` for empty lists, light + dark themes using theme tokens only (no hard-coded colors, so tenant brand colors apply).
- Plan limits: `withinLimit(tenant.subscription, key, current, adding)` from `src/lib/plans.ts` before adding users, contacts, storage or a custom domain.
- Object keys are tenant-prefixed (`tenants/{tenant_id}/…`); verify `keyBelongsToTenant` before presigning. Private files only via short-lived presigned URLs.
- Secrets stay server-side: nothing but `NEXT_PUBLIC_*` in client code; server modules start with `import "server-only"`.

## Review Focus

- A rep requesting another member's contact/deal by id (page URL or action payload) gets not-found, not data.
- An action payload carrying another tenant's record id (company, stage, contact, deal, attachment) is rejected.
- CSV import: malformed rows, duplicate emails, a file larger than the plan's contact limit, formula-leading cells on export (`=`, `+`, `-`, `@`).
- Kanban: two people moving cards at once, dropping into an empty column, moving to a won/lost stage (sets `closed_at`) and back.
- Uploads: oversized file, a key outside the tenant prefix, a "confirm" call for an object that was never uploaded.

---

## Foundation (done)

- [x] Schema + migrations `src/db/schema.ts`, `src/db/migrations/0000–0004` (auth tables, invitations, FTS columns, RLS policies, stage kind, `closed_at`).
- [x] `src/lib/db.ts` (`db`, `withTenantDb`), `src/lib/context.ts` (`requireTenantContext`, `requirePermission`, `getTenantContext`, `getCurrentTenant`, `getSessionUser`, `isSuperAdmin`), `src/lib/action.ts`.
- [x] `src/proxy.ts` + `src/lib/tenant-routing.ts` (subdomain, custom domain, `?tenant=` fallback), `src/lib/tenant.ts` (cached `getTenantBySite`, `expireTenantCache`).
- [x] Better Auth `src/lib/auth.ts` (per-host instances; email/password, Google, magic link, DB rate limit), `src/lib/auth-client.ts`, `/api/auth/[...all]`.
- [x] `src/lib/permissions.ts`, `plans.ts`, `branding.ts`, `invite-token.ts`, `email.ts`, `storage.ts`, `provision.ts`.
- [x] App shell `src/components/shell/*`, `workspace-provider.tsx`, `page-header.tsx`, `empty-state.tsx`; tenant login / reset / invite / no-access pages; platform landing + `/signup`.
- [x] `scripts/seed.ts`, `scripts/verify-rls.ts`, unit tests `src/lib/*.test.ts`.

## Task A: Contacts & Companies

**Files:** `src/features/contacts/*`, `src/features/companies/*`, `src/features/csv/*`, routes `(app)/contacts/{page,loading}.tsx`, `(app)/contacts/[id]/page.tsx`, `(app)/companies/…` likewise, `src/app/api/contacts/export/route.ts`.

- [ ] List pages: full-text search (`search @@ to_tsquery('simple', …)` with prefix match), filters (owner, company), keyset pagination on `(created_at, id)`; table ≥ `md`, cards below.
- [ ] Create / edit / delete dialogs incl. tenant-defined custom fields (`tenant.settings.customFields`) stored in `custom_fields` JSONB.
- [ ] Detail pages: fields, linked company/contacts/deals, `<ActivityTimeline>` and `<Attachments>` slots.
- [ ] CSV import (column mapping, validation report, bulk insert, plan limit) and export (formula-injection safe). Unit tests for parsing/mapping/escaping.

## Task B: Deals pipeline & attachments

**Files:** `src/features/deals/*`, `src/features/attachments/*`, routes `(app)/deals/{page,loading}.tsx`, `(app)/deals/[id]/page.tsx`.

- [ ] Kanban with dnd-kit (pointer + touch + keyboard sensors), optimistic moves, horizontal scroll with snap points on mobile; `moveDeal` is one transaction rewriting positions in the source and target stage and setting/clearing `closed_at`; writes a `system` activity for stage changes.
- [ ] Deal create / edit / delete; value, currency, expected close date, probability, owner, contact, company.
- [ ] `<Attachments dealId|contactId>`: presigned PUT upload → confirm (HEAD the object, enforce size + storage quota) → row in `attachments`; presigned GET download; delete.
- [ ] Unit tests for the position-reordering logic.

## Task C: Activities, tasks, dashboard, search

**Files:** `src/features/activities/*`, `src/features/tasks/*`, `src/features/dashboard/*`, `src/features/search/*`, routes `(app)/dashboard/…`, `(app)/tasks/…`, `src/app/api/search/route.ts`.

- [ ] `<ActivityTimeline contactId|dealId>`: notes, calls, emails, meetings, tasks and audit (`system`) entries; add-activity composer.
- [ ] Tasks page: create, assign (needs `records.assign` to assign to others), due dates, complete/reopen, overdue state, filters (mine / all / overdue / done).
- [ ] Dashboard: pipeline value, win rate, revenue won, deals by stage, revenue over time, rep leaderboard (team data needs `analytics.viewTeam`), filtered by date range and rep; upcoming tasks; recent activity.
- [ ] Command palette (Ctrl/Cmd+K): FTS over contacts, companies, deals + navigation.

## Task D: Settings, team, domains, billing, platform admin

**Files:** `src/features/settings/*`, `src/features/team/*`, `src/features/billing/*`, `src/features/admin/*`, `src/lib/vercel-domains.ts`, `src/lib/razorpay.ts`, routes `(app)/settings/**`, `src/app/api/razorpay/webhook/route.ts`, `src/app/admin/**`, `src/app/signin/page.tsx`.

- [ ] Branding: logo + favicon upload, primary/secondary/accent with live contrast preview, email sender/footer; `expireTenantCache`.
- [ ] Pipeline stage editor (add, rename, color, probability, kind, reorder, delete only when empty); custom field definitions; rep visibility setting.
- [ ] Team: invite by email (signed token, hashed at rest, 7-day expiry, seat limit), resend/revoke, change role, remove member; never leave a workspace without an owner.
- [ ] Custom domain: save → Vercel Domains API add + verify (DNS instructions when the API is not configured); plan-gated.
- [ ] Billing: plans, Razorpay Orders: prepaid 30-day plan periods (Checkout, verify, webhook) → `tenants.subscription`.
- [ ] Platform admin at `<root>/admin` for `SUPER_ADMIN_EMAILS`: tenants, plan/status, member counts.

## Verification

- [ ] `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- [ ] `npm run db:verify-rls` passes.
- [ ] Manual pass as owner, manager and rep at 375px and 1440px, light and dark.
