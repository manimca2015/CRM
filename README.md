# White-Label CRM

A multi-tenant CRM SaaS. Each tenant (an agency or business) runs it under its own
brand: domain, logo, colors, login page and emails. Inside a workspace: contacts,
companies, a drag-and-drop deal pipeline, tasks, an activity timeline, analytics,
team roles, and billing.

**Stack:** Next.js 16 (App Router, Cache Components) · Tailwind 4 · shadcn/ui (Base UI) ·
Neon Postgres + Drizzle · Better Auth · Neon Object Storage (S3 API) · Razorpay · Resend.

## Run it locally

```bash
cp .env.example .env        # fill in the Required section
npm install
npm run db:migrate          # apply migrations (tables, indexes, RLS policies)
npm run db:seed             # demo workspace "demo-org" + owner/manager/rep accounts
npm run dev
```

- Platform site (landing, create a workspace): http://localhost:3000
- Demo workspace: http://demo-org.localhost:3000 (or http://localhost:3000/login?tenant=demo-org)

The seed prints the demo accounts and their password (set `SEED_PASSWORD` to choose it).

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` / `lint` | TypeScript / ESLint |
| `npm run db:generate` | Generate a migration from `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed [-- --reset]` | Create (or recreate) the demo workspace |
| `npm run db:verify-rls` | Prove tenant + rep isolation against the real database |
| `npm run test:e2e` | Browser smoke test of the real UI (needs `SEED_PASSWORD` and a running server; uses installed Edge/Chrome) |

## How tenants are resolved

`src/proxy.ts` (Next.js 16's name for middleware) reads the host and rewrites the request
into `src/app/sites/[site]/…`:

| Visitor opens | Resolves to |
| --- | --- |
| `yourcrm.com` | the platform site |
| `acme.yourcrm.com` | tenant with slug `acme` |
| `crm.client.com` | tenant whose custom domain is `crm.client.com` |
| `yourapp.vercel.app/?tenant=acme`, `localhost:3000/?tenant=acme` | tenant `acme` (staging / local only; remembered in a cookie, `?tenant=` clears it) |

`NEXT_PUBLIC_ROOT_DOMAIN` is the platform's own host. `?tenant=` is never honored on a
production domain. The spec called the internal folder `_sites`; it is `sites` here because
App Router treats `_`-prefixed folders as private (not routable). `/sites/*` is blocked
from direct access.

## How isolation works

1. **Every tenant table has `tenant_id`** (FK, cascade delete), plus composite foreign keys
   so a deal cannot point at another tenant's contact, company or stage.
2. **Row-Level Security.** Tenant queries run in a transaction as the unprivileged
   `crm_app` role with `app.tenant_id`, `app.user_id` and `app.scope` set
   (`withTenantDb` in `src/lib/db.ts`). Policies in `src/db/migrations/0003_rls.sql` filter
   on those, so a query that forgets its tenant filter still cannot cross tenants, and a
   sales rep (`scope = own`) only reaches contacts and deals they own.
3. **One way in.** Pages, Server Actions and Route Handlers start from
   `requireTenantContext()` (`src/lib/context.ts`): host → tenant, cookie → session,
   session → membership. Mutations go through `runTenantAction` (`src/lib/action.ts`):
   Zod validation, role check, serializable result.
4. **Files.** Object keys are `tenants/{tenant_id}/…`. Documents are private and reached
   only through short-lived presigned URLs issued after the membership check.

`npm run db:verify-rls` exercises 1–2 against the live database.

## Roles

| Role | Can |
| --- | --- |
| Owner / Admin | Everything in the workspace: settings, branding, team, billing |
| Manager | See and assign all records, analytics for the team, import/export, delete |
| Sales rep | Work their own contacts, deals and tasks (configurable to see all) |
| Super admin | Platform-level tenant management at `<root>/admin` (`SUPER_ADMIN_EMAILS`) |

Rules live in `src/lib/permissions.ts`.

## Project layout

```
src/proxy.ts                     host → tenant routing
src/app/                         platform pages (landing, signup, admin) + API routes
src/app/sites/[site]/(auth)/     tenant login, invite acceptance, password reset
src/app/sites/[site]/(app)/      the signed-in app (thin route files)
src/features/<feature>/          UI, queries and Server Actions per feature
src/lib/                         db, auth, tenancy, permissions, plans, storage, email
src/db/                          Drizzle schema + SQL migrations
scripts/                         seed + RLS verification
```

## Optional integrations

Each is off until its env vars are set (see `.env.example`); the app says so in the UI
rather than failing.

- **Google sign-in:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- **Email (Resend):** `RESEND_API_KEY`, `EMAIL_FROM`. Without it, invite and magic-link
  emails are printed to the server console.
- **Razorpay:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`. Billing is prepaid: a workspace pays
  for 30 days of a plan with a one-time Razorpay order (Orders API; the Subscriptions
  product is not needed). Nothing auto-renews; when the period ends the workspace drops to
  Starter limits until it pays again. Prices and currency live in `src/lib/plans.ts`.
  Optional `RAZORPAY_WEBHOOK_SECRET` + webhook `https://<root>/api/razorpay/webhook` (event
  `order.paid`) so a payment still counts if the tab is closed before it is confirmed.
- **Vercel Domains API:** `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID`, so a
  tenant saving a custom domain attaches it to the project.
- **Public assets bucket:** `AWS_S3_PUBLIC_BUCKET_NAME`, `NEXT_PUBLIC_ASSET_BASE_URL` for
  logos/favicons. Without it they are served from the private bucket by `/api/branding`.

## Performance: keep the app next to the database

Every tenant query is a short transaction (open with RLS context, query, commit), so the
network distance between the app and Postgres is paid about three times per query. With
both in the same region that is a few milliseconds. Run the Vercel functions in the
region of the Neon project (for example Neon `us-east-2` with Vercel `cle1`/`iad1`), or
create the Neon project in the region closest to your users and put the functions there.
Developing from another continent against a remote database will feel slow for the same
reason; that is distance, not the app.

## Deploying (Vercel + Neon)

1. Connect the Neon integration so each preview deployment gets its own database branch;
   run `npm run db:migrate` (and optionally `db:seed`) against the branch.
2. Staging on `*.vercel.app`: set `NEXT_PUBLIC_ROOT_DOMAIN` to the deployment host and open
   `https://<host>/login?tenant=demo-org`.
3. Production: add `yourcrm.com` and the wildcard `*.yourcrm.com` to the Vercel project,
   set `NEXT_PUBLIC_ROOT_DOMAIN=yourcrm.com`, switch `DATABASE_URL` and the storage
   credentials to the production branch, and set a fresh `BETTER_AUTH_SECRET`.

AI suggestion and duplicate actions can take up to ~60 s (`maxDuration = 60` on the Data quality and contact pages); plans with a lower function limit cut them off.
