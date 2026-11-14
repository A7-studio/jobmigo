# Feature: Monthly allowances, and data export and deletion

**From build-plan:** 43 (new) and 17
**Status:** verified by automated tests; not yet used in a browser
**Branch:** feature/usage-caps

## What was built

- Allowances (migration 0024 adds `entitlement`): each kind of model work has a monthly limit by plan, counted from the usage ledger in the gateway after the cache is tried, so an answer already paid for, a cache hit, a failed call or a rejected reply is never charged and last month never counts. Free: 10 CV reads, 100 quick checks, 120 fit-check and brief calls (about 60), 60 CV and letter calls (about 30), 40 messages. Pro: five times that. A paid plan that has ended is the free plan again. When the limit is reached the call is refused with `quota_reached` (429) before any model is reached, with plain wording on every screen. `GET /internal/usage` and a "This month" card on Settings show what was used in whole things, with the plan name.
- Data export: the engine writes everything held for one person, table by table, as one JSON document (the same tables deletion clears, so what can be deleted can be exported; a test checks it), and the web serves it as a file download. CV files are downloaded from the CV page.
- Account deletion: the engine removes the person's files and rows, then the web removes their account and login. If the engine step fails, nothing else is removed, so it can be retried. A staff account is refused. Typing "delete" is required.
- Settings: "Your data" (download, delete with confirmation) replaces the placeholder.

## Notes

- Engine: ruff, mypy and 1,027 tests pass. Web: lint, typecheck, build and 349 tests pass.
- Needs migration 0024 and an engine restart. Setting a person's plan is for the billing work (a staff action).
- The independent review was not repeated for this feature.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1850,"specSha256":"23be5e9ed3dc76eb5ef4ca9008b0afdd921f662df348550e2f8e757618513c75","branch":"refs/heads/feature/usage-caps","head":"3a042c7fa70e7fd5db9d90491182c26183463d25","baseRef":"refs/heads/main","baseCommit":"1761e4126c8938fa237eb282fae6664d59930aaf","sourceTree":"b1157f63f5a919203af95986efd5418446f03944","landing":"local-merge","absentOptional":[]} -->

## Independent review

Not run for this fix, at the founder's request.
