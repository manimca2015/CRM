# AI next-step suggestions on deals — short design

Approved in conversation on 2026-12-16. Items marked **(call)** were proposed
by Claude and accepted with the design as a whole.

## Intent

On the deal page, Claude suggests what to do next and by when; one click turns
a suggestion into a real task on the deal. Feature 2 of the "AI on records" list.

## Goals

- "Next steps" card on `/deals/[id]` under the Summary card, shown only when AI
  is available and the deal's stage kind is `open`.
- "Suggest next steps" returns up to 3 suggestions: `{ kind: call | email |
  meeting | task, title, dueDate (YYYY-MM-DD), reason }`.
- "Add task" creates a task on the deal through the existing `createTask`:
  content `"<Kind>: <title>"` (e.g. "Call: confirm pricing with Hank"), due at
  09:00 local time on the suggested date, assignee = deal owner when the member
  may assign (`resolveAssignee` decides), else the member. The suggestion then
  shows "Added ✓"; the timeline refreshes.

## Non-goals

- Storing suggestions; only added tasks are saved **(call)**.
- Next steps on contacts; logging past activities; editing a suggestion before
  adding (edit the task afterwards as usual) **(call)**.

## Anti-goals

- Anything written without a click on "Add task".
- Phone/email/last name sent to Claude (same input rules as the summary).
- Calls when AI is off, or for a deal the member cannot open.

## Constraints

- Reuse the summary's record loading (facts, newest 30 activities, older open
  tasks, redaction, time zone) — no second copy.
- Works with zero activities (the stage is enough) **(call)**.
- Due dates clamped to today..today+90 in the user's zone; past → today **(call)**.
- `maxDuration = 60` already set on the deal page.

## Approaches

1. **Separate card + action reusing the summary loader (chosen).**
2. Merge into the Summary card (one call returns both): fewer calls, but a
   bigger, slower reply and the two features can't be used independently.
3. Rule-based suggestions per stage: no AI cost, but ignores what the activity
   says; rejected.

## Left to the builder

Icons per kind, exact prompt wording, file names inside `src/features/next-steps/`.
