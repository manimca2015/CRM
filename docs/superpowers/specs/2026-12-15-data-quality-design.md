# Data quality: duplicates, merge, tags and AI categorising — design

Date: 2026-12-15. Builds on branch `feat/smart-csv-import` (reuses its phone
matching, `pg_trgm` indexes from migration 0006, and `src/lib/ai.ts`).

## Intent

Owners and staff keep their contact data clean without manual hunting:
find contacts that are really the same person and merge them; label
contacts with tags they can filter by; let Claude suggest tags and company
industries so categorising a backlog is a review job, not a typing job.

The user said "implement full feature" and "proceed" without answering the
open question on tags, so every choice below marked **(call)** is mine.

## Goals

1. **Tags** — a real feature: tenant tag list, tags on contacts, edit on the
   contact page, filter the contact list by tag, manage (rename/delete) in
   Settings.
2. **AI tag suggestions** — per contact ("Suggest tags") and in bulk for
   untagged contacts. A person accepts each suggestion; nothing is saved
   automatically.
3. **AI industry suggestions** — for companies with an empty industry, in
   bulk, accepted per row.
4. **Duplicate finder** for existing contacts — on demand, with "Not a
   duplicate" dismissal that sticks.
5. **Merge** two contacts — pick kept values per field; activities, deals,
   attachments and tags move to the kept contact; audit entry on its
   timeline.

## Non-goals

- Tags on companies or deals (contacts only) **(call)**.
- Tags column in CSV import/export **(call)**.
- Background/scheduled duplicate scans or "possible duplicate" banners on
  the contact page **(call)** — scan is on demand from the Data quality page.
- AI deciding duplicates or merges. Matching and merging are rules.
- Merging companies, or merging more than two contacts in one step.
- Undo for merge.

## Anti-goals (failure even if it works)

- Any AI result written to the database without a person accepting it.
- A merge that loses data silently: every activity, deal, attachment and tag
  of the removed contact must end on the kept one.
- A rep seeing or merging contacts they cannot see today (RLS still rules).
- CSV/contact data in server logs (same rule as the import branch).
- AI calls when the server key is absent or the tenant toggle is off.

## Constraints

- Next.js 16 (`proxy.ts`; read `node_modules/next/dist/docs/` before
  writing route code), Drizzle + Postgres RLS, `runTenantAction` /
  `ctx.db` / `ActionError`, vitest node env.
- New tables need RLS policies and `crm_app` grants in the migration, and a
  check in `scripts/verify-rls.ts`.
- Migration is generated, never applied by us (DB in `.env` may be prod).
- AI: reuse `getAnthropic()`, `isAiAvailable(settings, aiConfigured())`,
  model `claude-opus-5-5`, `client.beta.messages.parse` +
  `betaZodOutputFormat`, `effort: "low"`, 10 s abort per call, failures log
  metadata only and return `aiFailed: true`.

## Approaches considered

1. **Rules for duplicates + AI only for labels (picked)** — same split as
   CSV import approach A. Duplicate signals are exact (phone, email) or
   bounded fuzzy (trigram name at same company); explainable and free. AI
   is used where judgement on free text helps: tags and industry.
2. **AI judges duplicate pairs** — catches "Bob/Robert", but sends many
   contacts' personal data to the model on every scan, costs per scan, and
   is hard to explain. Rejected.
3. **Light tags as a custom field** (comma text) — no filtering, no
   rename, AI suggestions can't target a shared list. Rejected because the
   user asked for "full".

## Design

### Data (migration 0007)

- `tags(id uuid pk, tenant_id fk, name text, created_at)`; unique
  `(tenant_id, lower(name))`; unique `(id, tenant_id)`.
- `contact_tags(tenant_id, contact_id, tag_id, created_by text null,
  created_at)`; pk `(contact_id, tag_id)`; composite FKs to
  `contacts(id, tenant_id)` and `tags(id, tenant_id)`, both `on delete
  cascade`; index `(tenant_id, tag_id)`.
- `duplicate_dismissals(tenant_id, contact_a uuid, contact_b uuid,
  dismissed_by text null, created_at)`; pk `(tenant_id, contact_a,
  contact_b)` with `contact_a < contact_b` check; FKs cascade on contact
  delete.
- Index `contacts (tenant_id, lower(email))`.
- RLS: `tags` tenant isolation; `contact_tags` and `duplicate_dismissals`
  tenant isolation plus contact visibility (`contact_id IN (SELECT id FROM
  contacts)`, both ids for dismissals), same pattern as `activities`.
- Grants SELECT/INSERT/UPDATE/DELETE on the three tables to `crm_app`.

### Limits **(call)**

Tag name 1–40 chars after trim/space-collapse; ≤300 tags per tenant; ≤20
tags per contact. Bulk AI: ≤20 contacts or companies per call. Duplicate
scan returns ≤100 pairs.

### Permissions **(call)**

- Add tags to / remove from a contact: anyone who can see the contact
  (RLS). Create a new tag by typing: any member.
- Rename/delete tags (Settings → Tags): `settings.manage` (admin+).
- Data quality page and bulk AI: new permission `records.cleanup`,
  min role manager.
- Merge and dismiss: new permission `records.merge`, min role admin.

### Tags UI

- Contact page: tag chips under the header, × to remove, "Add tag" combobox
  (search existing, Enter creates). "Suggest tags" button when AI is
  available.
- Contact list: tag chips (first 3, "+N") in each row; toolbar filter
  `?tag=<id>` using existing `ListToolbar` filters.
- Settings → Tags: list with usage count, rename inline, delete with
  confirm ("Removes it from N contacts").

### AI tag suggestions

Input per contact, capped: company name and industry, email **domain only**
(not the address), custom field values (≤10, ≤100 chars each), last 5
activity contents (≤300 chars each). No name, no phone, no full email
**(call)**. Plus the tenant tag list (≤300 names).
Output (zod): per contact ≤5 `{ name, isNew, reason }`. Post-filter: an
existing tag matched case-insensitively becomes `isNew: false` with the
stored name; at most 2 new tags per contact; drop names failing tag
validation and tags already on the contact.
UI: suggestion chips with "Add" each; new tags marked "new". Bulk tab
"Untagged contacts": loads 20 untagged contacts, one call, table with
per-chip Add and "Add all for this contact".

### AI industry suggestions

Companies with null/empty industry, 20 per call. Input: company name and
domain only. Tenant's existing distinct industries (≤100) are offered as
preferred values. Output ≤1 industry (≤60 chars) + confidence per
company; low confidence shown but not pre-selected. Accept per row or
"Accept all high-confidence".

### Duplicate finder

Pair signals, strongest first: same lower(email); same phone key (last 10
digits, ≥7 digits, no letters — same rule as `phoneMatchKey`); name
similarity ≥0.8 and same non-null company. Exclude dismissed pairs. One
row per pair, highest signal only; ordered by signal then newer contact
first; ≤100 pairs. Rows show both contacts and the reason.

### Merge

Dialog: two columns, a radio per field (first name, last name, email,
phone, company, owner, each custom field present on either). Kept contact
defaults to the older one; each field defaults to the kept contact's value,
or the other's when the kept one is empty. Confirm step lists counts:
"N activities, N deals, N attachments, N tags will move. <Name> will be
deleted. This can't be undone."
Server, one `ctx.db` transaction: re-read both (404 if either gone),
update kept contact with chosen values, move `activities`, `deals`,
`attachments` `contact_id`, insert union of tags (`on conflict do
nothing`), delete secondary (cascades its tags/dismissals), log system
activity on kept contact with metadata `{ mergedContactId, mergedName,
fields }`. Errors: metadata-only log, `ActionError("Couldn't merge these
contacts.")`.

### Data quality page

`/data-quality` in the app nav (manager+). Tabs: Duplicates, Untagged
contacts (AI), Companies without industry (AI). AI tabs show a note and no
controls when AI is unavailable.

## Left to the builder

Component structure, exact copy beyond the strings above, chip colours,
query shapes within the rules above, test layout.
