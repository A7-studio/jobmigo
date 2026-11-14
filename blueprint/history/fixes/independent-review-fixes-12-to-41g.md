# Fix: independent review of features 12 to 41g

**Range reviewed:** 52327f3..357e18e (tracking, discovery, Google Jobs, guided preparing, Today, quiet actions), by two fresh reviewers on a different model (engine and web), at the founder's request.

**Result:** engine 0 P0, 3 P1, 3 P2, 3 P3, 1 plausible; web 0 P0, 1 P1, 9 P2, 7 P3. No security breach found: user scoping, the feed hosts and board names, the SerpApi key, and the rendering of untrusted text all held.

## Fixed in the engine

- P1 Feed HTML with no block tag skipped the HTML cleaner, so hidden text stayed. Feeds now clean in HTML mode (plain-text fields in text mode).
- P1 A failed scheduled run was retried every ten minutes, spending searches. Any scheduled run today counts, failed or not; a manual run no longer cancels the day's scheduled one.
- P1 The Google Jobs allowance was per person but the key is shared. It is now also counted for everyone together.
- P2 One odd feed value (an infinite salary) aborted the whole run. Each feed is guarded and started lazily; salary parsing is safe.
- P2 Lever dates (milliseconds) were never read, so the age filter skipped them.
- P2 People who never saved settings were never scheduled although the screen said the search was on. Everyone with a track gets the defaults.
- P3 Untrusted title, company, place and salary are cleaned and capped before the dedupe key is made, so keeping a match always finds its job.
- P3 Shutdown waits for the cancelled scheduler; each feed fetch has a total deadline (30 seconds).
- Plausible P2 One person could starve everyone's preparations: at most four preparing at once per person.
- Preparation updates now also filter on the user id.
- Web finding 7 also needed the engine: the salary floor limit rose from 10 million to 2 billion (migration 0020).

## Fixed in the web app

- P1 The job page hid tracking (and the CV) when preparing failed, needed a decision, or never ran. Tracking is always there; fit and CV show whenever work is not running or waiting on a decision.
- A failed status read showed a loader forever: now a retry. Errors from Try again, Prepare anyway and Not for me show in every state, and the buttons wait while a request is on its way.
- A rejected or won job is no longer chased; Rejected on Today asks for a second tap; the follow-up date field no longer saves half-typed years or locks while saving; keep and skip work during a search; the paste box no longer takes focus on page load; first-run answers never wipe what was set before; the job page remounts per job; unreadable feed dates fall back to the day found; "Work at Home..." is no longer split into a company; toasts pause on hover and focus and no longer announce twice; the first application counts dismissed ones; a hidden Google Jobs source is not saved; the stale "Track tab" text is fixed.

## Not fixed

- After keep or skip on a match card, focus drops to the page (a card unmounts). Low risk; left.
- `ActionMenu` is unused for now.

## Verification

Engine: ruff, mypy and 993 tests pass (new tests for each engine finding). Web: lint, typecheck, build and 316 tests pass. Not yet seen live (servers were off); migration 0020 and an engine restart are needed.
