# Fix: Compare pay across currencies with a fixed rate table

**Type:** Fix
**Status:** verified
**Branch:** fix/compare-pay-across-currencies

## The problem

The pay check (`eval_band.salary_check`) compares a posting's pay with the track's
monthly floor only when both name the same currency. A remote job paying USD 4,000 a
month against a KES 150,000 floor shows "Not stated, or cannot be compared", which is
most remote jobs for anyone outside the US.

## The fix

1. **A fixed rate table in the engine**, one small module (`engine/jobs/fx.py`): units
   per US dollar for USD, KES, EUR and GBP (the floor currencies the app offers), plus
   ZAR, CAD and AUD, which remote postings often use, and the date the rates were
   last set. Rates come from a public source at build time. Updating them later is a
   one-line edit and a deploy. Nothing is fetched at run time and nothing costs money.
2. **`salary_check` converts when the currencies differ** and both are in the table:
   the posting's monthly top is converted into the floor's currency, then the same rules
   apply as today (meets, below, or unknown). A currency not in the table stays
   unknown, as today.
3. **The result says it was converted:** new fields `converted`, `postingCurrency`,
   `postingOriginalMonthly` and `ratesAsOf`. Same-currency results are unchanged.
4. **The job page says it is approximate.** For example: "Meets your floor", with the
   note "About 516,000 KES a month (USD 4,000 converted at a fixed rate from
   2026-12-09, so treat it as approximate)."

Old evaluations keep the figures they were made with. Changing rates does not re-run
evaluations, so it never uses anyone's fit checks.

Must not break: same-currency comparisons, the evaluation cache, the paid-step gates.

## Build steps

- [x] 1. Rate table and conversion in the engine, with tests. Done when: tests show USD
  4,000 a month meets a KES 150,000 floor, USD 1,000 is below it, an unknown currency
  stays unknown, and same-currency results are unchanged.
- [x] 2. Web types and the job page note, with tests. Done when: fit-view tests show
  the converted note with both currencies and the rates date.

## Verify

Run the AGENTS.md Verify command. In the browser, check a job paying in USD against the
KES floor and read the pay row.

## Evidence

- Rates set 2026-12-08 from mid-market quotes (exchangerates.org.uk, Google Finance),
  cross-checked with I&M Bank Kenya. INR was dropped from the plan: no reliable dated
  rate was found.
- Verify: web lint, typecheck and build pass; web tests 551 passed, 1 skipped; engine
  ruff, format, mypy pass and pytest 1255 passed, 11 skipped.
- `test_evaluating.py` switched a floor currency to EUR to make the pay unknown; EUR now
  converts, so it uses NGN (outside the table) instead.
- Not checked in the browser: the local guest's fit checks were removed with its CV in
  the storage test, so no job had a pay row to show. The page text is covered by
  `fit-view.test.ts` with the exact sentence.
