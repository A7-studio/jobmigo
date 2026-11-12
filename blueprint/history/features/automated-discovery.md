# Feature: Automated job discovery

**From build-plan:** features 6 and 10 (first part), with the Today list from 9
**Status:** verified
**Branch:** feature/automated-discovery

## What was built

- Migration `0017_discovery.py`: `discovery_setting` (one row per person: on or off, hour, time zone,
  sources, company boards, extra words, how old a posting may be), `discovery_run` (what each search
  did) and `discovery_match` (a posting found for a track: state new, kept, skipped or filtered, a score
  and plain reasons, the filter reason).
- Engine `discovery/`: feed adapters for Remotive, Remote OK, Jobicy, Himalayas and Greenhouse and Lever
  company boards (public feeds only, timeout, size cap, one sentence per failing feed); rule-based
  matching (title against the track's target roles, confirmed skills, the person's own words, an
  entry-level penalty) and the existing dealbreaker gates; a run that drops what the person already has
  or skipped, stores the best 50 new and 100 filtered, and forgets old unreviewed ones; a daily
  scheduler in the engine lifespan (once a day after the chosen hour in the person's zone, catch-up on
  start); routes for overview, settings, run, matches and keep or skip. Keeping a match saves it as a job
  through the same path as a pasted one.
- Gates: "Latin America" added to the region limits. A region limit with no eligibility notes lowers the
  score and says so on the card instead of passing silently.
- Web: proxy handlers and routes, `discovery-api.ts`, `discovery-view.ts`, and on Today a "Jobs for you"
  list (found today first, why each fits, keep, skip, put back, open the posting), filters for to decide,
  filtered out, skipped and kept, a Search now button, and a Customise search form.

## Left out

- The model fit check on the best matches at discovery time (a kept job gets it when opened).
- JSearch, salary-floor filtering, notifications.

## Notes

- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1986,"specSha256":"f8f503524a0412840990e99a62090f5ab8f226b08ff8c30c28b9db0cd681c6f1","branch":"refs/heads/feature/automated-discovery","head":"2becccb31ada623adbd593e2df0cc74a72e999e2","baseRef":"refs/heads/main","baseCommit":"264a8b7010c4171076b918ebc710c767ff3e10c3","sourceTree":"61ba8510389d404646942fd00291be34e652f7d1","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
