# Follow-up email draft — design

Date: 2026-12-16 · Status: approved in conversation (all three options kept)

## Intent

On a contact or deal page, one click drafts a follow-up email from the record's
history. The person edits it, then copies it or opens it in their own email
app. Nothing is ever sent by Aura CRM. This saves the blank-page minute after
every call or meeting.

## Goals

- A "Follow-up email" card on the contact page and the deal page (deal page uses
  the deal's history and the deal's contact).
- Optional one-line "What's this email for?" and a tone: Friendly (default),
  Professional, Brief.
- Output: editable subject and body, greeting by the contact's first name,
  signed with the clicker's first name.
- Buttons: **Copy** (subject + body), **Open in email app** (mailto), **Draft
  again**, and **Log as email activity** (only on click).

## Non-goals / anti-goals

- No sending, no scheduling, no email provider integration.
- Nothing saved unless the person clicks "Log as email activity".
- The contact's email address, phone and last name never go to the AI.
- No new database tables or migrations.

## Approaches considered

1. **Reuse the Summarize loader + a new structured AI call (picked).**
   `loadRecordInput` already gathers facts, the newest 30 activities and open
   tasks with contact details redacted; a new prompt and caller produce
   `{subject, body}`. Smallest, consistent with features 1 and 2.
2. Stream the draft token-by-token. Nicer feel, but the other AI features are
   structured one-shot calls; streaming adds a new code path for little gain on
   a ~150-word email.
3. Generate from the visible timeline in the browser. Avoids a loader but sends
   whatever the page shows, skips RLS-side redaction and limits. Rejected.

## Design

- **Server action** `draftFollowUp({kind, id, intent?, tone, timeZone?})` in
  `src/features/follow-up/actions.ts`, behind the same AI gate as Summarize.
  Loads with `loadRecordInput` (in `guardDb`), plus the recipient email in a
  separate query that is never put in the prompt. Returns
  `{subject, body, to: string | null}`, or `{status: "no-history"}` when the
  record has no history **and** no intent was given (with an intent, a
  first-touch email from the facts alone is allowed).
- **Prompt** (pure, tested, `follow-up.ts`): reuses the summary user text; the
  system prompt says it is a short follow-up email (under ~150 words, plain
  text, no placeholders like `[Name]`, no invented facts, dates or prices, no
  promises not in the history), in the chosen tone, for the stated purpose.
  The intent is user text: capped at 200 chars and passed through
  `redactContactDetails`. Sender first name comes from `ctx.user.name`
  (omitted if it is an email address).
- **Cleaning**: subject trimmed to one line, ≤ 150 chars; body trimmed,
  ≤ 3,000 chars. An empty subject or body counts as a failure ("Couldn't draft
  an email. Try again.").
- **AI caller** `claudeFollowUpCaller`, zod `{subject, body}`, maxTokens 1000,
  40 s timeout via `runAiCall`, same model settings as the other features.
- **Panel** `follow-up-panel.tsx`: intent input, tone select, "Draft email";
  then subject input + body textarea (editable), Copy, Open in email app
  (hidden when no recipient email), Draft again, Log as email activity.
  "Generated just now · not sent" note.
- **Open in email app**: `mailto:` with encoded subject and body. If the URL
  would exceed ~1,800 characters, open with the subject only, copy the body to
  the clipboard and toast "Body copied — paste it into the email."
- **Log as email activity**: calls the existing `logActivity` with
  `type: "email"` and content `Subject: …\n\n<body>` (capped to 5,000), against
  the contact or the deal. Button shows "Logged" afterwards; editing the draft
  re-enables it.
- **Where shown**: contact page and deal page when `isAiAvailable`; on the deal
  page for any stage (follow-ups after a win or loss are normal).
- Both pages already have `maxDuration = 60`.

## Left to the builder

Exact copy of labels and toasts, layout within the existing card style, test
names.
