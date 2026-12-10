# Feature: Application analytics

**From build-plan:** 18b
**Status:** verified
**Branch:** feature/application-analytics

## Goal

One staff page that shows how the founder's search is going: applications, replies,
follow-ups, interviews, recruiter messages and AI training assessments.

## In scope

- A job can record the day of its interview (`interviewedOn`), set in the Track step.
  Setting it also marks the job as replied to.
- `GET /internal/jobs/outreach-summary`: how many messages were sent and answered.
- Page `/admin/analytics`, reached from the Staff card in Settings, for staff with
  `jobs.write` only:
  - four numbers: applications sent, replies, interviews done, follow-ups due
  - applications per week for the last eight weeks, with the same figures as a table
  - the follow-ups that are due and the interviews done, each linking to its record
  - AI training entries by status, with each assessment named
  - recruiter messages sent and answered

## Not in scope

Outcomes by track and time to reply (rest of feature 18).

## Testing

Engine: the interview date is set, cleared and marks a reply; the outreach summary counts
only the caller's sent messages. Web: the counting and weekly grouping rules; the summary
route refuses non-staff.

## Done when

- The page shows the imported figures for a staff account; others are refused.
- Verify passes.

## Verification

Prettier, lint, typecheck and build pass. Web: 576 passed, 1 skipped. Engine: ruff and
mypy pass; 1260 passed, 11 skipped. Checked in the browser with a copy of real data, on a
desktop and a phone width, in light and dark: a non-staff account is refused, the figures
match the database, and clearing an interview date on a job lowers the count.

## Independent review

Not run.
