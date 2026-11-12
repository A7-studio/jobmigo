# Feature: First-run questions

**From build-plan:** 41c1 (the setup part of 41c)
**Status:** verified
**Branch:** feature/front-door

## What was built

- Today shows "Three quick questions" to anyone with no target roles on any kind of work: what kind of work (one-tap role suggestions cut from the person's own job titles, plus their own words), where they would work (remote, hybrid, in an office, and an optional city), and the least they would accept (optional, a month or a year). Answering sets up the search without the word "track" and starts the first search straight away.
- It uses the person's existing job track when there is one and creates "My job search" when not. A role typed but not yet added still counts.
- Pure rules in `setup-view.ts` (`shortRoles`, `roleSuggestions`, `checkSetup`, `needsSetup`), tested.
- Google sign-in needed no new code: the button already appears when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are in `.env`.

## Left for 41c

The guest try (paste a job link with no account), which needs the CV step for a guest, per-visitor limits and a temporary guest identity, and should wait for hosting.

## Notes

- Seen live: with the roles cleared (and restored afterwards from a saved copy), the card showed short role suggestions, saved to the existing job track, and the first search ran (322 postings, 13 new).
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1419,"specSha256":"dbc7d378ff8138e7bbe5117124ad088086cbd53cf5c484448dfd34918aa7d45e","branch":"refs/heads/feature/front-door","head":"4df75cd8f554f7a98b6635429374efd0fc049ca5","baseRef":"refs/heads/main","baseCommit":"4ede100bf5015927cfb9ffbff637f7721665c3e6","sourceTree":"5d02feb99d78199a54700c761609442560e2da1c","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
