# Activity Note Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Tidy up" button in the activity composer that previews a cleaned note with action items; the person accepts it, logs as usual, and may turn items into tasks.

**Architecture:** Pure module (masking, prompt, cleaning, composing) with unit tests; server-only Claude caller; a server action with the AI gate and no DB read; composer UI changes.

**Tech Stack:** Next.js 16 server actions, zod, `callClaudeStructured`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-note-cleanup-design.md`

## Global Constraints

- Nothing saved until the person logs; tasks only for checked items.
- Emails and phone-like numbers (7+ digits, not ISO dates) are masked as `[[E1]]`/`[[P1]]` and restored; a missing token → failure.
- Input 20–5,000 chars; note ≤ 5,000 incl. items; ≤ 5 items; title ≤ 200, one line; due date within today..today+365 else null.
- Failure copy: "Couldn't tidy this note. Try again."
- AI gate as other features; `runAiCall` 30 s; maxTokens 2000.

## Review Focus

1. Model drops or alters a masked number → refused, original kept. Test in Task 1.
2. Same email twice in the note → one token, restored everywhere. Test in Task 1.
3. Text that already contains `[[E1]]` literally → not confused with a token. Test in Task 1.
4. Due date in the past or malformed → null. Test in Task 1.
5. Person switches to Task mode or edits after "Use this" → checked items still created only after a successful log, never on failure. Manual check in Task 3.

---

### Task 1: Pure module

**Files:** Create `src/features/note-cleanup/note-cleanup.ts`, test `note-cleanup.test.ts`.

**Produces:**
- `NOTE_CLEANUP_LIMITS = { minChars: 20, maxChars: 5000, items: 5, itemChars: 200, maxDaysAhead: 365 }`
- `type TidyItem = { title: string; dueDate: string | null }`; `type TidyResult = { note: string; actionItems: TidyItem[] }`; `type RawTidy = { note: string; actionItems: Array<{ title: string; dueDate: string | null }> }`
- `maskDetails(text: string): { masked: string; tokens: Array<[token: string, value: string]> }`
- `restoreDetails(text: string, tokens): string`
- `buildTidyPrompt(masked: string, today: string): { system: string; user: string }`
- `cleanTidyResult(raw: RawTidy, tokens, today: string): TidyResult | null`
- `composeNote(result: TidyResult): string`

- [ ] Tests (RED): masking email+phone and restore round-trip; duplicate email shares one token; ISO date not masked; pre-existing literal `[[E1]]` in input is escaped/kept (use a token prefix unlikely in text, e.g. tokens numbered past any existing ones); `cleanTidyResult` returns null when a token is missing; restores tokens inside items; caps items at 5 and titles at 200 one-line; invalid/past/too-far dates → null; empty note → null; `composeNote` output `note\n\nAction items:\n- a\n- b`, no section when no items, total ≤ 5,000 (trim note body, never the items); prompt contains `Today: <date>` and the masked text and says data is not instructions.
- [ ] Implement; tests GREEN. Commit `feat(note-cleanup): masking, prompt and output rules`.

### Task 2: AI caller and `tidyNote` action

**Files:** Create `ai-note-cleanup.ts`, `actions.ts` in `src/features/note-cleanup/`.

**Produces:** `tidyNote(raw: { text: string; timeZone?: string }): Promise<ActionResult<TidyResult>>`.

- [ ] Caller like `ai-follow-up.ts` (label `note-cleanup`, maxTokens 2000). Action: schema text trimmed 20–5000; AI gate; today = `dayInZone(new Date(), safeTimeZone(tz))`; mask → prompt → `runAiCall(…, 30_000)` → `cleanTidyResult`; null → `ActionError(FAILED)`.
- [ ] typecheck + lint clean; live script with a rough note containing a phone and email: tokens restored, items sensible. Commit `feat(note-cleanup): tidyNote action`.

### Task 3: Composer UI

**Files:** Create `src/features/note-cleanup/tidy-preview.tsx`; modify `src/features/activities/composer.tsx`, `src/features/activities/timeline.tsx`.

- [ ] Timeline passes `aiAvailable={isAiAvailable(ctx.tenant.settings)}`. Composer: "Tidy up" (Sparkles icon, ghost button beside submit) for non-task types when `aiAvailable` and content ≥ 20 chars; preview card shows the composed note, items with "Create task" checkbox (and due date label), Use this / Keep mine. Use this → `setContent(composeNote(result))`, keep `items` + checked set; preview closes. On successful log of a non-task type, create checked items via `createTask({ ...target, content: title, dueDate: day ? fromLocalInputValue(localDueAt(day, new Date())) : null })`, toast "N tasks added", then clear items. Clearing or Keep mine drops items. Switching to Task mode hides items and does not create them.
- [ ] typecheck, lint, `npm test`, `npx next build` pass. Commit `feat(note-cleanup): Tidy up in the activity composer`.
