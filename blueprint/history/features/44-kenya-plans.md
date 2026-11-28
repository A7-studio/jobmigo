# Feature: Kenya plans

**From build-plan:** feature 44
**Build attempt:** 1
**Branch:** feature/kenya-plans
**Status:** verified

## Approved decisions (2026-11-28)

- Kenya, 30 days each: Starter KES 149, Plus KES 349, Pro KES 699.
- Dollar passes unchanged: $5 for 7 days, $12 for 30, $29 for 90, with their limits.
- One pass at a time: the same plan adds days; a bigger one starts now and the unused
  days are converted by price; a smaller one can be bought after the pass ends.
- Shilling prices are paid by M-Pesa or other mobile money only; dollars by card.
- The new free plan applies to everyone.

## Allowances

| | Free | Starter | Plus | Pro (Kenya) |
|---|---|---|---|---|
| Fit checks and briefs (calls) | 4 | 10 | 30 | 60 |
| CV and letter calls | 2 | 4 | 12 | 30 |
| Messages | 0 | 2 | 5 | 15 |
| Job study calls | 0 | 0 | 0 | 60 |
| CVs read | 5 | 10 | 20 | 30 |
| Quick checks | 100 | 100 | 200 | 500 |
| Form autofills | 3 | 10 | 30 | 100 |
| WhatsApp alerts | 0 | 4 | 10 | 20 |
| CV files kept | 5 | 10 | 10 | 20 |
| Contact lookups | 3 | 3 | 8 | 15 |

A guest gets one fit check (was three), so a new free account still has one left.

## Safety

- The amount, currency, plan and days come from our own price list, never the browser.
- A smaller plan is refused before any payment starts. If one is paid anyway (two tabs,
  a late payment), it is never refused: it becomes days of the running plan by price.

## Build steps

1. [x] Engine plans, limits and switching rules. **Done when:** tests cover each rule.
2. [x] Products, checkout, screens and wording. **Done when:** tests cover price,
   currency, channel and the refused smaller plan; lint and types pass.
3. [x] Full Verify passes.

## Build record (2026-11-28)

- Verify passed with test database settings in place of `.env`: web lint, type check,
  build and 506 tests (1 skipped); engine ruff, format, mypy and 1,209 tests (11
  skipped). The CI web format check passes.
- Not done: no screen was viewed in a browser, no Paystack payment was made, and
  mobile money was not checked on a Paystack account.
- Known: after an upgrade, converted days beyond 30 start a further allowance period.

## Independent review

**Status:** passed
**Target commit:** 09728cd798f264dc4b485674cd91dd6fc8425c40
**Base commit:** d9c1b446d2ab3abaf945173908a3dc1223dceb20
**Base ref:** main
**Spec hash:** 674ec959c428dda924e73f93ffd9aade2859d819289b96e8a3eea42753935429
**Prepared by:** claude
**Builder model:** claude-sonnet-5-5
**Requested reviewer:** claude
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-11-28T13:34:21Z
**Workflow:** regular
**Check required:** no

### Handoff

Review the active spec and the complete `<base>..<target>` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-11-28T13:47:10Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Commands

- `uv run ruff format --check .` (engine): pass
- `uv run ruff check .` (engine): pass
- `uv run mypy src` (engine): pass
- `uv run pytest -q -p no:cacheprovider` (engine, test database): pass, 1209 passed, 11 skipped
- `npx prettier --check src tests` (web): pass
- `npx tsc --noEmit` (web): pass
- `npx eslint` (web): pass
- `node node_modules/vitest/vitest.mjs run` (web, test database): pass, 506 passed, 1 skipped
- Scratch reproduction script against `jobmigo_engine_test` (conversion, periods, late payment, concurrent grants, 0033 down and up): pass (ran to completion)
- `npm run build` (web): unavailable, not run in this review

### Evidence

- Reviewed `d9c1b446..09728cd7` (42 files) with callers; HEAD, merge base with `main` and spec hash matched; only the two review files differ from the target.
- Browser input at checkout reaches only the product id and promo code; amount, currency, channel, plan and days come from `web/src/lib/pricing.ts`, a mismatching currency is refused, and the smaller-pass check happens before an order is made and fails closed.
- `fulfil` still verifies status, reference, amount and currency with Paystack and claims the order before granting; the staff grant route does not forward `paid`.
- Every per-plan table in the engine (limits, autofill, alerts, CV files, contact lookups, rank, day value) and the web plan lists name all six plans; the limits match the spec table; the web order table has no plan constraint.
- Migration 0033 upgrade and downgrade run; with rows present the downgrade moves Kenya plans to `week` and restores the old constraint.

### Findings

- F-211 [P2] open, F-212 [P2] open, F-213 [P2] open, F-214 [P2] open
- F-215 [P3] open, F-216 [P3] open, F-217 [P3] open, F-218 [P3] open
- No P0 or P1 finding from this change.

### Remaining risk

- `npm run build` (web) was not run here; the build record reports it passing.
- No screen was viewed in a browser, no Paystack payment was made, and mobile money for KES was not confirmed on a Paystack account. The channel limit is sent when the payment is initialised and is not re-checked at verification.
- If the engine applies a grant but the answer is lost, the retry grants again (predates this change; read only).
- Deploy rollback across a new migration was not exercised.
- Findings from earlier work items in the ledger were not re-examined.
