# Fix: Stop background CV reading and preparation when an account is deleted

**Type:** Fix
**Status:** verified
**Branch:** fix/stop-background-jobs-on-account-deletion

## The problem

`DELETE /internal/account` does not stop a CV parse (`cv/parse_service.py`) or a job
preparation (`jobs/preparing.py`) that is already running. Reproduced on 2026-11-27 with a
model provider that holds its reply: the deletion returns 204, then the released task writes
`usage_event` (both) and `ai_cache` (preparation) rows for the deleted person, and
preparation goes on to call the model again.

## The fix

- `ParseJobs` and `PrepareJobs` remember each task's owner and gain `cancel(user_id)`, which
  cancels that person's tasks, waits for them, and then marks any row still `parsing` or
  `running` as failed with code `interrupted`, so a failed deletion leaves a retryable row.
- `delete_my_account` awaits both before `delete_account`.
- Same shape as the title research fix. Other people's tasks and shutdown are unchanged.

## Build steps

- [x] 1. Add the cancel methods, call them from the route, and add `tests/test_account_deletion.py`.
  **Done when:** the new tests show no further model call and no row for the deleted person
  for both job types, another person's task still finishes, and a failed deletion leaves no
  row stuck as running.

## Verify

In `engine/`: `ruff check`, `ruff format --check`, `mypy src`, `pytest`. Then an
independent review (deletion of personal data). No screen, so no browser check.

## Out of scope

Request handlers and the discovery scheduler that are mid-run during a deletion.

## Step notes

**Approval:** the user's task brief for this session served as the approved spec.

**Verify (2026-11-27):** the four new tests failed on the old code (a stray `usage_event`, a
second model call) and pass now. `ruff check`, `ruff format --check` and `mypy src` pass;
`pytest` 1154 passed, 11 skipped. Plain `mypy` still reports 6 errors in 4 older test files
that this branch does not touch.

## Independent review

Not run. On 2026-11-28 the user chose to commit and merge this fix without it.

