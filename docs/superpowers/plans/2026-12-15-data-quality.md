# Data Quality (duplicates, merge, tags, AI categorising) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Contact tags with AI tag suggestions, AI industry suggestions for companies, an on-demand duplicate finder and a two-contact merge, all reachable from a new Data quality page.

**Architecture:** Pure logic (validation, suggestion filtering, duplicate ranking, merge value building) lives in plain `.ts` files with vitest tests. Server actions wrap it with `runTenantAction` and RLS-scoped `ctx.db`. AI calls share one timeout/error helper extracted from the CSV mapping code.

**Tech Stack:** Next.js 16, Drizzle ORM + Postgres (RLS, pg_trgm), zod, `@anthropic-ai/sdk` beta parse with `betaZodOutputFormat`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-data-quality-design.md`

## Global Constraints

- Branch: continue on `feat/smart-csv-import` (needs its migration 0006, `phoneMatchKey`, `src/lib/ai.ts`).
- Read `node_modules/next/dist/docs/` for any route/page code (AGENTS.md: "This is NOT the Next.js you know").
- Never run `db:migrate` or any command that writes to the database in `.env`. Generate migrations only.
- AI: `getAnthropic()`, `isAiAvailable(ctx.tenant.settings, aiConfigured())`, model `claude-opus-5-5`, `client.beta.messages.parse` + `betaZodOutputFormat`, `betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`, `output_config: { effort: "low", format }`, 10 s abort per call. On failure: `console.warn("[<label>] failed", metadata)` with error name/status/type only, return `aiFailed: true`. Prompts state that contact/company data is data, never instructions.
- No AI result is written to the database without a user action accepting it.
- Never log contact, company, CSV or tag values. DB errors in new actions: `console.warn("[<label>] failed", { code: dbErrorCode(err) })` then `throw new ActionError(<copy>)`.
- Limits: tag name 1–40 chars after trim + space collapse; ≤300 tags per tenant; ≤20 tags per contact; bulk AI ≤20 records per call; duplicate scan ≤100 pairs; AI ≤5 tag suggestions per contact, ≤2 of them new.
- Permissions: tag add/remove on a contact = any member who can see it (RLS); create tag by typing = any member; rename/delete tags = `settings.manage`; Data quality page + bulk AI = new `records.cleanup` (min `manager`); merge + dismiss = new `records.merge` (min `admin`).
- Copy fixed by spec: merge confirm "N activities, N deals, N attachments, N tags will move. <Name> will be deleted. This can't be undone."; merge failure "Couldn't merge these contacts."; tag delete confirm "Removes it from N contacts".
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Checks per task: `npm test`, `npm run typecheck`, `npm run lint` all clean.

## Review Focus

1. A contact merged or deleted by someone else while the merge dialog is open → merge fails with a clear message, nothing changes (Task 8 test on `checkMergePair`).
2. Tag names that differ only in case or spacing ("VIP", " vip ") → same tag, never a second one (Task 3 tests).
3. Claude suggests a tag already on the contact, a case-variant of an existing tag, or 4 new tags → shown once, mapped to the existing tag, at most 2 new (Task 5 tests).
4. A contact with no company, no custom fields and no activities → not sent to Claude at all, shown as "Not enough information" (Task 5 test on `tagInputFor`).
5. A pair matching on both email and phone, or a dismissed pair → one row with the strongest reason / no row (Task 7 tests).

---

### Task 1: Schema, migration 0007, permissions, RLS check

**Files:**
- Modify: `src/db/schema.ts`, `src/lib/permissions.ts`, `scripts/verify-rls.ts`
- Create: `src/db/migrations/0007_data_quality.sql` (+ `meta/_journal.json`, `meta/0007_snapshot.json` via drizzle-kit)
- Test: `src/lib/core.test.ts` (or wherever `can()` is tested)

**Interfaces:**
- Produces: Drizzle tables `tags`, `contactTags`, `duplicateDismissals` (columns exactly as spec "Data (migration 0007)"); permissions `"records.cleanup"` (manager) and `"records.merge"` (admin).

- [ ] **Step 1: Failing test** — `can("manager","records.cleanup") === true`, `can("rep","records.cleanup") === false`, `can("admin","records.merge") === true`, `can("manager","records.merge") === false`.
- [ ] **Step 2: Run** `npm test` — FAIL (unknown permission / type error).
- [ ] **Step 3: Add the permissions** to `Permission` and `MIN_ROLE` with one-line doc comments.
- [ ] **Step 4: Add tables to `schema.ts`.** `tags`: unique index on `(tenant_id, lower(name))` and `(id, tenant_id)`. `contactTags`: pk `(contact_id, tag_id)`, composite FKs `(contact_id, tenant_id)` → contacts and `(tag_id, tenant_id)` → tags, both `onDelete: "cascade"`, index `(tenant_id, tag_id)`. `duplicateDismissals`: pk `(tenant_id, contact_a, contact_b)`, check `contact_a < contact_b`, composite FKs for both ids cascade. Contacts: index `contacts_tenant_email_lower_idx` on `(tenant_id, lower(email))`.
- [ ] **Step 5: Generate** `node --env-file=.env node_modules/drizzle-kit/bin.cjs generate --name data_quality` (generate reads schema only; does not touch the DB). Then append to the generated SQL, following `0003_rls.sql`: `GRANT SELECT, INSERT, UPDATE, DELETE ON tags, contact_tags, duplicate_dismissals TO crm_app`; enable RLS on all three; `tags` policy `tenant_isolation`; `contact_tags` policy tenant + `contact_id IN (SELECT id FROM contacts)`; `duplicate_dismissals` policy tenant + both `contact_a` and `contact_b IN (SELECT id FROM contacts)`.
- [ ] **Step 6: Extend `scripts/verify-rls.ts`** so another tenant's `tags`, `contact_tags` and `duplicate_dismissals` rows are invisible (same shape as existing checks). Do not run it.
- [ ] **Step 7: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 8: Commit** `feat(data-quality): tags, duplicate dismissals and merge permissions schema`.

### Task 2: Shared AI call helper

**Files:**
- Create: `src/lib/ai-call.ts`, `src/lib/ai-call.test.ts`
- Modify: `src/features/csv/ai-mapping.ts` (use the helper; behaviour unchanged)

**Interfaces:**
- Produces:
  - `export type AiOutcome<T> = { ok: true; value: T } | { ok: false }`
  - `export async function runAiCall<T>(label: string, call: (signal: AbortSignal) => Promise<T | null>, timeoutMs = 10_000): Promise<AiOutcome<T>>` — `null`, throw or timeout → `{ ok: false }` and one `console.warn` (`"[label] timed out"` or `"[label] failed", aiErrorMetadata(err)`); aborts the signal on timeout.
  - `export function aiErrorMetadata(err: unknown): { name?: string; status?: number; type?: string }` (moved from ai-mapping).

- [ ] **Step 1: Failing tests** — resolves value → `{ok:true,value}`; resolves null → `{ok:false}`; throws `{status:500,error:{error:{type:"api_error"}},message:"secret row"}` → `{ok:false}` and warn called with `{status:500,type:"api_error"}` and no `"secret row"` anywhere in warn args; never-resolving call with `timeoutMs` 20 → `{ok:false}` and signal aborted.
- [ ] **Step 2: Run** `npx vitest run src/lib/ai-call.test.ts` — FAIL.
- [ ] **Step 3: Implement**; keep this file free of `server-only` so it is testable; refactor `suggestMapping` to call `runAiCall("ai-mapping", ...)`.
- [ ] **Step 4: Run** full `npm test` (existing ai-mapping tests must still pass), typecheck, lint.
- [ ] **Step 5: Commit** `refactor(ai): share timeout and safe error logging for AI calls`.

### Task 3: Tags core (pure + queries + actions)

**Files:**
- Create: `src/features/tags/tags.ts`, `src/features/tags/tags.test.ts`, `src/features/tags/queries.ts`, `src/features/tags/actions.ts`

**Interfaces:**
- Produces (pure, `tags.ts`):
  - `export const TAG_LIMITS = { nameMax: 40, perTenant: 300, perContact: 20 }`
  - `export function normalizeTagName(raw: string): string` — trim, collapse inner whitespace.
  - `export function tagNameError(raw: string): string | null` — `"Enter a tag name."` when empty, `"Use 40 characters or fewer."` when long.
  - `export function findTagByName<T extends { name: string }>(tags: T[], raw: string): T | undefined` — case-insensitive on normalized names.
  - `export type Tag = { id: string; name: string }`
- Produces (server):
  - `queries.ts`: `listTags(ctx): Promise<Array<Tag & { contactCount: number }>>` (name order); `tagsForContacts(ctx, contactIds: string[]): Promise<Map<string, Tag[]>>`.
  - `actions.ts`: `addContactTag(raw: { contactId: string; tagId?: string; name?: string }): Promise<ActionResult<Tag>>` (exactly one of tagId/name; name → reuse existing via `findTagByName` else create, enforcing `perTenant`; enforce `perContact`; `on conflict do nothing`); `removeContactTag(raw: { contactId; tagId })`; `renameTag(raw: { tagId; name })` (`settings.manage`; rename onto another existing name → `"A tag with that name already exists."`); `deleteTag(raw: { tagId })` (`settings.manage`). All revalidate contact paths.

- [ ] **Step 1: Failing tests** — `normalizeTagName("  hot   lead ") === "hot lead"`; `tagNameError("   ") === "Enter a tag name."`; `tagNameError("x".repeat(41)) === "Use 40 characters or fewer."`; `tagNameError("x".repeat(40)) === null`; `findTagByName([{id:"1",name:"VIP"}], " vip ")?.id === "1"`; `findTagByName([{id:"1",name:"VIP"}], "VIPs") === undefined`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** pure helpers, then queries and actions (zod uuid ids; DB unique-violation on create from a race → re-select and reuse).
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 5: Commit** `feat(tags): tag storage and contact tag actions`.

### Task 4: Tags UI (contact page, list, filter, settings)

**Files:**
- Create: `src/features/tags/tag-editor.tsx`, `src/features/tags/tag-chips.tsx`, `src/features/settings/tags-settings.tsx`, `src/app/sites/[site]/(app)/settings/tags/page.tsx`
- Modify: `src/features/contacts/contact-detail.tsx`, `src/features/contacts/contacts-view.tsx`, `src/features/contacts/queries.ts` (`ContactFilters.tagId`, `parseContactFilters` reads `?tag=` as uuid, condition `EXISTS (select 1 from contact_tags where contact_id = contacts.id and tag_id = ?)`, `hasContactFilters` includes it), `src/features/contacts/list-parts.tsx`, `src/features/settings/settings-nav.tsx`
- Test: `src/features/contacts/search.test.ts` or new `queries.test.ts` for `parseContactFilters`

**Interfaces:**
- Consumes: Task 3 queries/actions.
- Produces: `<TagChips tags={Tag[]} max={3} />` (shows "+N"), `<TagEditor contactId tags allTags canSuggest />` — `canSuggest` slot is filled by Task 5.

- [ ] **Step 1: Failing test** — `parseContactFilters({ tag: "<valid uuid>" }).tagId` equals it; `parseContactFilters({ tag: "nope" }).tagId === null`; `hasContactFilters` true with only tagId.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** filter parsing/condition; list rows load tags with one `tagsForContacts` call per page; toolbar gets a "Tag" filter from `listTags`.
- [ ] **Step 4: Implement** `TagEditor` (chips with remove ×, combobox searching existing tags, Enter creates via `addContactTag({name})`, inline error from action) on the contact page; Settings → Tags page (`requirePermission("settings.manage")`), rename inline, delete with confirm "Removes it from N contacts".
- [ ] **Step 5: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 6: Commit** `feat(tags): tag editor, list chips, tag filter and settings page`.

### Task 5: AI tag suggestions

**Files:**
- Create: `src/features/data-quality/tag-suggest.ts`, `src/features/data-quality/tag-suggest.test.ts`, `src/features/data-quality/ai-tags.ts` (server-only caller), `src/features/data-quality/actions.ts`
- Modify: `src/features/tags/tag-editor.tsx` (Suggest button + suggestion chips)

**Interfaces:**
- Consumes: `runAiCall` (Task 2), `normalizeTagName`, `tagNameError`, `findTagByName`, `TAG_LIMITS` (Task 3), `addContactTag` (Task 3, used by the UI to accept).
- Produces:
  - `export type TagInput = { company: string | null; industry: string | null; emailDomain: string | null; fields: Array<[string, string]>; notes: string[] }`
  - `export function tagInputFor(c: { email: string | null; companyName: string | null; industry: string | null; customFields: Record<string, unknown>; fieldLabels: Record<string,string>; activities: string[] }): TagInput | null` — caps: ≤10 fields ≤100 chars, ≤5 notes ≤300 chars; email → domain only; returns null when every part is empty.
  - `export type TagSuggestion = { name: string; tagId: string | null; reason: string }`
  - `export function filterTagSuggestions(raw: Array<{ name: string; reason: string }>, existing: Tag[], onContact: Tag[]): TagSuggestion[]`
  - Action `suggestContactTags(raw: { contactIds: string[] }): Promise<ActionResult<{ results: Record<string, TagSuggestion[] | "no-info">; aiFailed: boolean }>>` — 1–20 ids; AI unavailable → `ActionError("AI suggestions are turned off.")`; single contact allowed for any member; >1 id requires `records.cleanup`; one Claude call for all contacts with input; prompt never contains names, phone or full email.

- [ ] **Step 1: Failing tests**
  - `tagInputFor({ email: "ravi@acme.io", companyName: null, industry: null, customFields: {}, fieldLabels: {}, activities: [] })` → `{ emailDomain: "acme.io", ... }` and serialised result does not contain `"ravi"`.
  - `tagInputFor` with all empty → `null`.
  - notes: 7 activities of 400 chars → 5 notes, each length 300.
  - `filterTagSuggestions([{name:"vip",reason:"r"}], [{id:"t1",name:"VIP"}], [])` → `[{ name:"VIP", tagId:"t1", reason:"r" }]`.
  - suggestion of a tag already on contact is dropped.
  - 4 new names → only first 2 kept; 7 suggestions total → ≤5 kept.
  - names failing `tagNameError` dropped; duplicates (case-insensitive) collapsed.
- [ ] **Step 2: Run** `npx vitest run src/features/data-quality` — FAIL.
- [ ] **Step 3: Implement** pure functions, caller (zod reply `{ contacts: [{ id, tags: [{ name, reason }] }] }`, ids are short indexes like `"c1"` mapped server-side, not DB ids), and action. Load contacts via `ctx.db` (RLS), last 5 activities per contact, tenant tags (≤300).
- [ ] **Step 4: UI** — when `aiAvailable`, "Suggest tags" on the contact page; chips "Add" each (calls `addContactTag`), new ones labelled "new"; `aiFailed` → "Couldn't get suggestions. Try again."; `"no-info"` → "Not enough information on this contact to suggest tags."
- [ ] **Step 5: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 6: Commit** `feat(data-quality): AI tag suggestions for contacts`.

### Task 6: AI industry suggestions for companies

**Files:**
- Create: `src/features/data-quality/industry-suggest.ts`, `src/features/data-quality/industry-suggest.test.ts`, `src/features/data-quality/ai-industry.ts`
- Modify: `src/features/data-quality/actions.ts`

**Interfaces:**
- Consumes: `runAiCall` (Task 2).
- Produces:
  - `export type IndustrySuggestion = { companyId: string; industry: string; confidence: "high" | "low" }`
  - `export function filterIndustrySuggestions(raw: Array<{ ref: string; industry: string | null; confidence: "high" | "low" }>, refs: Map<string, string>, known: string[]): IndustrySuggestion[]` — drops unknown refs, null/empty, >60 chars; case-insensitive match to a `known` value adopts its spelling.
  - Action `listCompaniesWithoutIndustry(): Promise<ActionResult<Array<{ id; name; domain }>>>` (`records.cleanup`, ≤20, oldest first).
  - Action `suggestIndustries(raw: { companyIds: string[] }): Promise<ActionResult<{ suggestions: IndustrySuggestion[]; aiFailed: boolean }>>` (`records.cleanup`, 1–20; input name + domain only; known = distinct tenant industries ≤100).
  - Action `setCompanyIndustries(raw: { items: Array<{ companyId: string; industry: string }> }): Promise<ActionResult<{ updated: number }>>` (`records.cleanup`, ≤20, industry 1–60 chars trimmed; only updates rows whose industry is still null/empty).

- [ ] **Step 1: Failing tests** — known `["Software"]` + raw `"software"` → `"Software"`; unknown ref dropped; 61-char industry dropped; null dropped; confidence preserved.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** pure, caller, actions.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 5: Commit** `feat(data-quality): AI industry suggestions for companies`.

### Task 7: Duplicate finder and dismissals

**Files:**
- Create: `src/features/data-quality/duplicates.ts`, `src/features/data-quality/duplicates.test.ts`
- Modify: `src/features/data-quality/actions.ts`

**Interfaces:**
- Consumes: migration 0006 indexes; `dbErrorCode` from `src/features/csv/db-error.ts`.
- Produces:
  - `export type DuplicateReason = "email" | "phone" | "name"`
  - `export type DuplicatePair = { a: string; b: string; reason: DuplicateReason }` (`a < b`)
  - `export function orderPair(x: string, y: string): [string, string]`
  - `export function collapsePairs(rows: DuplicatePair[], dismissed: Set<string>, limit = 100): DuplicatePair[]` — one per `a|b` key with strongest reason (email > phone > name), dismissed keys `"a|b"` removed, sorted by reason strength, capped.
  - Action `findContactDuplicates(): Promise<ActionResult<{ pairs: Array<DuplicatePair & { contacts: [DupContact, DupContact] }> }>>` (`records.cleanup`) where `DupContact = { id; name; email; phone; companyName; createdAt: string }`. SQL: three self-joins on `contacts` within tenant via `ctx.db`, `c1.id < c2.id`: `lower(email)` equal and non-empty; phone key `right(regexp_replace(coalesce(phone,''),'\D','','g'),10)` equal, length ≥7, `phone !~* '[a-z]'`; `similarity(lower(first||' '||last), ...) >= 0.8` with `%` predicate and same non-null `company_id`. Each branch `LIMIT 300`. Then `collapsePairs`. DB error → log code only, `ActionError("Couldn't check for duplicates.")`.
  - Action `dismissDuplicate(raw: { a: string; b: string }): Promise<ActionResult>` (`records.merge`; ordered; `on conflict do nothing`).

- [ ] **Step 1: Failing tests** — `orderPair("b","a")` → `["a","b"]`; email+phone rows for same pair → one `email` row; dismissed `"a|b"` removed; 150 rows → 100; order email before phone before name.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** pure, then actions.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 5: Commit** `feat(data-quality): find duplicate contacts and dismiss false matches`.

### Task 8: Merge two contacts

**Files:**
- Create: `src/features/data-quality/merge.ts`, `src/features/data-quality/merge.test.ts`
- Modify: `src/features/data-quality/actions.ts`

**Interfaces:**
- Consumes: `logSystemActivity` (`src/features/activities/log.ts`), `dbErrorCode`.
- Produces:
  - `export type MergeField = "firstName" | "lastName" | "email" | "phone" | "companyId" | "ownerId" | \`custom:${string}\``
  - `export type MergeContact = { id; firstName; lastName; email: string|null; phone: string|null; companyId: string|null; ownerId: string|null; customFields: Record<string, unknown>; createdAt: Date }`
  - `export function mergeFields(a: MergeContact, b: MergeContact): MergeField[]` — the six core fields plus `custom:<key>` for every key on either.
  - `export function defaultChoices(kept: MergeContact, other: MergeContact): Record<MergeField, "kept" | "other">` — `"other"` only where kept value is empty (null, "" or missing custom key) and other's is not.
  - `export function mergedValues(kept, other, choices): { firstName; lastName; email; phone; companyId; ownerId; customFields }` — missing choice = `"kept"`; first/last name never become empty.
  - `export function checkMergePair(keptId: string, otherId: string, found: MergeContact[]): string | null` — same id → `"Pick two different contacts."`; either not in `found` → `"One of these contacts no longer exists. Refresh and try again."`.
  - Action `mergePreview(raw: { keptId; otherId }): Promise<ActionResult<{ kept: MergeContact; other: MergeContact; counts: { activities; deals; attachments; tags } }>>` (`records.merge`).
  - Action `mergeContacts(raw: { keptId; otherId; choices: Record<string, "kept" | "other"> }): Promise<ActionResult<{ keptId: string }>>` (`records.merge`) — one `ctx.db` transaction in spec order (re-read both `FOR UPDATE`, `checkMergePair`, update kept, move activities/deals/attachments, union tags, delete other, `logSystemActivity` on kept with `{ mergedContactId, mergedName, fields }` where `fields` lists field names taken from other — names only, no values). Unknown choice keys ignored. DB error → log code only, `ActionError("Couldn't merge these contacts.")`. Revalidate contacts paths.

- [ ] **Step 1: Failing tests**
  - `defaultChoices` kept email null, other email set → `email: "other"`; both set → `"kept"`.
  - custom key only on other → `mergeFields` includes `custom:<key>` and `mergedValues` (default choices) keeps other's value.
  - choice `firstName: "other"` with other firstName `""` → kept's firstName.
  - `checkMergePair("x","x",[])` → `"Pick two different contacts."`; `checkMergePair("a","b",[contactA])` → `"One of these contacts no longer exists. Refresh and try again."`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** pure, then actions.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 5: Commit** `feat(data-quality): merge two contacts`.

### Task 9: Data quality page — Duplicates tab and merge dialog

**Files:**
- Create: `src/app/sites/[site]/(app)/data-quality/page.tsx`, `src/features/data-quality/data-quality-view.tsx`, `src/features/data-quality/duplicates-tab.tsx`, `src/features/data-quality/merge-dialog.tsx`
- Modify: `src/components/shell/nav-items.ts` (`{ href: "/data-quality", label: "Data quality", icon: Sparkles, permission: "records.cleanup" }` after Tasks)

**Interfaces:**
- Consumes: Task 7 and Task 8 actions; `tenant.aiAvailable` from workspace.
- Produces: `DataQualityView` with tabs `duplicates | tags | industries` via `?tab=`; Task 10 fills the last two.

- [ ] **Step 1: Page** — `requirePermission("records.cleanup")`; tabs; Duplicates: "Find duplicates" button → list of pairs (both contacts side by side, reason label "Same email" / "Same phone" / "Similar name, same company"); per row "Merge" and "Not a duplicate" (both only if `can(role,"records.merge")`); empty → "No possible duplicates found."
- [ ] **Step 2: Merge dialog** — loads `mergePreview`; "Keep" toggle between the two (default older); radio per `mergeFields` with `defaultChoices`; confirm step with the spec copy and counts; on success remove the pair (and any other pair containing the deleted id) and link to the kept contact.
- [ ] **Step 3: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 4: Commit** `feat(data-quality): duplicates page with merge dialog`.

### Task 10: Data quality page — AI tabs

**Files:**
- Create: `src/features/data-quality/tags-tab.tsx`, `src/features/data-quality/industries-tab.tsx`
- Modify: `src/features/data-quality/actions.ts` (add `listUntaggedContacts(): Promise<ActionResult<Array<{ id; name; companyName }>>>`, `records.cleanup`, ≤20 visible contacts with no tags, newest first), `src/features/data-quality/data-quality-view.tsx`

**Interfaces:**
- Consumes: `suggestContactTags`, `addContactTag` (Tasks 3, 5); Task 6 actions.

- [ ] **Step 1: Tags tab** — "Load untagged contacts" → table; "Suggest tags" → one `suggestContactTags` call; per contact chips with Add and "Add all"; "no-info" rows say "Not enough information"; when AI unavailable show "AI suggestions are off. Turn them on in Settings → General." and no buttons.
- [ ] **Step 2: Industries tab** — load companies without industry; "Suggest industries"; each row editable text prefilled with suggestion, checkbox pre-ticked only for `high`; "Save selected" → `setCompanyIndustries`; same AI-off note.
- [ ] **Step 3: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 4: Commit** `feat(data-quality): bulk AI tagging and industry review`.
