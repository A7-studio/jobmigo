# Feature: Guest try

**From build-plan:** 41c (the guest part)
**Status:** verified by automated tests; not yet used in a browser
**Branch:** feature/guest-try

## What was built

- A public page, `/try`, with one button: "Try it now". It starts an anonymous Better Auth session (the anonymous plugin), so a guest uses the real app with no sign-up. It says plainly what a guest can do, what needs an account, and that their work is kept for one day.
- Engine (migration 0023, `guest.py`): the web server marks a guest call with `X-Jobmigo-Guest: 1`, set only from the session and never from the browser. A guest may read a CV twice and check a job's fit three times; everything that costs more or needs an account (the CV and letter, preparing, the daily search, research and messages, the cheap screen) is refused with `guest_limit`. A shared daily ceiling on guest model calls (300) stops a flood, and a guest is not charged for a refused call.
- Removing a person: `DELETE /internal/account` clears every table with a `user_id` (children first) and the CV files in storage, and is the building block for account deletion (17). A test fails if a new table with a `user_id` is not covered.
- Web server: guests expire after a day; old ones are swept (engine data first, then their rows) whenever a new guest arrives, one failure never stopping the rest. Signing up keeps the guest's work: the same app user is pointed at the new login. Signing in to an account that already exists removes the guest's work instead of merging. Guest creation is rate limited per address (10 an hour). `me` says whether the person is a guest.
- Screens: a banner on every page for a guest with "Create a free account"; the job page lets a guest check fit by hand and shows "Create a free account" where the CV, cover letter and people would be; Today shows the same card instead of the daily search; plain wording for the two limits.

## Not done

- A Turnstile (or similar) bot check on guest creation, and per-address limits behind a real proxy: both need hosting.
- The guest is not shown on the public homepage yet; `/try` exists but nothing links to it. Linking it is a launch decision.
- The CV-before-verdict order: a guest can add a CV and a job in either order.

## Notes

- Engine: ruff, mypy and 1,013 tests pass. Web: lint, typecheck, build and 331 tests pass.
- Needs migration 0023 (engine) and drizzle migration 0004 (web), then restarts.
- The independent review was not repeated for this feature; it touches sign-in, so it should be reviewed before real users.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":2561,"specSha256":"980fdce563ded2f42e178abdeb71e09dad19cc56a127ddce588e7781b7d49d26","branch":"refs/heads/feature/guest-try","head":"a11f02a9697131235edaf37c60bf460736f9a467","baseRef":"refs/heads/main","baseCommit":"101b7e29b3310487812567b11bf105390d375447","sourceTree":"b7e66f1d93195c3d798848a219e6132311621228","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
