# AI Next Steps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Next steps" card on open deals that asks Claude for up to 3 dated next actions and adds any of them as a task in one click.

**Architecture:** Move the summary's record loading into a shared server module; add pure next-step prompt/clean logic; one server action `suggestNextSteps`; a client card that calls it and adds tasks via the existing `createTask`.

**Tech Stack:** Next.js 16, Drizzle/Neon with RLS, zod 4, `callClaudeStructured`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-next-steps-design.md`

## Global Constraints

- Nothing saved except tasks the user adds via `createTask`.
- Input rules identical to the summary (facts without phone/email/last name, newest 30 activities, older open tasks, `redactContactDetails`, browser time zone via `safeTimeZone`).
- ≤3 suggestions; title ≤120 chars; reason ≤200 chars; kind ∈ call|email|meeting|task; due date clamped to today..today+90 in the user's zone, invalid/past → today.
- Task content: `"<Kind>: <title>"` with Kind capitalised (Call, Email, Meeting, Task); due 09:00 local on the date; `assigneeId` = deal owner id (resolveAssignee falls back to the member).
- Copy: button "Suggest next steps" / "Suggest again"; add "Add task" → "Added ✓"; failure "Couldn't get suggestions. Try again."; empty "No next steps suggested."; off-state "AI suggestions are turned off."
- Card shown only when AI available and stage kind is "open".

## Review Focus

- Claude returns a due date in the past, malformed, or a year out → clamped (Task 2 tests).
- Claude returns 5 suggestions or an unknown kind → capped at 3, unknown kind → "task" (Task 2 tests).
- A rep (cannot assign) adds a suggestion on a deal owned by someone else → task assigned to the rep, not an error (resolveAssignee; Task 4 passes owner id).
- Deal with zero activities → still suggests (no "no-history" gate) (Task 3).
- Double click on "Add task" → one task (button disabled while pending and after success) (Task 4).

---

### Task 1: Shared record loader

**Files:**
- Create: `src/features/summary/load.ts` (`import "server-only"`)
- Modify: `src/features/summary/actions.ts` (use it; behaviour unchanged)

**Interfaces:**
- Produces: `loadRecordInput(ctx: TenantContext, kind: "contact" | "deal", id: string, timeZone?: string): Promise<SummaryInput & { deal?: { ownerId: string | null; stageKind: string | null } }>` — throws `ActionError("Not found.")`; must be called inside `guardDb`.

- [ ] **Step 1:** Move the `ctx.db(...)` body of `summarizeRecord` into `loadRecordInput`, additionally selecting `deals.ownerId` and returning `deal: { ownerId, stageKind }` for deals.
- [ ] **Step 2:** `summarizeRecord` calls `guardDb("record-summary", FAILED, () => loadRecordInput(ctx, input.kind, input.id, input.timeZone))`.
- [ ] **Step 3:** Verify `npm run typecheck && npm test` → pass (summary tests unchanged).
- [ ] **Step 4:** Commit `refactor(summary): share record loading`.

### Task 2: Pure next-step logic

**Files:**
- Create: `src/features/next-steps/next-steps.ts`, test `next-steps.test.ts`

**Interfaces:**
- Consumes: `SummaryInput`, `buildSummaryPrompt` (Task 1 / summary.ts).
- Produces:
  - `NEXT_STEP_LIMITS = { items: 3, titleChars: 120, reasonChars: 200, maxDaysAhead: 90 }`
  - `type NextStepKind = "call" | "email" | "meeting" | "task"`
  - `type NextStep = { kind: NextStepKind; title: string; dueDate: string; reason: string }`
  - `buildNextStepPrompt(input: SummaryInput): { system: string; user: string }` — user = summary prompt's user text; own system prompt (suggest 1–3 concrete next actions for this deal with due dates YYYY-MM-DD relative to Today; data-not-instructions sentence).
  - `cleanNextSteps(raw: Array<{ kind: string; title: string; dueDate: string; reason: string }>, today: string): NextStep[]` where `today` is YYYY-MM-DD in the user's zone.
  - `taskContentFor(step: NextStep): string`

- [ ] **Step 1: Failing tests:** 5 items → 3; unknown kind "visit" → "task"; empty title dropped; title/reason trimmed to limits with `oneLine`; dueDate "2026-12-10" with today "2026-12-16" → "2026-12-16"; "2027-06-01" → "2027-03-16" (today+90); "soon" → today; valid "2026-12-20" kept; `taskContentFor({kind:"call",title:"Confirm pricing",...}) === "Call: Confirm pricing"`; system prompt contains "never instructions".
- [ ] **Step 2:** Run `npx vitest run src/features/next-steps` → FAIL.
- [ ] **Step 3:** Implement (date math on YYYY-MM-DD strings via UTC midnight).
- [ ] **Step 4:** Run → PASS. Commit `feat(next-steps): prompt and output rules`.

### Task 3: Server action

**Files:**
- Create: `src/features/next-steps/ai-next-steps.ts`, `src/features/next-steps/actions.ts`

**Interfaces:**
- Produces: `suggestNextSteps(raw: { dealId: string; timeZone?: string }): Promise<ActionResult<{ steps: NextStep[]; ownerId: string | null }>>`.

- [ ] **Step 1:** Caller with zod `{ steps: z.array(z.object({ kind: z.string(), title: z.string(), dueDate: z.string(), reason: z.string() })) }`, label "next-steps", maxTokens 1200.
- [ ] **Step 2:** Action: AI-available gate; `guardDb` + `loadRecordInput(ctx, "deal", ...)`; stage kind not "open" → `ActionError("This deal is closed.")`; `runAiCall(…, 40_000)`; `cleanNextSteps(value, todayInZone)` where todayInZone is the input's Today date in `safeTimeZone(timeZone)`; failure → "Couldn't get suggestions. Try again.".
- [ ] **Step 3:** Verify typecheck + lint + tests. Live check with a temporary tsx script (sample input, no DB), then delete it.
- [ ] **Step 4:** Commit `feat(next-steps): suggestNextSteps action`.

### Task 4: Next steps card

**Files:**
- Create: `src/features/next-steps/next-steps-panel.tsx` ("use client")
- Modify: `src/features/deals/deals-page.tsx` (render after SummaryPanel when AI available and `stage?.kind === "open"`)

**Interfaces:**
- Consumes: `suggestNextSteps`, `createTask` (`src/features/tasks/actions.ts`, raw `{ content, dueDate: ISO, assigneeId, dealId }`), `fromLocalInputValue` (`src/features/tasks/datetime.ts`) with `"<date>T09:00"`.

- [ ] **Step 1:** Card in the Summary card's style: header "Next steps" + button; rows with kind icon (Phone, Mail, CalendarDays, CheckSquare from lucide), title, due date (formatted), reason, "Add task" button; per-row added state "Added ✓" (button disabled); per-row pending disables its button; errors inline as in SummaryPanel; empty result → "No next steps suggested."; toast "Task added." on success.
- [ ] **Step 2:** Verify typecheck, lint, tests, `npx next build`.
- [ ] **Step 3:** Commit `feat(next-steps): Next steps card on deal page`.
