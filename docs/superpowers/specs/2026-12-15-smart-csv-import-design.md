# Smart CSV Import — Design

Date: 2026-12-15
Status: Draft, awaiting approval
Size: medium change (one feature folder, one small migration, one new dependency, one new server module)

## Why

Contact imports fail or need manual work when a spreadsheet uses headers the
import doesn't recognise ("Primary Contact Person", "Ph (Off)"), has messy
names and phone numbers, or holds people who are already in the CRM under a
different email. The goal is an import that maps columns itself, cleans the
data predictably, and warns about likely duplicates. It is also the first AI
feature that can be listed on the plans.

## Goals

- Map unrecognised CSV headers to contact fields using AI. The user confirms
  the mapping on the existing mapping screen.
- Clean names and phone numbers with deterministic code.
- Flag likely duplicates against existing contacts by phone and by a similar
  name at the same company, as well as the existing exact-email check.
- Let the user choose, per flagged row, to skip it or import it anyway.

## Non-goals

- AI cleaning of every row. That is approach B, a possible later "deep clean"
  button.
- Merging duplicates. That is a separate feature, duplicate detection and
  merge.
- Auto-tagging and categorising.
- Importing companies or deals from CSV. Contacts only, as today.
- AI usage metering on plans. That arrives with the company/plan restructure.

## Anti-goals (a failure even if it works)

- Sending whole contact lists to an outside service. Only headers and at most
  5 sample rows may leave the server.
- Importing differently on two runs of the same file. Cleaning and duplicate
  rules must be deterministic.
- Writing anything the user did not see in the preview.
- Breaking the import when AI is unavailable, slow or off. It must degrade to
  today's behaviour.

## Constraints

- Next.js 16 (read `node_modules/next/dist/docs/` before writing code, per
  AGENTS.md), Drizzle + Postgres, server actions through `runTenantAction`.
- The existing pipeline stays authoritative: the browser preview is advisory,
  and the server re-validates everything in `importContacts`. That covers the
  10,000-row / 5 MB cap, the one-transaction import and the plan contact limit.
- `csv.ts` stays pure (no DB, no DOM, no network), so cleaning runs the same
  in the browser preview and on the server.
- Must work in both products: hosted SaaS and white-label deployments.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | AI maps unknown headers (headers + 5 sample rows, one call). Rules clean the data. Database matching finds duplicates. | Cheap, predictable, minimal data exposure. Odd cell values are left as typed. |
| B | AI cleans every row in batches. | Best on odd data, but slow (minutes for 10k rows), costly, non-deterministic, and sends the whole list out. |
| C | No AI: more aliases and fuzzy header matching. | Free and fast, but still misses unusual headers and gives nothing AI to sell. |

The user picked A.

## Design

### 1. AI-assisted column mapping

- Flow: upload → `autoMapColumns` (unchanged) runs first. If any column with
  a non-empty header is still unmapped **and AI is available**, the dialog
  calls a new server action `suggestColumnMapping`.
- Input to the action: the header list, up to 5 sample rows (cells truncated
  to ~100 chars), and the target list from `importTargets(defs)`, which
  includes custom fields.
- The server calls Claude with structured output: one entry per column with a
  target key or null and a confidence of high or low.
- The server validates the reply. It drops unknown keys, never overrides a
  column the rules already mapped, and assigns each target at most once.
  Running the result through `mappingProblems` must not make things worse.
- UI: AI-filled columns show an "AI suggested" badge on the existing mapping
  screen. Low-confidence suggestions are pre-selected but highlighted. The
  user can change any of them. A spinner shows on the mapping step while the
  call runs. If the call fails or takes longer than ~10 s, the dialog keeps
  the rule mapping and shows a quiet note: "Couldn't suggest the remaining
  columns."
- Permission: same as import (`records.import`). Rate limit the action per
  user, using the existing `rateLimits` table where it fits.

### 2. Deterministic cleaning (in `csv.ts`, pure)

- **Phone:** parse with `libphonenumber-js` (new dependency) using a default
  country from company settings (new `settings.import.defaultCountry`,
  default `IN`). A valid number is stored in E.164 (`+919876543210`). An
  unparseable number is kept as typed, trimmed, and is **not** an error.
- **Names:** collapse whitespace. Fix the casing only when a name is entirely
  upper or lower case ("RAVI KUMAR" → "Ravi Kumar"). Mixed case is left alone
  ("McDonald", "DeSouza"). The existing full-name split stays.
- **Email:** unchanged (already lower-cased and validated).
- The preview shows cleaned values. Where cleaning changed a value, the
  original appears on hover.

### 3. Duplicate flags

- Existing behaviour stays: exact email, within the file and against the
  database. Matches are skipped and reported.
- New: a server action `findImportDuplicates`, called when the preview step
  opens. It receives the cleaned valid rows (name, phone, company) and returns
  the likely matches per row:
  - **Phone match:** the E.164 phone equals an existing contact's phone,
    compared after normalising stored phones the same way.
  - **Name match:** same company name (case-insensitive) **and** a full-name
    similarity ≥ 0.8 using Postgres `pg_trgm`.
- New migration: `create extension if not exists pg_trgm`, plus a trigram
  index on contacts' full name scoped by tenant.
- Preview: flagged rows get a "Possible duplicate of *Ravi Kumar (Acme)*"
  tag. A bulk choice sits at the top ("Skip all possible duplicates" /
  "Import them anyway"), with a per-row override. The default is **skip**.
- `importContacts` gets a new optional `skipLines: number[]` input with the
  lines the user chose to skip. It re-checks the existing email rule. It does
  not re-run the fuzzy check; the user's choice is the decision.
- Within-file duplicates by phone are flagged the same way: the later row is
  flagged against the earlier one.

### 4. AI availability and switch

- AI is available when `ANTHROPIC_API_KEY` (or another SDK credential) is set
  on the server **and** the company's `settings.ai.enabled !== false`.
- Settings → General gets an "AI assist" toggle (owner/admin only), on by
  default. The help text says headers and up to 5 sample rows are sent to
  Anthropic to suggest a mapping.
- White-label deployments without a key never show AI UI.
- A small `src/lib/ai.ts` module holds the shared client and the
  `isAiAvailable(tenant)` helper for future AI features.

### 5. Model and API

- TypeScript `@anthropic-ai/sdk` (new dependency), model `claude-opus-5-5`
  (current default), structured output via `output_config.format` with a JSON
  schema, `max_tokens` small (~2000), low effort (simple classification).
- Handle refusal and error stop reasons by falling back to the rule mapping.
  Include server-side `fallbacks` per current SDK guidance.
- The system prompt and target list are stable, and headers and samples go
  last, so prompt caching can apply when the target list is large.

## Testing

- `csv.test.ts`: phone normalisation (Indian mobile and landline, with or
  without +91, garbage input kept), name casing rules, unchanged behaviour
  when cleaning has nothing to do.
- Mapping merge logic (pure function): AI suggestions never override rule
  mappings, unknown keys are dropped, no target is used twice.
- `findImportDuplicates`: phone match, name+company match, below-threshold
  non-match, and other companies' data never matched (tenant isolation).
- `importContacts` with `skipLines`.
- No live AI calls in tests. The AI call is behind a function that tests stub.

## Decided with the user

- Build now, on the current tenant model, scoped to the CSV feature.
- Approach A.
- AI can be switched off: no server key means it is off, and there is a
  per-company toggle, on by default.

## Calls made by Claude (open to correction)

- Default phone country `IN`, configurable per company.
- Name similarity threshold 0.8, and a name match also requires the same
  company.
- Default action for flagged duplicates is **skip**.
- Unparseable phones are kept as typed, not rejected.
- AI timeout ~10 s, then silently fall back to the rule mapping.
- The AI toggle lives in Settings → General.

## Left to the builder

- Exact prompt wording and JSON schema shape.
- Where the "AI suggested" badge and the hover-for-original UI sit in the
  existing dialog components.
- Whether stored phones are normalised for comparison in SQL or the phone
  match uses a normalised expression index. Pick whichever fits the existing
  migration style.
- Rate-limit numbers for `suggestColumnMapping`.
