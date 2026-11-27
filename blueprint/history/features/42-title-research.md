# Feature: Title research

**From build-plan:** feature 42
**Build attempt:** 1
**Branch:** feature/title-research
**Status:** verified

Source: `docs/title-focus-improvements.md` (not yet committed), section 1. Approved 2026-11-27.

## Approved decisions

- Built before the golden set (8d): it adds prompts and changes none.
- Its own `research` allowance in model calls: free 30, week 90, pro 150.
- "Unconfirmed" means only an unconfirmed fact supports the problem.

## Goal

A track shows its top problems and skills, each traceable to the postings they came from
and to the person's facts, or marked as a gap.

## In scope

- An "I could do this job" mark on a saved job, per track, 25 at most per track.
- A background analysis of the marked postings, started by a click.
- A result per track: problems and skills with counts and sources; each problem marked
  covered, unconfirmed or gap.
- Screen states: nothing picked, fewer than 10, working, ready, out of date, failed with
  retry, allowance reached.

## Out of scope

Proposal sections 2 to 6, CV ordering, any percentage score, suggested postings,
automatic runs, guests.

## How it works

| Step | Who | Detail |
|---|---|---|
| 1. Read each posting | Cheap model, one call each | Returns problems and skills, each with a quote. Code drops any quote not found in that posting (`jobs/quotes.py`) |
| 2. Group | Cheap model, one call | Receives numbered items and returns groups of numbers. It cannot add items |
| 3. Count | Code | Distinct postings per group; top 10 problems and 20 skills |
| 4. Match confirmed facts | Existing evidence check (`eval_evidence`) | A cited confirmed or edited fact means **covered** |
| 5. Match the rest | Same check on unconfirmed facts | A cited fact means **unconfirmed**; otherwise **gap** |

A first run on 25 postings is about 28 model calls. Step 1 is cached per posting, so
adding one posting does not pay for the others again. Re-opening a result costs nothing.
A profile change marks the result out of date and repeats only steps 4 and 5.

## Data and routes

- Migration `0032`: `engine.title_pick` (user, track, job; unique per track and job;
  removed with its job or track) and `engine.title_research` (user, track, status, key of
  the picked postings and profile version, result, error). Also the new usage workflow in
  the `usage_event` check.
- Both tables carry `user_id`, so account export and deletion cover them.
- Engine routes under `/tracks/{id}`: add and remove a pick, start research, read it.
  Another person's track or job returns "not found". Guests are refused.
- Web: matching API routes, the mark on the job page, the result on Profile under each
  track. On screen it follows the plain wording of feature 41.

## Safety

- Postings are untrusted: cleaned by the posting guard, fenced in the prompt, never
  logged.
- The model never produces a count, an identifier or a fact.
- Quotes shown to the person exist in the saved posting.

## Build steps

1. [x] Tables, picks and limits (engine). **Done when:** tests cover add, remove, the 26th
   pick, ownership, guests, and job or track deletion.
2. [x] Per-posting reading and quote check. **Done when:** an invented quote is dropped and
   hostile posting text changes nothing, in tests with a fake provider.
3. [x] Grouping, counting, coverage and the background run. **Done when:** counts match
   hand-worked fixtures, a repeat run makes no model call, a failed run can be retried and
   an interrupted run is picked up at start.
4. [x] Web routes, job mark and result screen. **Done when:** every screen state above has a
   test, and lint, type check, build and tests pass.
5. [x] Repair review findings F-202 to F-209. **Done when:** each repair has a test,
   and the engine and web checks pass.

## Build record (2026-11-27)

- Engine: ruff clean; 1159 tests pass, 11 skipped. mypy reports only the test errors
  already on main (fixed on `fix/engine-types-number-check`).
- Web: lint, type check, build, format check and 498 tests pass, 1 skipped.
- Tried in a separate local preview with a scripted model: job mark, a run on three
  postings, and the result panel. No real model call was made. Phone width not checked.
- Screen states are tested through their view logic, not by rendering components.
- Stored results hold fact ids, not the wording, so a deleted fact disappears from them.
- Not done at this checkpoint: independent review (required by config), completion
  and merge.

## Repair record (2026-11-27)

- First independent review of `1fbb8a3` passed with F-202 to F-209 to repair; details
  are in the findings ledger. F-210 stays unverified.
- Changed behaviour: one running study per person (was two); a reply of the wrong shape
  now fails instead of giving an empty result; a result with unread postings can be
  studied again.
- Engine: ruff clean; 1170 tests pass, 11 skipped; mypy clean on `src`, with the same
  6 errors in older tests. Ten of the new or changed tests fail on `1fbb8a3`.
- Web: lint, type check, build, CI format check and 499 tests pass, 1 skipped.
- Not done: a second independent review of the repairs, a browser check of the changed
  screen lines, completion and merge. No real model call was made.

## Independent review

This receipt covers commit `1fbb8a3` only. The repairs of F-202 to F-209 came after
it and were not reviewed again: on 2026-11-28 the user chose to merge without a second
review. The findings stay in the ledger as `fixed`.

**Status:** passed
**Target commit:** 1fbb8a32ec7f44ddfec418902f1411c5da0f2e42
**Base commit:** 0a011379e44484ec16771c54e01d37f84c4c8948
**Base ref:** main
**Spec hash:** af458968e18f9d747369bea024553e61c9e2b914b5b537bdea7f246c7cf37cb1
**Prepared by:** claude
**Builder model:** claude-sonnet-5-5
**Requested reviewer:** claude
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-11-27T08:19:17Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-11-27T08:30:17Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `<base>..<target>` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `uv run --frozen pytest -q -p no:cacheprovider` (engine): pass, 1159 passed, 11 skipped
- `uv run --frozen ruff check --no-cache .` and `ruff format --no-cache --check .` (engine): pass
- `uv run --frozen mypy --cache-dir /dev/null src` (engine, the CI command): pass
- `uv run --frozen mypy --cache-dir /dev/null` (engine, src and tests): fail, 6 errors in 4 test files outside the delta
- `npm run lint`, `npm run typecheck`, `npm run build` (web): pass
- `npm test` (web): pass, 498 passed, 1 skipped
- `npx --no-install prettier --check src tests` (web, the CI command): pass
- `npm run check` (web): fail, 17 files outside the delta
- Scratch reproductions outside the repository, fake provider, engine test database: F-202, F-203, F-205, F-206, F-207 reproduced; migration 0032 downgraded to 0031 and upgraded again
- Scratch validation of the output models without a database: F-203 and F-204 reproduced

### Evidence

- Complete delta `0a01137..1fbb8a3` read: migration, engine modules and tests, web routes, server handlers, client, views, components and tests; `routeTree.gen.ts` checked by a build that left it unchanged
- Callers followed: AI gateway, quota, fact loading and evidence check, quote check, posting guard, profile version bumps, account export and deletion, web engine client and guest header, Sentry scrubbing
- Ownership filters on user id, guest refusal on all four engine routes, and id checks before forwarding showed no defect
- HEAD, merge base and spec hash matched the request; only the two review files differ from the target

### Findings

- F-202 [P2] open, F-203 [P2] open, F-204 [P2] open, F-206 [P2] open
- F-205 [P3] open, F-207 [P3] open, F-208 [P3] open (read, not reproduced), F-209 [P3] open (read, not reproduced)
- F-210 [P3] unverified
- No P0 or P1 finding is open or fixed; earlier ledger entries were not re-examined or changed

### Remaining risk

- No real model call: reply quality, grouping quality, how often limits are exceeded, and whether a large group call finishes inside the 60 second default timeout are unverified
- Problem text derived from an untrusted posting enters the evidence prompt; a steered model could cite a real but unrelated fact and mark a gap as covered. Labels are verified, relevance is not. Not exercised
- A skill's name is not checked against its quote; only the quote is checked against the posting
- A model change (a pass starting or ending) changes the cache key, so postings are read and charged again. Read from the code, not exercised
- If saving the failed status itself fails, a row can stay `running` until an engine restart (same shape as preparation jobs). Not exercised
- Browser behaviour, phone width and accessibility were not checked; screen components have no render test
- Full mypy and `npm run check` fail as listed under Commands, on files outside the delta (the spec's build record says the format check passes; only the CI scope does)
