# Feature: AI training tracker

**From build-plan:** 46
**Status:** verified
**Branch:** feature/ai-training-tracker

## Goal

One staff page that shows every AI training platform and role the founder is pursuing,
where each stands, and what to do next.

## In scope

- Page `/admin/ai-training`, reached from the Staff card in Settings.
- Staff with `jobs.write` (admin and owner) only; every row belongs to the person who made it.
- Add, edit and delete an entry: platform, role (blank for the platform itself), status,
  link, pay, next step and its date, applied date, interview date, notes.
- Statuses: not applied, applied, assessment pending, assessment passed, assessment failed,
  interview invited, interviewed, waiting for work, working, closed.
- Filter: all, interviewed, not interviewed. Entries with a next step date come first,
  soonest at the top; failed and closed entries go last.
- Links to platform sites that the person opens themselves. Nothing is fetched or scraped.
- The rows are in the account data export and go when the account is deleted.

## Not in scope

- Importing the spreadsheets (next feature).
- Analytics (the one after).

## Data

New table `ai_opportunity` in the web schema, `user_id` with cascade delete.

## Testing

Server tests: permission refusal, create and list, ownership (another person's row cannot
be changed or deleted), bad input, export. View tests: filter and order.

## Done when

- A staff owner can add, edit, filter and delete entries in the browser.
- A signed-in person who is not staff sees the "for staff" message and the API answers 403.
- Verify passes.

## Verification

- Web: prettier, lint, typecheck, build and tests pass (570 passed, 1 skipped). No engine code changed.
- Seen live: a non-staff account got the "for staff" message and a 403; an owner added, edited,
  filtered and deleted an entry; the page fits a 375 pixel screen.

## Independent review

Not run.
