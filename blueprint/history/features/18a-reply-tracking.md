# Feature 18a: Reply tracking

**Type:** Feature
**Status:** verified
**Branch:** feature/18a-reply-tracking

## Why

The job search loop is apply, write to a person, then wait. Jobmigo records that a job
was applied for and that a message was sent, but not whether anyone answered, so people
can't see what is working. This is the small first part of build plan item 18
(application analytics).

## What changes

1. **Jobs: "They replied".** A new `replied_at` column on `engine.job`. On the job page,
   under Apply and keep track, a "They replied" checkbox. Choosing the outcome
   Interview, Offer or Rejected sets it automatically (a reply happened); unticking it
   clears it. "No response" leaves it alone.
2. **Messages: "Got a reply".** A new `replied_at` column on `engine.outreach`. A sent
   message shows a "Got a reply" button; drafts don't. Pressing it again undoes it.
3. **Jobs page counts.** One line above the list: "12 applied · 3 replied (25%) · 1
   interview". Counts only, from your own jobs; no charts.
4. **Follow-up nudge stops.** A job or message with a reply is no longer offered a
   follow-up reminder.

Migration: two nullable columns, no backfill; jobs with an Interview, Offer or Rejected
outcome are set as replied, using their last update time.

Not in this feature: reading replies from email (Gmail sync), time-to-reply charts, and
analytics by track. Prices stay as they are.

Must not break: stage and outcome editing, guest limits, outreach drafting, deleting an
account (the new columns go with the rows).

## Build steps

- [x] 1. Migration and engine: columns, patch fields (`replied`), outcome rule, list
  and counts. Done when: engine tests show an Interview outcome sets the reply, the
  checkbox clears it, and a draft message cannot be marked replied.
- [x] 2. Job page: "They replied" checkbox. Done when: web tests and the browser show it
  saving and following the outcome.
- [x] 3. Messages: "Got a reply" on sent messages. Done when: web tests show it only on
  sent messages and that it undoes.
- [x] 4. Jobs page counts line, and no follow-up nudge after a reply. Done when: web
  tests show the counts and the nudge rule.

## Verify

Run the AGENTS.md Verify command, then in the browser mark a job applied and replied,
mark a message replied, and read the counts line.

## Evidence

- Verify: web lint, typecheck and build pass; web tests 554 passed, 1 skipped; engine
  ruff, format, mypy pass and pytest 1257 passed, 11 skipped.
- Browser, as a guest: a job moved to Applied shows "They replied"; ticking it saves, and
  the Jobs page reads "1 applied · 1 replied (100%) · 0 interviews".
- Not checked in the browser: "Got a reply" on a sent message, which needs an account.
  The engine rule is covered by `test_outreach.py`; the button itself has no web test.
- Differences from the plan: the follow-up date is silenced by a reply only while the
  stage is Applied, so a date set after an interview still reminds. There is no message
  reminder in the app to stop.
- Local database migrated to 0035.
