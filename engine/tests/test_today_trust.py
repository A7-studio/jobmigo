"""Today's trust rules: a place Google filled in, entry-level jobs, one company's flood.

Offline: the postings are made up, shaped like the ones seen on the live page.
"""

from types import SimpleNamespace
from typing import Any, cast

from engine.discovery import facts, places
from engine.discovery.matching import ENTRY_CAP, score_for
from engine.discovery.service import spread_companies
from engine.models import DiscoveryMatch
from tests.test_discovery import posting, query

KENYA = ["Kenya"]
WEB = {
    "roles": ["Senior Frontend Engineer", "Full-stack Software Engineer"],
    "skills": ["React", "TypeScript", "PostgreSQL"],
    "locations": KENYA,
}
ABOUT = (
    "We build a React and TypeScript product on PostgreSQL for millions of people. " * 3
)


# --- a place Google filled in from the search ----------------------------------------


def test_a_country_only_place_with_a_us_remote_text_is_not_in_kenya() -> None:
    text = "Headquarters: Remote - United States. " + ABOUT
    v = score_for(
        posting("Senior Frontend Engineer", location="Kenya"), text, query(**WEB), []
    )
    assert v is not None
    assert v.reach == places.REACH_UNCLEAR
    assert not any("where you are" in r for r in v.reasons)


def test_us_based_and_capital_us_are_read_but_join_us_is_not() -> None:
    assert places.tied_abroad("Kenya", "This is a US-based role.", KENYA)
    assert places.tied_abroad("Kenya", "Remote (US) only.", KENYA)
    assert places.tied_abroad("Kenya", "You must be located in Canada.", KENYA)
    assert not places.tied_abroad("Kenya", "Come and join us in building it.", KENYA)


def test_a_town_or_the_persons_country_in_the_text_keeps_the_place() -> None:
    us_text = "Remote - United States. " + ABOUT
    town = score_for(
        posting("Senior Frontend Engineer", location="Nairobi, Kenya"),
        us_text,
        query(**WEB),
        [],
    )
    both = score_for(
        posting("Senior Frontend Engineer", location="Kenya"),
        "Remote - United States or Kenya. " + ABOUT,
        query(**WEB),
        [],
    )
    assert town is not None and town.reach == places.REACH_HERE
    assert both is not None and both.reach == places.REACH_HERE


def test_a_plain_kenya_job_is_still_in_kenya() -> None:
    v = score_for(
        posting("Senior Frontend Engineer", location="Kenya"), ABOUT, query(**WEB), []
    )
    assert v is not None and v.reach == places.REACH_HERE
    assert v.reasons[0] == "In Kenya, where you are"


# --- entry-level jobs -----------------------------------------------------------------


def test_new_grad_and_entry_level_titles_are_never_more_than_possible() -> None:
    for title in (
        "Full-Stack Software Engineer (New Grad) - Remote",
        "Remote Entry-Level Full-Stack Engineer",
        "Early Career Frontend Engineer",
        "Recent Graduate Full Stack Engineer",
    ):
        v = score_for(posting(title, location="Kenya"), ABOUT, query(**WEB), [])
        assert v is not None, title
        assert v.score <= ENTRY_CAP, title
        assert "Entry-level role" in v.reasons, title


def test_a_track_looking_for_junior_roles_is_not_capped() -> None:
    junior = {**WEB, "roles": ["Junior Frontend Engineer"]}
    v = score_for(
        posting("Junior Frontend Engineer", location="Nairobi"),
        ABOUT,
        query(**junior),
        [],
    )
    assert v is not None and v.score > ENTRY_CAP


def test_the_level_filter_and_the_score_agree_on_new_grad() -> None:
    assert facts.level("Software Engineer (New Grad)") == "entry"
    assert facts.level("Early Career Engineer") == "entry"


# --- one company's flood --------------------------------------------------------------


def _row(company: str, title: str) -> DiscoveryMatch:
    return cast(
        DiscoveryMatch,
        SimpleNamespace(company=company, title=title, url=f"https://x.test/{title}"),
    )


def test_at_most_two_jobs_from_one_company_best_first() -> None:
    rows = [
        _row("HireLane", "Full-Stack Engineer"),
        _row("Acme", "Frontend Engineer"),
        _row("HireLane, Inc.", "Backend Engineer"),
        _row("hirelane", "Game Tools Engineer"),
    ]
    kept = spread_companies(rows)
    titles = [r.title for r in kept]
    assert titles == ["Full-Stack Engineer", "Frontend Engineer", "Backend Engineer"]


def test_the_same_job_found_twice_shows_once() -> None:
    rows: list[Any] = [
        _row("Acme Ltd", "Senior Frontend Engineer"),
        _row("Acme", "Senior Frontend Engineer"),
    ]
    assert len(spread_companies(rows)) == 1
