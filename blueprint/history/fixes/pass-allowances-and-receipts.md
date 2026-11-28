# Fix: Pass allowances and receipts

**Type:** Fix
**Status:** verified
**Branch:** fix/pass-allowance-and-wording
**Fixes:** F-211, F-212, F-213, F-214

## The problem

Found by the review of Kenya plans: days left over from an upgrade or a free reward
could bring extra full allowances; wording said allowances restart on the 1st; and a
smaller pass paid over a bigger one was receipted as a 30-day pass.

## The fix

- Days turned into another plan's days never grow in number (F-212).
- The app says the real renewal date, or that the pass brings no further one (F-213).
- The receipt and return page say what the payment did (F-214).
- F-211 is accepted by the user (2026-11-28). A first repair of the period rule caused
  F-219 and is removed: a new allowance starts after each 30 days of a pass, as before.

## Build steps

- [x] 1. Apply the repairs with tests. **Done when:** the new tests fail on the old rules
  and Verify passes.

## Behaviour that changes

- Upgrading from the dollar 7-day plan gives at most the days that were left.
- An early upgrade can still carry a second allowance on its converted days (accepted).

## Verify (2026-11-28, second round)

Web lint, types, build, format check and tests (509 passed, 1 skipped), the renewal
note test in a New York time zone, extension tests (63) and types, and engine ruff,
format, mypy and pytest (1,212 passed, 11 skipped) passed, with test database settings
in place of `.env`. The first review round (changes requested, F-219) was of commit
`22e2755`; these changes came after it.

## Findings

### pass-allowances-and-receipts/F-211 [P2] accepted - Converted days start further full allowance periods

**File:** engine/src/engine/quota.py:245, engine/src/engine/quota.py:95
**Found:** 2026-11-28 by /audit (scope: current; lens: security)
**Why it matters:** An upgrade resets the allowance period and adds converted days to the new 30, and `period_start` gives a full new allowance for any remainder. Reproduced: Starter, then Plus one day later, gives 42.4 days and two allowance periods, so 12 days carry a second whole Plus allowance (KES 498 paid, two Plus periods of model work against KES 698 for two Plus passes). Even a fraction of a day over 30 does the same. The spec's build record names this as known; it is not an accepted finding.
**Suggested fix:** Needs the user's decision: pro-rate the allowance of a part period, or let the first period run to the pass end when only converted days are over 30, or accept it with a reason.
**Resolution:** 2026-11-28. A later allowance period starts only when the pass runs for all 30 days of it, so converted or bonus days stay with the period before. No new storage. Tested. Re-reviewed 2026-11-28 at 22e2755 (independent): odd days no longer carry an allowance (probe and `test_quota.py`), but the repair introduced F-219, so this entry is not closed. 2026-11-28: accepted by the user in chat. Reason: the repair (a later period only for a further full 30 days) could leave a person who pays again with no new allowance (F-219), so the earlier rule is restored; it errs towards giving extra. Worst case: an early upgrade carries a second allowance on its converted days.

### pass-allowances-and-receipts/F-212 [P2] closed - Free referral and staff days are converted at the full list price, and the 7-day plan has the dearest day

**File:** engine/src/engine/quota.py:54, engine/src/engine/quota.py:245
**Found:** 2026-11-28 by /audit (scope: current; lens: security)
**Why it matters:** A `week` day is valued at 92.86 shillings against 23.3 for `ke_pro`, and the conversion does not know whether the days were bought. Reproduced: 7 unpaid `week` days (a referral reward from a dollar buyer) plus one KES 699 Pro payment give 57.9 days and two allowance periods; 70 unpaid days (ten rewards) give 309 days and eleven periods. Before this change an upgrade kept the day count (7 or 70 days). A `week` pass bought at the old KES 249 price, if any is running, converts at the dollar value too.
**Suggested fix:** Needs the user's decision: convert only paid days by price and carry free days one for one (or drop them), or accept the rule with a reason.
**Resolution:** 2026-11-28. Days turned into another plan's days are capped at the number there were, for upgrades and late smaller payments. With F-211, ten free 7-day rewards then Pro give 100 days and three periods (before: 309 and eleven). Tested. Re-reviewed 2026-11-28 at 22e2755 (independent): closed. Both conversion paths go through `_converted`, which never returns more days than it was given; `test_quota.py` passes. Free days still add up to further allowances once the pass runs 60 days or more, as the spec's 30-day rule says. Later on 2026-11-28 the earlier period rule was restored: ten free 7-day rewards then Pro give 100 days and four allowances; days still never multiply.

### pass-allowances-and-receipts/F-213 [P2] closed - Wording about when an allowance renews is false for passes

**File:** web/src/routes/_app/billing.index.tsx:274, web/src/components/UsageCard.tsx:72, engine/src/engine/ai/errors.py:45, web/src/lib/fit-view.ts:224
**Found:** 2026-11-28 by /audit (scope: current; lens: quality)
**Why it matters:** A pass counts 30-day periods from the day it was given. The billing page shows `It starts again on the 1st of each month` in the usage card under the new sentence that says otherwise, and the quota messages (engine, and the cv, fit, kit, prepare and research views) say the same to a pass holder. A Starter holder who runs out on 28 November is told to expect more on 1 December and gets nothing until the 30th day. The new sentence `a new allowance starts when these 30 days end` is also shown to 7-day holders (buying the same pass again adds days but no allowance until day 30; reproduced: two 7-day passes give 14 days and one period) and to passes longer than 30 days after conversion. Part of this wording predates the change.
**Suggested fix:** Word the renewal by plan: the 1st for free, the period date (or `30 days after your pass started`) for a pass, and say plainly that a repeated 7-day pass adds days but no new allowance.
**Resolution:** 2026-11-28. The usage answer carries `renewsAt` (null when the running pass brings no more) and the card says that date. Quota messages no longer name the 1st or a month; the billing page, terms and deploy notes state the rule. One effect: a referral's 7 days on a running pass no longer start a new allowance. Re-reviewed 2026-11-28 at 22e2755 (independent): closed. No quota message or card names the 1st or a month to a pass holder, and `renewsAt` matched the engine's period in the cases probed. Smaller wording gaps are F-220; the backdated period is F-219. Later on 2026-11-28: wording and `renewsAt` follow the restored rule (a new allowance after each 30 days of a pass).

### pass-allowances-and-receipts/F-214 [P2] closed - A smaller pass paid over a bigger one is receipted as a full 30-day pass of the smaller plan

**File:** web/src/server/billing/orders.ts:73, web/src/server/billing/orders.ts:163, web/src/routes/_app/billing.return.tsx:28
**Found:** 2026-11-28 by /audit (scope: current; lens: quality)
**Why it matters:** Two tabs or a late payment: a Starter order granted while Pro runs becomes about 6.4 Pro days with no new allowance (reproduced in the engine: 30 days become 36.4). `grant` discards the engine's answer, so the receipt says `Your Starter pass is active for 30 days` and the return page says the bigger allowance is ready. Both are untrue, and the receipt is the person's record of the payment (read, not exercised in the web app).
**Suggested fix:** Keep the engine's returned plan and end date, and word the receipt and return page from them when the plan differs from the order.
**Resolution:** 2026-11-28. The engine's answer is kept: the receipt gives the end date, and for a smaller pass paid over a bigger one says it added days to that pass and brings no new allowance. The return page no longer claims a bigger allowance. Tested through `fulfil`; no real payment. Re-reviewed 2026-11-28 at 22e2755 (independent): closed. The receipt and return page follow the engine's answer; `billing.test.ts` and `emails.test.ts` pass. Label grammar for dollar passes is in F-220. No real payment or sent email.

### pass-allowances-and-receipts/F-219 [P1] closed - A pass bought during odd days starts its allowance period in the past, so the new payment can bring nothing

**File:** engine/src/engine/quota.py:111-114, engine/tests/test_quota.py (`test_days_left_over_from_an_upgrade_bring_no_new_allowance`)
**Found:** 2026-11-28 by /audit independent (scope: current; lens: security)
**Why it matters:** While a pass is in its odd days after day 30, `period_start` is capped at the first period. Extending it so that it runs 60 days or more lifts the cap, and the period jumps back to day 30, so use already taken from the first period is counted again against the new one. Reproduced: Starter 30 days plus a free 7, all 10 CV reads used on day 33, Starter bought again on day 36: the period moves from day 0 to day 30, used stays 10 of 10 to the last second of the pass (day 67) and `renews_at` is None, so KES 149 buys no allowance. Same result for a Plus upgrade tail renewed on day 40 (20 of 20, no renewal). `autofill.py` and `whatsapp/allowance.py` count from the same date, and by the code (read, not run) 7-day passes bought repeatedly reach the same jump at 60 days. Before this change the day-30 period had already started when the use happened. Terms say another allowance comes with each further full 30 days. The existing test asserts the backdated date and counts no use.
**Suggested fix:** Never move a period start earlier than the payment that creates it: when a grant finds the pass past its last allowed period, keep or record an anchor so the further period starts no earlier than that moment, without letting free tail days earn an allowance (F-211). This may need a stored period anchor. Add a test that spends allowance in the odd days, pays, and checks what is left.
**Resolution:** 2026-11-28: the rule that caused it is removed and the earlier period rule restored. `test_paying_again_never_takes_an_allowance_away` holds the reviewer's case: the allowance of the odd days stays, and the next starts at day 60. Re-reviewed 2026-11-28 at bf5c3ce (independent): closed. `period_start` no longer depends on the pass end. Probe: both reproduced cases (Starter, and Plus with a free tail) keep the period at day 30 with use counted, and a fresh allowance starts at day 60 of a pass ending on day 67. A seeded run of random grants (120 people, up to 6 grants each) found the period only staying or moving to the payment moment, days never growing, and `renews_at` agreeing with `period_start`. The converted-days allowances that return with this rule are F-211, accepted.

## Independent review

**Status:** passed
**Target commit:** bf5c3cee200b7ddf6114a572ad3ba6767c1ef43b
**Base commit:** 2a5cb9d011e0775181c8c615b5095ea0dba9d07b
**Base ref:** main
**Spec hash:** 44ea75cb986dd93192cdf3e46d19e9131c13dca2572d0b3cf9de6cdf4941f30b
**Prepared by:** claude
**Builder model:** claude-sonnet-5-5
**Requested reviewer:** claude
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-11-28T18:16:43Z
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
**Reviewed at:** 2026-11-28T18:20:44Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Commands

- `uv run pytest tests/test_quota.py tests/test_autofill.py tests/test_whatsapp.py` (engine): pass, 45 tests
- `uv run pytest tests/test_whatsapp_allowance.py tests/test_whatsapp_digest.py tests/test_plan_cost.py` (engine): pass, 19 tests
- Scratch probe of the F-219 cases, a late payment and random grant invariants (engine, outside the checkout): pass, 3 tests
- `uv run ruff check` and `ruff format --check` on the changed engine files, `uv run mypy src/engine/quota.py`: pass
- `npx vitest run` on billing, emails, usage-api, title-research and pricing-page tests (web): pass, 41 tests
- `npx vitest run tests/usage-api.test.ts` with `TZ` set: pass in America/New_York and Pacific/Pago_Pago; fail in Pacific/Kiritimati and Pacific/Auckland (F-221)
- `npx tsc --noEmit` and `npx prettier --check` on the changed web files: pass
- `npx vitest run tests/panel.test.ts` (extension): pass, 13 tests
- `git diff --check 2a5cb9d..HEAD`: pass

### Evidence

- Target, base, merge base and spec hash matched the request; only `review.md` differed from the target before the review
- Read the code, test and docs delta of `2a5cb9d..bf5c3ce`, with the callers of `period_start`, `grant_pass`, the usage report and the receipt
- `period_start` matches the base rule again; extending a pass never changes its start, so a payment cannot move a period earlier than itself
- Both conversion paths use `_converted`, which never returns more days than given (F-212 still holds)
- `renews_at` reaches the web app unchanged in camelCase and agreed with `period_start` in the probe
- Receipt text is escaped in HTML and follows the engine's returned plan and end date (F-214 still holds)

### Findings

- F-219: closed
- F-221: reopened (P3)
- F-222: new, P3, open
- F-220: open, notes added
- F-211: accepted by the user, not reopened

### Remaining risk

- Full web, engine and extension suites and the web build were not repeated; the builder's results in the spec were not re-verified
- No real payment, sent email or browser view of the billing, return or usage screens
- The receipt's time zone choice and its fallback have no test (read only)
- Concurrent grants were not re-tested (F-215 open); F-215 to F-218, F-220, F-221 and F-222 remain open at P3
- The Blueprint run-state helper was not run, because the review was limited to writing the two evidence files
