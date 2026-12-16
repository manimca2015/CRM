# AI record summary (contacts and deals) — short design

Approved in conversation on 2026-12-16. Items marked **(call)** were proposed by
Claude and accepted with the design as a whole.

## Intent

A "Summarize" button on the contact page and the deal page. One click asks
Claude for a short brief, so a user can see where a contact or deal stands
without reading the whole timeline. This is the first of the suggested "AI on
records" features.

## Goals

- Summary panel above the activity timeline on `/contacts/[id]` and `/deals/[id]`.
- Structured result: **Status** (2–3 sentences), **Last touch** (when and what),
  **Open items** (≤3), **Risks / questions** (≤3).
- A Copy button. The result shows "Generated just now · not saved".

## Non-goals

- Storing summaries. Each click makes a fresh one **(call)**: storing needs a
  table and goes stale with the next note.
- Summaries on companies, list pages, or in bulk.
- Acting on the summary (creating tasks, drafting emails): that is features 2–3.

## Anti-goals

- Sending a contact's phone number or email address to Claude.
- Calling Claude when the workspace AI toggle is off or no server key is set.
- A user getting a summary of a record they cannot open (RLS still rules).
- Logging prompts, activity text or error messages (metadata only, as elsewhere).

## Constraints

- Reuse `isAiAvailable(settings, aiConfigured())`, `callClaudeStructured`,
  `runAiCall`, `oneLine`, `guardDb`, `runTenantAction`. No migration.
- Pages that run the action already need `maxDuration = 60` (contacts/[id] has
  it; deals/[id] needs it).
- Prompt treats record data as data, never instructions (same wording style as
  tag-suggest).

## Approaches

1. **On-demand, not stored (chosen).** A server action reads the record and
   its recent activities, calls Claude, returns the result. No migration;
   always current; costs one call per click.
2. Stored latest summary per record. Instant on revisit and shareable, but needs
   a table, RLS policy, and a staleness rule.
3. Auto-generate on page load. Every visit costs a call and slows the page; rejected.

## Design

**Input sent to Claude (call):**
- Contact: company name and industry, owner name, custom field values (≤10,
  ≤100 chars each), tag names. Contact first name only (so the summary can say
  "Ava"), never phone or email.
- Deal: title, value + currency, stage name and kind, probability, expected
  close date, contact first name, company name, owner name.
- Activities: newest 30 on the record (all types, system entries included so
  stage moves show), each `type · date · author first name · content ≤500
  chars`, plus open tasks with due dates. Today's date for relative reasoning.

**No history:** zero activities → return "no-history" without calling Claude;
the panel says "Not enough history to summarize yet."

**Output (zod):** `{ status: string, lastTouch: string | null, openItems:
string[], risks: string[] }`. Post-filter: one-line each, status ≤600 chars,
others ≤200 chars, lists capped at 3.

**Permissions:** anyone who can see the record; the action loads it under
`ctx.db` (RLS) and 404-style errors ("Not found.") when it is not visible.

**UI:** a "Summary" card at the top of the timeline column. Before a click it
shows one line of help and the Summarize button; while waiting, a skeleton;
after, the four sections, Copy, and "Summarize again". Failure: "Couldn't
summarize. Try again." Hidden entirely when AI is not available.

## Left to the builder

Exact token budget and timeout (keep under the 60 s route limit), skeleton
look, file names inside `src/features/summary/`.
