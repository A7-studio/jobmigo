# Feature: Find company boards

**From build-plan:** feature 45
**Build attempt:** 1
**Branch:** `feature/find-company-boards`
**Status:** verified 2026-12-01; awaiting independent review

Build-plan line (after 10c):

`- [ ] 45. Find company boards - up to two site-limited Google searches a day through SerpApi find Ashby, Greenhouse and Lever boards that match people's target roles, and the daily search reads them`

## Goal

A person's search also reads company boards they did not know to add, found for their
target roles.

## In scope

- A site-limited search (SerpApi, ordinary Google engine, past week) for each of Ashby,
  Greenhouse and Lever, for example `site:jobs.ashbyhq.com "flutter developer" remote`.
- At most 2 such searches a day and 60 a month for the whole engine.
- Found boards kept in one shared list and read by the runs of people with the same role
  words. Postings pass the existing age, matching, filtering and duplicate rules.
- On whenever `SERPAPI_API_KEY` is set and the person has Google Jobs ticked.
- The Google Jobs note and the privacy page say what happens.

## Out of scope

Reading Google result pages directly, other board hosts (including the EU Greenhouse and
Lever hosts and Workable), taking job text from search results, a staff screen for found
boards, a new setting or checkbox, changing the 20-board limit of a person's own list.

## Decisions to approve

| Choice | Proposed |
|---|---|
| Who turns it on | The existing Google Jobs tick. No new setting |
| Split of the 200 monthly searches | 140 for Google Jobs, 60 for finding boards |
| Searches a day | 2, for the whole engine |
| Found boards read per person per run | At most 15, newest first, besides their own |
| How long a found board is kept | 30 days after a search last returned it |
| How long a searched title is kept | While someone's search uses it; deleted within 30 days after none does (changed 2026-12-01, review finding F-225) |
| Guests | Their role words are never searched (guests cannot save search settings) |

Google Jobs is off for new accounts today (it is not a default source), so only people who
tick it get found boards. This stays as it is.

## Build loop

One step at a time. `stepReview` is `feature`: review after all steps. No checkpoint
commits. Independent review is required before completion (untrusted input, a paid
allowance and a database migration).

## Build steps

1. [x] **Search and read results.** In `sources.py`, a function that runs one
   site-limited search and returns board entries. Role words lose quotes and search
   operators, and are capped at 60 characters. A link counts only if it is `https`, its
   host is exactly `jobs.ashbyhq.com`, `boards.greenhouse.io`,
   `job-boards.greenhouse.io` or `jobs.lever.co`, it matches the host searched, and its
   first path part passes `parse_board` (`embed` is refused). No key, address or
   response reaches an error or log.
   **Done when:** tests cover each host, look-alike hosts, odd paths, an empty answer,
   an error answer and role words containing operators.
2. [x] **Storage and allowance.** Migration `0034`: `engine.found_board` (board, words,
   found_at; primary key board and words) and `engine.board_search` (words, kind,
   searched_at; primary key words and kind). Neither holds a user id. A search counts
   against `source_call` (`serpapi_sites`, everyone) only when answered. Google Jobs'
   limit becomes 140.
   **Done when:** migration up and down work, and tests show the 2-a-day, 60-a-month and
   140 limits, including two callers at once.
3. [x] **Daily finding.** The scheduler tick runs it before people's searches. Words are
   the first target role of each track of people who are not guests, have the daily
   search on and have Google Jobs ticked. The pair (words, kind) searched longest ago
   goes first, never-searched ones before all. A pair is not searched again within 7
   days. Found boards older than 30 days are deleted. A searched pair older than 30
   days is deleted only when no one's search still uses its words, so the rotation order
   is kept (repaired in step 6). A failure is logged without the key and does not stop
   people's searches.
   **Done when:** tests cover rotation, the repeat gap, guests, no key, a failed search
   and a second tick on the same day making no call.
4. [x] **Reading found boards.** A run of a person with Google Jobs ticked also reads up
   to 15 found boards matching their role words, skipping their own boards. A found
   board that answers 404 is removed and adds no problem message; other failures give
   one summary sentence at most. All found-board reading stops after 60 seconds and
   keeps what it has.
   **Done when:** tests show matches from a found board, the cap, no repeats of own
   boards, removal on 404, the time limit, and nothing read when Google Jobs is off.
5. [x] **Words on screen.** The Google Jobs note says it also finds company boards and
   shows the 140 limit. The privacy page says target role titles are sent to SerpApi.
   `project-overview.md` is updated.
   **Done when:** web tests cover the note, and lint, type check, build and tests pass.
6. [x] **Review repairs.** F-225: keep searched pairs whose words are still used.
   F-226: the privacy page names the titles, track name and location sent to SerpApi and
   how long searched titles are kept. F-227: remove the unused `get` argument of `tick`.
   **Done when:** a test with 75 pairs over 90 days gives every pair a turn, old unused
   pairs are deleted and used ones kept, and the Verify command passes.
   Added with approval: the `give` helper in `test_whatsapp_allowance.py` dates a pass
   one second back, because a database clock a few milliseconds behind the host made
   those tests fail.

## Files / areas

`engine/src/engine/discovery/{sources,service,scheduler,found}.py`,
`engine/src/engine/models.py`, `engine/migrations/versions/0034_*.py`,
`engine/tests/test_discovery.py`, `engine/tests/test_found_boards.py`, `web/src/lib/discovery-view.ts`,
`web/src/routes/privacy.tsx`, `blueprint/context/project-overview.md`.

## Data / contracts

- Board entries keep the existing `kind:token` form. API shapes do not change; matches
  from found boards have source `ashby`, `greenhouse` or `lever`.
- Search results are untrusted. Only the board name is taken from them. Feed addresses
  are built by existing code on fixed hosts.
- The shared lists hold role titles without an owner, so account export and deletion do
  not include them. A found board expires after 30 days; a searched title is removed
  within 30 days after no one's search uses it.

## Testing

Fake getter only; no test calls SerpApi or a board. Run the `AGENTS.md` Verify command.
One live search with the real key, run only with the user's approval, since it uses one
of the month's searches.

Baseline on `9ac5da2`, 2026-11-30: web lint, types, build and tests passed (510 passed,
1 skipped); engine ruff, format, mypy and tests passed (1213 passed, 11 skipped).

## Notes for the AI

- Known limit: 60 searches a month on 3 hosts cover about 20 titles a month. With more,
  each title is searched less often and its found boards can expire before its next turn.

- The unmerged branch `fix/google-or-email-code-sign-in` also edits
  `web/src/routes/privacy.tsx` and `project-overview.md`. Update from `main` before
  completion.
- Not confirmed: that Google returns enough recent board links for the role words used.
  The live search in Testing answers this.

## Evidence

2026-11-30, uncommitted work on `9ac5da2`:

- Web lint, types, build and Prettier passed; tests 510 passed, 1 skipped.
- Engine ruff, format, mypy passed; tests 1249 passed, 11 skipped.
- Not done: no live SerpApi search, the screen was not viewed in a browser, and
  migration `0034` has not been applied to the local development database.

2026-12-01, review repairs, uncommitted on `d05da31`:

- The two new or extended tests failed before the F-225 repair and pass after it;
  `test_found_boards.py` 37 passed.
- Web lint, types, build, tests and Prettier passed.
- Engine ruff, format and mypy passed; tests 1247 passed, 3 failed, 11 skipped.
- The failures are in `test_whatsapp_allowance.py`, unchanged by this branch. The local
  database clock was about 9 ms behind the host, so an alert logged right after a pass
  was granted fell before the pass began. With passes dated 1 s back (a temporary
  plugin outside the repository) all 7 tests in that file passed.
- After that test fix: engine ruff, format and mypy passed; tests 1250 passed, 11
  skipped. Web code did not change after its checks passed.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":8662,"specSha256":"ab4e1ea59339fa2d9a647da31dbf2a667350806e1d9c0746d0a950e32e513696","branch":"refs/heads/feature/find-company-boards","head":"990b67002ef55dc92db60f63c63981381d710148","baseRef":"refs/heads/main","baseCommit":"9ac5da24f087417034ca81c2b4434d41191317b0","sourceTree":"b4060f6eb0040d3ca5c0571e95744dff1c3e51dd","landing":"local-merge","absentOptional":[]} -->

## Findings

### 45/F-225 [P1] closed - Board-search rotation never reaches later role words once there are more than about 60 pairs

**File:** engine/src/engine/discovery/found.py:106 (with `_forget_old` at engine/src/engine/discovery/found.py:141)
**Found:** 2026-12-01 by /audit independent (scope: current; lens: quality)
**Why it matters:** `_forget_old` deletes `board_search` rows after 30 days, so a pair searched a month ago looks never searched again. Never-searched pairs all share `datetime.min`, and the tie is broken alphabetically by (words, kind). At 2 searches a day only about 60 rows exist, so the alphabetically first 60 or so pairs (about 20 role titles) take every slot for good. Reproduced with the real `find` against the test database, 40 role titles (120 pairs), one call a day for 365 days and a fake getter: 716 searches, only 62 distinct pairs, 21 titles ever searched, 19 never. People whose titles sort later get no found boards, and the spec's rule that the pair searched longest ago goes first does not hold.
**Suggested fix:** Keep the rotation order beyond the 30-day delete: for example keep `board_search` rows for words someone still wants and delete only rows for words nobody wants any more (check the privacy sentence still holds), or keep the 30-day delete and order never-searched pairs by something that does not always favour the same ones (such as a hash of the pair and the date, which gives fair coverage only on average). Add a test with more than 60 pairs over more than 60 days.
**Resolution:** Repaired 2026-12-01: `_forget_old` deletes an old `board_search` row only when its words are no longer wanted. `test_every_pair_gets_its_turn_over_many_months` (75 pairs, 90 days) failed before the repair at 60 of 75 and passes after it; `test_old_rows_are_forgotten` covers kept and deleted rows. The spec and privacy wording changed to match, as approved by the user. Closed 2026-12-02 by independent /audit: `_forget_old` and `_claim` re-read; old pairs of wanted words are kept, so the longest-ago order holds, and the 75-pair test passes.

### 45/F-226 [P3] closed - Privacy notice says only job titles go to SerpApi

**File:** web/src/routes/privacy.tsx:139
**Found:** 2026-12-01 by /audit independent (scope: current; lens: security)
**Why it matters:** The new sentence is the notice's description of what SerpApi receives and names only target job titles. With Google Jobs ticked, `_google_jobs` (engine/src/engine/discovery/service.py) also sends the person's first track location (Kenya when none), and the track name when a track has no target role. The spec asks the page to say what happens.
**Suggested fix:** Say that target job titles (or the track name when there is none) and the preferred location are sent. The 30-day sentence about searched titles stays about the stored board-search lists.
**Resolution:** Repaired 2026-12-01: the privacy page names the job titles, the track name used when there is none, the preferred location (Kenya when none) and how long searched titles are kept. Closed 2026-12-02 by independent /audit: privacy.tsx re-read; it names titles, track name, location and the 30-day rule, matching `_google_jobs` and `_forget_old`.

### 45/F-227 [P3] closed - `tick` takes a `get` argument nothing passes, and the test replaces `sources.http_get` by hand

**File:** engine/src/engine/discovery/scheduler.py:50, engine/tests/test_found_boards.py:289
**Found:** 2026-12-01 by /audit independent (scope: current; lens: tests)
**Why it matters:** The new `get` parameter reaches only `found.find`, not the people's searches run by the same tick, and has no caller. The one scheduler test for the new step assigns the module attribute and restores it in `try/finally` instead.
**Suggested fix:** Delete the parameter and use `monkeypatch.setattr(sources, "http_get", odd)` in the test. Nothing is lost.
**Resolution:** Repaired 2026-12-01: the `get` argument of `tick` is removed and the test uses `monkeypatch`. Closed 2026-12-02 by independent /audit: scheduler.py re-read; `tick` has no `get` argument and the test uses `monkeypatch`.

## Independent review

**Status:** passed
**Target commit:** 990b67002ef55dc92db60f63c63981381d710148
**Base commit:** 9ac5da24f087417034ca81c2b4434d41191317b0
**Base ref:** main
**Spec hash:** ab4e1ea59339fa2d9a647da31dbf2a667350806e1d9c0746d0a950e32e513696
**Prepared by:** claude
**Builder model:** claude-sonnet-5-5
**Requested reviewer:** claude
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-02T05:58:08Z
**Workflow:** regular
**Check required:** no

**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-02T06:30:00Z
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

- `web: npm run lint`: pass
- `web: npm run typecheck`: pass
- `web: npm run build`: pass
- `web: npm test`: pass (510 passed, 1 skipped)
- `engine: uv run ruff check .`: pass
- `engine: uv run ruff format --check .`: pass
- `engine: uv run mypy`: pass
- `engine: uv run pytest` (test database variables set, no .env file): pass (1250 passed, 11 skipped)

### Evidence

- Range 9ac5da24f087..990b67002ef5 (16 files) read in full for engine source, migration 0034 and web changes; spec hash and tracked spec matched; only the two evidence files differed from the target.
- Search results are untrusted: links are accepted only for exact https hosts, then pass `parse_board`; the key stays out of errors and logs (`http_get` maps request errors to fixed messages, `tick` logs the exception type only).
- Allowance: claims run under an advisory lock and count the day, month and key totals; 140 plus 60 equals the key's 200.
- F-225, F-226 and F-227 re-examined against the new code and closed.

### Findings

- F-228 [P3] open

### Remaining risk

- No live SerpApi search was made (not allowed); whether Google returns enough recent board links is still unconfirmed.
- Migration 0034 was exercised only through the test database; no browser view of the Google Jobs note.
- Engine memory-limit tests are skipped on macOS (Linux only).
