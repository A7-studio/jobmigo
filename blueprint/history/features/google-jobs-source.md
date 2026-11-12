# Feature: Google Jobs source (SerpApi)

**From build-plan:** 10c (a part of feature 10)
**Status:** verified
**Branch:** feature/google-jobs-source

## What was built

- Migration `0018_serpapi.py`: `serpapi` allowed as a source, and `source_call` (searches used per person, source and month).
- Engine: a SerpApi Google Jobs adapter (apply link, place, salary and age such as "3 days ago"), run for each track within a monthly allowance of 200, counted only when SerpApi answers; the key comes from `SERPAPI_API_KEY`, is never logged or put in an error, and the HTTP library's request logging is silenced because it prints addresses. Without a key the source is skipped with one plain sentence.
- Web: a Google Jobs checkbox under "Where to look" with how many searches are left, disabled until the key is present.

## Notes

- Seen live: the key works and the search returned Kenyan postings. Results were few because the test tracks have no target roles, so the search used track names.
- No independent review was run, at the founder's request.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1050,"specSha256":"501b681b7e76284af42f6de5b795aac45a918558c3c5407ae2846c24832e7cd8","branch":"refs/heads/feature/google-jobs-source","head":"4de11ba5cebd32566e9e53defc831fe1ae853bed","baseRef":"refs/heads/main","baseCommit":"07f4d2faee8c3e071b41d62fb146cb5391e85393","sourceTree":"8e8843d0900ab10a544f03d83a0e0819c2aa2e79","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
