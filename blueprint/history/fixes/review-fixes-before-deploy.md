# Fix: Review fixes before deploy

**Type:** Fix
**Status:** verified
**Branch:** fix/review-fixes-before-deploy

## The problem

Found in a walk through the app as a new guest (2026-12-09):

1. **Pay floor 12 times too high.** The first-run questions (`checkSetup` in
   `web/src/lib/setup-view.ts`) multiply a monthly answer by 12 and save it, but the
   floor is monthly everywhere else (`eval_band.salary_check` reads it as
   `floor_monthly`; build history for 8b records "The salary floor is monthly"). KES
   150,000 a month was saved and checked as KES 1,800,000 a month.
2. **Guest Today keeps saying "Start with your CV"** after a CV is added and
   confirmed: `GuestStart` in `web/src/routes/_app/today.tsx` shows for every guest.
3. **Job page order breaks the outreach flow.** "People to contact" comes after
   "Apply and keep track", so people mark the job applied and leave before writing to
   anyone. Guests see the steps numbered 1 then 3.
4. **A failed CV delete is blamed on the AI.** When object storage is down the engine
   keeps the CV on purpose (so the delete can be retried) and answers 502
   `storage_unavailable`, but the web client turns every engine 5xx into
   `engine_unavailable`, shown as "We could not reach the AI service". The CV stays
   and the reason is hidden. The same happens on upload.

## The fix

1. `checkSetup` saves the floor per month: a monthly answer as typed, a yearly one
   divided by 12 and rounded. The profile preferences label says "a month". Existing
   local rows are not migrated: nothing is deployed, so no real user has a wrong floor.
2. Today shows `GuestStart` to a guest only once the CV list has loaded and is empty
   (same `['cvs']` query and shape as `/onboarding`). While loading nothing shows; if
   the list cannot load the card shows, as before.
3. Job page order: fit, CV and letter, people to contact, apply and keep track.
   Section numbers count only the sections shown, so a guest sees 1 and 2.
4. The engine client passes through a stable `{ code, message }` 5xx only for
   `storage_unavailable` and `storage_not_configured`; every other 5xx is still
   `engine_unavailable`. The CV page has plain copy for both: file storage did not
   answer, nothing was changed, try again.

Must not break: guest limits, the paid-step gates, existing tests other than the one
that encoded the ×12.

## Build steps

- [x] 1. Pay floor per month, with tests. Done when: setup-view tests show 1,000 a
  month saves 1,000 and 120,000 a year saves 10,000.
- [x] 2. Guest CV prompt. Done when: a guest with a CV no longer sees "Start with your
  CV" on Today (browser).
- [x] 3. Job page order and numbering. Done when: the job page lists fit, CV and
  letter, people, then apply and track; a guest sees 1 and 2 (browser).
- [x] 4. Storage errors. Done when: engine-client tests show a 502
  `storage_unavailable` passes through and other 5xx stay `engine_unavailable`;
  cv-view tests cover the new copy.

## Verify

Run the AGENTS.md Verify command. In the browser as a guest: answer the questions with
KES 150,000 a month, add a CV, check a job's pay reads against 150,000; Today no longer
asks for the CV; the job page order is as above. Stop storage
(`docker compose stop storage`), try to delete the CV, and see the storage message.

## Not in this fix

Comparing pay across currencies (a USD posting against a KES floor) needs a decision
on exchange rates and is raised separately.

## Evidence

- Verify: web lint, typecheck and build pass; web tests 550 passed, 1 skipped; engine
  ruff, format, mypy pass and pytest 1251 passed, 11 skipped.
- One existing test (`cv-http.test.ts`) pinned the old storage-as-AI behaviour; it now
  covers a general outage and a named storage outage separately.
- The profile preferences hint said the floor was per year; it now says per month,
  matching the fit check.
- Browser, as a guest: Today no longer asks for a CV once one exists; the job page shows
  1 fit, the account prompt, 2 apply and track; with storage stopped, deleting the CV
  says file storage did not answer and keeps the CV; with storage back, it deletes.
