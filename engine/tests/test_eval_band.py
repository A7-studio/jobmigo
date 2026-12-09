"""The band, main gap, summary and checks: pure code, no model."""

import pytest

from engine.jobs import fx
from engine.jobs.eval_band import (
    Judged,
    Pay,
    band_for,
    main_gap,
    region_check,
    salary_check,
    summary,
    work_mode_check,
)


def j(importance: str, status: str, need: str = "x", note: str = "") -> Judged:
    return Judged(need, importance, status, note)


def musts(*statuses: str) -> list[Judged]:
    return [j("must", s, f"need {i}") for i, s in enumerate(statuses)]


@pytest.mark.parametrize(
    ("reqs", "band"),
    [
        (musts("met", "met", "met"), "strong"),
        (musts("met", "partial", "met"), "good"),
        (musts("met", "gap", "met"), "stretch"),
        (musts("met", "unknown", "met"), "stretch"),
        (musts("met", "gap", "gap"), "poor"),
        (musts("gap", "unknown", "met", "met"), "poor"),
        (musts("gap"), "poor"),  # the only must-have is a gap: more than half
        (musts("unknown"), "stretch"),
        (musts("gap", "met"), "stretch"),  # exactly half is not more than half
    ],
)
def test_the_band_follows_the_must_haves(reqs: list[Judged], band: str) -> None:
    assert band_for(reqs) == band


def test_an_important_gap_lowers_strong_to_good() -> None:
    assert band_for([*musts("met", "met"), j("important", "gap")]) == "good"
    assert band_for([*musts("met", "met"), j("important", "met")]) == "strong"
    assert band_for([*musts("met", "met"), j("nice", "gap")]) == "strong"
    assert band_for([*musts("met", "met"), j("important", "unknown")]) == "strong"


def test_without_must_haves_the_important_ones_decide() -> None:
    assert band_for([j("important", "met"), j("nice", "gap")]) == "strong"
    assert band_for([j("important", "gap"), j("important", "met")]) == "stretch"
    assert band_for([j("important", "gap"), j("important", "gap")]) == "poor"
    assert band_for([j("important", "partial"), j("important", "met")]) == "good"


def test_with_only_nice_requirements_they_decide() -> None:
    assert band_for([j("nice", "met")]) == "strong"
    assert band_for([j("nice", "gap")]) == "poor"


def test_no_requirements_has_no_band() -> None:
    with pytest.raises(ValueError, match="no requirements"):
        band_for([])


def test_the_band_never_depends_on_a_requirements_note_or_order() -> None:
    a = [j("must", "met", "a", "n"), j("must", "gap", "b", "m")]
    assert band_for(a) == band_for(list(reversed(a))) == "stretch"


def test_the_main_gap_is_the_first_gap_then_the_first_unknown() -> None:
    reqs = [
        j("must", "met", "a"),
        j("must", "unknown", "b", "no evidence"),
        j("must", "gap", "c", "none"),
        j("must", "gap", "d"),
    ]
    assert main_gap(reqs) == {"need": "c", "status": "gap", "note": "none"}
    assert main_gap(reqs[:2]) == {
        "need": "b",
        "status": "unknown",
        "note": "no evidence",
    }
    assert main_gap([j("must", "met"), j("must", "partial")]) is None


def test_the_main_gap_ignores_requirements_that_do_not_decide() -> None:
    reqs = [j("must", "met", "a"), j("nice", "gap", "b")]
    assert main_gap(reqs) is None


def test_the_summary_counts_met_and_partial_as_evidence() -> None:
    reqs = musts("met", "partial", "gap", "unknown")
    assert summary(reqs) == "Evidence for 2 of 4 must-haves"
    assert (
        summary([j("important", "met")]) == "Evidence for 1 of 1 important requirements"
    )
    assert summary([j("nice", "gap")]) == "Evidence for 0 of 1 requirements"


def pay(
    minimum: int | None = None,
    maximum: int | None = None,
    currency: str | None = "USD",
    period: str | None = "month",
) -> Pay:
    return Pay(minimum, maximum, currency, period, "a quote")


def test_a_monthly_posting_is_compared_with_the_monthly_floor() -> None:
    assert salary_check(pay(1500, 2500), 1000, "USD")["status"] == "meets"
    assert salary_check(pay(500, 900), 1000, "USD")["status"] == "below"
    assert salary_check(pay(500, 900), 1000, "USD")["postingMonthly"] == 900


def test_a_yearly_posting_is_divided_by_twelve() -> None:
    result = salary_check(pay(None, 60_000, period="year"), 1000, "USD")
    assert result["status"] == "meets"
    assert result["postingMonthly"] == 5000
    assert salary_check(pay(None, 9_000, period="year"), 1000, "USD")["status"] == (
        "below"
    )


def test_the_top_of_a_range_counts() -> None:
    assert salary_check(pay(500, 1500), 1000, "USD")["status"] == "meets"


def test_a_lone_minimum_is_never_below() -> None:
    assert salary_check(pay(500), 1000, "USD")["status"] == "unknown"
    assert salary_check(pay(1200), 1000, "USD")["status"] == "meets"


@pytest.mark.parametrize(
    ("posting", "floor", "currency"),
    [
        (None, 1000, "USD"),
        (pay(1500, 2500), None, "USD"),
        (pay(1500, 2500), 1000, None),
        (pay(1500, 2500, currency="NGN"), 1000, "USD"),
        (pay(1500, 2500), 1000, "XYZ"),
        (pay(1500, 2500, currency=None), 1000, "USD"),
        (pay(1500, 2500, period=None), 1000, "USD"),
        (pay(15, 25, period="hour"), 1000, "USD"),
        (pay(None, None), 1000, "USD"),
    ],
)
def test_anything_that_cannot_be_compared_is_unknown(
    posting: Pay | None, floor: int | None, currency: str | None
) -> None:
    result = salary_check(posting, floor, currency)
    assert result["status"] == "unknown"
    assert result["postingMonthly"] is None


def test_another_currency_is_converted_into_the_floors() -> None:
    usd = fx.UNITS_PER_USD
    result = salary_check(pay(None, 4000), 150_000, "KES")
    assert result["status"] == "meets"
    assert result["postingMonthly"] == round(4000 * usd["KES"])
    assert result["converted"] is True
    assert result["postingCurrency"] == "USD"
    assert result["postingOriginalMonthly"] == 4000
    assert result["ratesAsOf"] == fx.RATES_AS_OF

    assert salary_check(pay(500, 1000), 150_000, "KES")["status"] == "below"
    # A yearly posting is made monthly first, then converted.
    yearly = salary_check(pay(None, 60_000, "EUR", "year"), 3000, "USD")
    assert yearly["postingOriginalMonthly"] == 5000
    assert yearly["postingMonthly"] == round(5000 / usd["EUR"])
    assert yearly["status"] == "meets"


def test_a_same_currency_result_is_not_marked_converted() -> None:
    result = salary_check(pay(1500, 2500, currency="kes"), 1000, "KES")
    assert result["converted"] is False
    assert result["postingCurrency"] is None
    assert result["ratesAsOf"] is None


def test_convert_needs_both_currencies_in_the_table() -> None:
    assert fx.convert(100, "USD", "USD") == 100
    assert fx.convert(100, "usd", "kes") == round(100 * fx.UNITS_PER_USD["KES"])
    assert fx.convert(100, "NGN", "KES") is None
    assert fx.convert(100, "KES", "NGN") is None


def test_the_currency_is_compared_ignoring_case() -> None:
    assert salary_check(pay(1500, 2500, currency="usd"), 1000, "USD")["status"] == (
        "meets"
    )


def test_the_work_mode_check() -> None:
    assert work_mode_check("t", "Remote", "d", ["remote"]) == {
        "status": "matches",
        "posting": "remote",
    }
    assert work_mode_check("t", "Remote", "d", ["onsite"])["status"] == "differs"
    assert work_mode_check("t", None, "A calm job.", ["onsite"]) == {
        "status": "unclear",
        "posting": None,
    }
    assert work_mode_check("t", "Remote", "d", [])["status"] == "unclear"
    assert work_mode_check("t", "Nairobi or Remote", "d", ["onsite"])["status"] == (
        "unclear"
    )


def test_the_region_check() -> None:
    args = ("t", None, "US only.")
    assert region_check(*args, "Kenya", []) == {
        "status": "mismatch",
        "region": "the United States",
    }
    assert region_check(*args, "Can work in the US", [])["status"] == "compatible"
    assert region_check(*args, None, [])["status"] == "unclear"
    assert region_check("t", None, "We hire worldwide.", "Kenya", []) == {
        "status": "none_found",
        "region": None,
    }


def test_the_region_check_reads_any_country_a_pasted_posting_names() -> None:
    mine = ["Nairobi, Kenya"]
    serbia = (
        "Requirements:\n- Based in Serbia with practical experience managing "
        "accounting for a Serbian legal entity.\n- Fluent English"
    )
    assert region_check("Accountant", None, serbia, None, mine) == {
        "status": "mismatch",
        "region": "Serbia",
    }
    assert region_check("t", None, "You must be based in Serbia.", None, [])[
        "status"
    ] == ("unclear")
    assert region_check("t", None, "Candidates must be located in Kenya.", None, mine)[
        "status"
    ] == ("compatible")
    for words in [
        "German residents only.",
        "Must have the right to work in New Zealand.",
        "Only open to candidates based in Poland.",
    ]:
        assert region_check("t", None, words, None, mine)["status"] == "mismatch"


def test_the_region_check_ignores_where_the_company_is() -> None:
    mine = ["Nairobi, Kenya"]
    for words in [
        "Our office is based in Berlin. We hire worldwide.",
        "Based in Berlin, we build tools for doctors.",
        "You do not need to be based in Germany.",
        "Applicants based in Africa only.",
    ]:
        assert region_check("t", None, words, None, mine)["status"] != "mismatch"


def test_the_region_check_reads_the_location_of_a_pasted_job() -> None:
    mine = ["Nairobi, Kenya"]
    assert region_check("t", "Belgrade, Serbia", "Great job.", None, mine) == {
        "status": "mismatch",
        "region": "Belgrade, Serbia",
    }
    for place in ["Remote", "Worldwide", "Nairobi", "Africa", None]:
        assert region_check("t", place, "Great job.", None, mine)["status"] == (
            "none_found"
        )


def test_coverage_counts_met_and_partial_and_flags_below_three_quarters() -> None:
    from engine.jobs.eval_band import coverage

    four = coverage(musts("met", "met", "met", "gap"))
    assert (four["matched"], four["total"], four["percent"]) == (3, 4, 75)
    assert four["low"] is False  # exactly 75% is enough
    low = coverage(musts("met", "partial", "gap", "unknown"))
    assert (low["percent"], low["low"], low["floor"]) == (50, True, 75)


def test_coverage_ignores_what_does_not_decide_and_survives_no_requirements() -> None:
    from engine.jobs.eval_band import coverage

    only_nice = coverage([j("nice", "gap", "a")])
    assert only_nice["total"] == 1 and only_nice["low"] is True
    assert coverage([]) == {
        "matched": 0,
        "total": 0,
        "percent": 0,
        "floor": 75,
        "low": False,
    }
