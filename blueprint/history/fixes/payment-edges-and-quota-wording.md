# Fix: Payment edge cases and quota wording

**Type:** Fix
**Status:** verified
**Branch:** fix/payment-edges-and-quota-wording
**Fixes:** F-215, F-220, F-222

## The problem

Found by the reviews of Kenya plans. Two first payments at once could fail one grant
(F-215); a failed time zone read after the pass was given skipped the receipt and the
referral reward for good (F-222); and some messages promised that a pass adds more, or
that a second 7-day pass never brings an allowance (F-220).

## The fix

- Grants take a per-person transaction lock before reading the pass, and read the clock
  after it.
- The time zone read sits inside the fallback to `Africa/Nairobi`.
- Used-up autofill, drafted answer and WhatsApp alert messages say Plan and billing
  shows when the allowance renews. The billing page says adding days starts no allowance
  straight away.

## Build steps

- [x] 1. Apply the three repairs with tests. **Done when:** the new tests fail on the old
  code and Verify passes.

## Verify

Web lint, types, build, format check and tests, extension tests and types, and engine
ruff, format, mypy and pytest, with test database settings in place of `.env`.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":1174,"specSha256":"b8a55b3686994984a43b330e3e8e98c22d6e4df5644e14a47644da8b8078eaaf","branch":"refs/heads/fix/payment-edges-and-quota-wording","head":"f80cbe3abb067d6b66fbb0b5fc042019cbd4d9b6","baseRef":"refs/heads/main","baseCommit":"b4c72ef56f906834cd577bdb1a41879429036351","sourceTree":"96d3e1146a7820162bba7b950f8483635ce27dc3","landing":"local-merge","absentOptional":[]} -->

## Findings

### payment-edges-and-quota-wording/F-215 [P3] closed - Two paid grants at once for a person with no pass row lose one

**File:** engine/src/engine/quota.py:214
**Found:** 2026-11-28 by /audit (scope: current; lens: tests)
**Why it matters:** `select ... for update` locks nothing when no row exists, so both transactions insert and one fails on the primary key (reproduced: 19 of 20 concurrent pairs raised IntegrityError). The web app leaves that order `paid`, the webhook still answers 200 so Paystack does not retry, and the pass waits for the return page after two minutes or a staff retry. This code shape predates the change, but the spec's safety line relies on a two-tab payment never being refused. With an existing row the grants serialise correctly.
**Suggested fix:** Take a per-user advisory lock, or insert with `on conflict do nothing` before locking the row, and add a concurrent first-grant test.
**Resolution:** 2026-11-28: grants take a per-person transaction lock before reading the pass. `test_two_first_payments_at_once_are_both_given` fails on the old code with IntegrityError and passes now. Re-reviewed 2026-11-29 at f80cbe3 (independent): closed. The per-person transaction lock is taken before the row read; the new test passes, and with the lock removed in a temporary copy it failed 5 of 5 runs with IntegrityError.

### payment-edges-and-quota-wording/F-220 [P3] closed - Some new or remaining allowance and receipt sentences do not hold for every pass

**File:** web/src/server/emails.ts:75-80, web/src/lib/fit-view.ts:224 (also cv-view.ts:138, kit-view.ts:186, prepare-view.ts:78, research-view.ts:130), extension/src/panel.ts:31, engine/src/engine/autofill.py:83, engine/src/engine/whatsapp/allowance.py:88
**Found:** 2026-11-28 by /audit independent (scope: current; lens: quality)
**Why it matters:** A late 7-day dollar payment reads `You already had a Pro pass, which is bigger than 7 days` (labels are `7 days` and `30 days`). `a bigger pass gives more` is shown to Global pass holders, who have no bigger pass. `A pass adds more` (autofill, extension, WhatsApp) is shown to pass holders although buying the same pass again may bring no new allowance. The receipt says the added days bring no allowance of their own, yet they can complete a 30-day block and so start one (reproduced: a 55-day Pro pass plus a late 7-day payment gets a period at day 30). The rest is read only.
**Suggested fix:** Name the bought pass as `a 7-day pass`, offer a bigger pass only when one exists, and say when the allowance renews instead of that a pass adds more.
**Resolution:** 2026-11-28: the receipt sentences and the 'bigger pass gives more' quota wording are corrected. Still open: 'A pass adds more' in the autofill, WhatsApp and extension messages. Re-examined 2026-11-28 at bf5c3ce (independent, read only): the same sentence is also at `extension/src/api.ts:117`. The billing page's `a second 7-day pass adds days only` (`billing.index.tsx:274`) does not hold when the added days take the pass past day 30, for example after reward days. 2026-11-28: the four 'pass adds more' messages say Plan and billing shows when the allowance renews, and the billing page says adding days starts no allowance straight away. Message tests added for autofill and the extension panel; the billing sentence has no test (F-218). Re-reviewed 2026-11-29 at f80cbe3 (independent): closed. No `pass adds more` allowance message remains in web, engine or extension sources; the receipt and `bigger pass` wording are corrected, and the billing sentence agrees with `period_start` and `grant_pass`. The billing sentence is still untested (F-218).

### payment-edges-and-quota-wording/F-222 [P3] closed - A failed time zone read after the pass is given skips the receipt and the referral reward for good

**File:** web/src/server/billing/orders.ts:170, web/src/server/billing/orders.ts:188-193
**Found:** 2026-11-28 by /audit independent (scope: current; lens: quality)
**Why it matters:** `endDate` adds a database query after the order is already `granted` and before the receipt is sent and `rewardReferral` runs. Only the date formatting is guarded. If that query fails, `fulfil` throws, later calls return `granted` at once, and neither the receipt nor the reward is ever sent. Narrow (the database must fail right after a successful update). Read only, not reproduced.
**Suggested fix:** Put the query inside the fallback so a failed read uses `Africa/Nairobi`.
**Resolution:** 2026-11-28: the time zone read is inside the fallback. A billing test with a failing read fails on the old code and passes now. Re-reviewed 2026-11-29 at f80cbe3 (independent): closed. The query is inside the fallback; the new billing test passes, and against the base `orders.ts` in a temporary copy it fails with the injected error.

## Independent review

**Status:** passed
**Target commit:** f80cbe3abb067d6b66fbb0b5fc042019cbd4d9b6
**Base commit:** b4c72ef56f906834cd577bdb1a41879429036351
**Base ref:** main
**Spec hash:** b8a55b3686994984a43b330e3e8e98c22d6e4df5644e14a47644da8b8078eaaf
**Prepared by:** claude
**Builder model:** claude-sonnet-5-5
**Requested reviewer:** claude
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-11-29T00:09:55Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-sonnet-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-11-29T00:14:00Z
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

- `uv run --offline pytest tests/test_quota.py tests/test_autofill.py tests/test_whatsapp*.py -q -p no:cacheprovider` (engine): pass, 71 tests
- `uv run --offline ruff check .` (engine): pass
- `uv run --offline ruff format --check .` (engine): pass
- `uv run --offline mypy` (engine): pass
- `pytest tests/test_quota.py -k two_first_payments` on a temporary copy with the lock removed: fail as expected, 5 of 5 runs (IntegrityError)
- `npx --no-install vitest run tests/billing.test.ts` (web): pass, 23 tests
- `vitest run tests/billing.test.ts -t "time zone cannot be read"` on a temporary copy with the base `orders.ts`: fail as expected
- Temporary probe `zz-probe.test.ts` in a temporary web copy: pass, 3 tests; its output reproduced F-223 and F-224
- `npm run typecheck` (web): pass
- `npm run lint` (web): pass
- `npx --no-install prettier --check` on the three changed web files: pass
- `npx --no-install vitest run` (extension): pass, 63 tests
- `npm run typecheck` (extension): pass

### Evidence

- Target equals HEAD, `main` is the merge base, and the spec hash matches; only this record differed from the target before the review
- Complete delta read: `quota.py`, `autofill.py`, `whatsapp/allowance.py`, `orders.ts`, `billing.index.tsx`, extension `api.ts` and `panel.ts`, their tests, and the spec and ledger edits
- Security: the advisory lock key is a bound parameter built from a typed UUID; no new input, route, permission or logged data
- Performance: the lock is held only for one grant transaction and is per person (hash collisions aside); no other path takes it after the entitlement row lock, and `grant_pass` is the only writer of that row found in engine sources
- Wording: Plan and billing renders `UsageCard`, whose note gives the next allowance date or says none starts before the pass ends; drafted answers use the `tailor` allowance, which every plan has
- No skipped or focused tests added; no em or en dashes in added lines

### Findings

- F-215, F-220, F-222 closed
- F-223 (P3, open), new
- F-224 (P3, open), new

### Remaining risk

- Full engine suite, full web suite, web build and repository-wide web format check were not run in this review (Check not required)
- Run-state activity was not published because this review was limited to writing the ledger and this record
- No browser check of the billing sentence or the extension panel; the billing sentence has no test (F-218)
- Passes with no further allowance still get messages saying Plan and billing shows when it renews; that page then says none starts before the pass ends
- Reading the clock after the lock has no test, since the concurrency test passes a fixed time
- A failed time zone read now falls back without a log line
- Installed extensions keep the old wording until a new release is shipped
- Fresh-context, adapter and model identity are declared metadata, not cryptographic proof
