# Feature: Search playbook

**From build-plan:** 18c (new item; covers part of 13 and 18)
**Status:** verified
**Branch:** feature/search-playbook

## Goal

Make Jobmigo run the "fewer, better applications, each followed up" method: every job
gets a priority that sets how much effort it deserves, outreach is followed by a short
follow-up sequence, each kind of reply has a next step, and a weekly target and review
show whether the search is working and what to fix.

## In scope

### 1. Priority on each job (everyone)

- New `job.priority`: 1, 2, 3 or empty. Set in the Track step, cleared the same way.
- Words on screen: **Top pick** (1), **Good fit** (2), **Long shot** (3). Each shows one
  line on the effort it deserves:
  - Top pick: "Research the founder or hiring manager, send a short personal video and a
    work sample made for them."
  - Good fit: "Send a targeted message and your best existing work sample."
  - Long shot: "Usually skip it. Apply only if it takes minutes."
- No AI picks the priority. If the fit check already ran, its band is shown beside the
  choice as a hint only.

### 2. Follow-up sequence (everyone)

- The sequence starts when the first intro message for a job is marked sent:
  - follow-up 1 is due **2 days** after it
  - follow-up 2 is due **3 days** after follow-up 1
  - a final message is due **5 days** after follow-up 2, suggested on LinkedIn
- A due date that lands on a Saturday or Sunday moves to Monday.
- The step is worked out from the outreach log (sent `follow_up` messages for the job), so
  no new column is needed. Marking a message sent moves `job.follow_up_on` to the next
  step's date; after the final one it is cleared and the Track step offers
  "Close as no response".
- A reply stops the sequence (the existing "replied" rule already hides the note).
- An application with no outreach message keeps today's rule: one follow-up 7 days after
  applying.
- The follow-up note says which step is due, for example "Follow-up 2 of 3 due today".
- Follow-up drafts get the step number, so the final one is short and says it is the
  last message.

### 3. Reply outcomes and replies (everyone)

- Two new outcomes beside the existing four:
  - **Not hiring now**: asks for a check-back date, saved as `follow_up_on`; the stage
    stays Applied. When the date comes it shows as due like any follow-up.
  - **Referred to someone**: the stage stays Applied; the Outreach step opens "Add the
    person they named" (the existing contact form), and that contact's intro draft says
    who referred you.
- Two new outreach kinds, drafted from the job, contact and confirmed facts like the
  others:
  - `check_back`: thanks them and asks when to check back.
  - `feedback`: thanks them and asks **one specific question with two easy answers**,
    for example "Was it mainly my experience, or is the team after a different skill
    set?" Never a vague "any feedback?".
- The Track step suggests the matching draft when an outcome is chosen: Not hiring now
  suggests `check_back`; Rejected suggests `feedback`.

### 4. Weekly targets (staff, on the Analytics page)

- New per-person targets, editable on the Analytics page, stored in the engine:
  - qualified jobs found per week (default 15): jobs saved that week with priority 1 or 2
  - applications sent per weekday (default 3)
  - overall goal (default 100 qualified applications)
- A "This week" card: found vs target, sent vs target (weekdays so far x daily target),
  and follow-ups sent this week. Plain numbers and a bar each, no colour-only meaning.
- An overall bar: qualified applications so far vs the goal.

### 5. Weekly review (staff, on the Analytics page)

- A table of results by group: applied, messaged, replied, interview, offer, and the reply
  share. Groups: by priority (Top pick, Good fit, Long shot, not set) and by first contact
  channel (email, LinkedIn, none).
- A group with fewer than 20 applications says "Too early to judge (n of 20)".
- For groups with 20 or more, one plain hint from fixed rules, no AI:
  - replies under 5%: "Check that emails arrive (a tracker such as Streak shows opens) and
    that the address was verified. If they are opened, rework the message."
  - replies but no interviews: "Ask for specific feedback on the next three declines."
  - interviews but no offers: "Practise interviews; the applications are working."
- Pace hints above the table, from the targets:
  - sent below target two weeks running: "You may be spending too long per application.
    Treat more jobs as Good fit."
  - found below target two weeks running: "Widen the search: add nearby job titles or
    another source."

## Data and API

- Engine migration `0037`: `job.priority` (smallint, check 1 to 3, nullable); outcome
  check gains `not_now` and `referred`; outreach kind check gains `check_back` and
  `feedback`; new table `search_target` (user id key, `found_per_week`,
  `sent_per_weekday`, `goal_total`, updated at).
- `JobPatch`/`JobOut`/summary: `priority` (clearable). Outreach "mark sent" moves the job's
  follow-up date as above, in the same transaction.
- `GET/PUT /internal/search-targets`, and `GET /internal/jobs/review` returning the
  grouped counts. Both scoped to the caller. Web routes under `/api/admin/` for staff with
  `jobs.write`, like the outreach summary.
- Prompt versions bumped for outreach drafting; new instructions for the two kinds and the
  final follow-up. Drafts keep the existing rules: confirmed facts only, no em dashes.

## Not in scope

- Company pitches (outreach to companies with no posting), the proof library and email
  verification. These are the next feature.
- Email open tracking. Use Streak in Gmail.
- Showing targets and review to non-staff users.
- Changing how discovery or the fit check work.

## Testing

Engine: priority set and cleared; sequence dates for each step, including the weekend
move and the final step clearing the date; a reply ends the sequence; the two outcomes and
two outreach kinds save; targets read and write with defaults; review counts group
correctly and only see the caller's jobs. Web: pure rules for the follow-up note wording,
weekly progress and the review hints (including "too early"); the new staff routes refuse
non-staff.

## Done when

- On a copy of real data: setting priorities, marking an intro sent and walking the
  sequence gives the right due dates; "Not hiring now" brings the job back on its date;
  the Analytics page shows this week's progress and the review table.
- Checked on desktop and phone widths, light and dark.
- Verify passes.

## Changes from the spec

- The review and the "found" and "sent" counts are worked out in the web app from the
  job list plus `GET /internal/jobs/sent-messages` (job, channel, kind, time of each
  message marked sent), instead of a `GET /internal/jobs/review` endpoint. Targets are at
  `GET`/`PUT /internal/jobs/targets`.
- The fit-check band is not shown beside the priority choice: the job page does not load
  the evaluation. Left for a later change.
- "Referred to someone" is handled by an optional "Who suggested you write?" box on the
  introduction message (`referredBy`), not by a separate contact form.

## Verification

Prettier, lint, typecheck and build pass. Web: 589 passed, 1 skipped. Engine: ruff and
mypy pass; 1270 passed, 11 skipped. Checked in the browser with a copy of real data: the
Analytics page shows this week's progress, the review tables and targets (saving a target
changes the page), on desktop and phone width; choosing "Not hiring now" on a job sets a
check-back day 30 days away and shows the hint. The test account and its data were
deleted afterwards. Not checked in the browser: writing a message with the new kinds
(needs a model key); covered by the engine tests with a stub model.

## Independent review

Not run.
