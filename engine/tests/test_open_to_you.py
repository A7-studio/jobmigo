"""Who a job is open to, for people in eight countries, and the titles asked for."""

from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest

from engine.discovery import places, sources, titles
from engine.discovery.matching import TrackQuery, score_for, search_terms
from engine.jobs.gates import region_status

HOME = {
    "Kenya": ["Nairobi, Kenya"],
    "Nigeria": ["Lagos"],
    "South Africa": ["Cape Town, South Africa"],
    "Germany": ["Berlin, Germany"],
    "United Kingdom": ["London, UK"],
    "India": ["Mumbai"],
    "Philippines": ["Manila, Philippines"],
    "Brazil": ["São Paulo"],
}
EVERYONE = set(HOME)
AFRICA = {"Kenya", "Nigeria", "South Africa"}

# A job's location, and the people above who may apply.
LOCATIONS: list[tuple[str, set[str]]] = [
    ("Remote", EVERYONE),
    ("Worldwide", EVERYONE),
    ("Remote - Anywhere in the world", EVERYONE),
    ("Global (US preferred)", EVERYONE),
    ("Remote - Anywhere in the US", set()),
    ("Remote (US)", set()),
    ("Austin, TX", set()),
    ("Birmingham, AL", set()),
    ("Toronto, ON", set()),
    ("New York or San Francisco", set()),
    ("United Arab Emirates", set()),
    ("New Zealand", set()),
    ("South Korea", set()),
    ("Remote, EMEA", AFRICA | {"Germany", "United Kingdom"}),
    ("Remote - EU", {"Germany"}),
    ("Remote - Europe", {"Germany", "United Kingdom"}),
    ("Europe, Israel", {"Germany", "United Kingdom"}),
    ("DACH", {"Germany"}),
    ("Berlin, DE", {"Germany"}),
    ("München", {"Germany"}),
    ("Remote, APAC", {"India", "Philippines"}),
    ("Southeast Asia", {"Philippines"}),
    ("Bengaluru, IN", {"India"}),
    ("Remote - LATAM", {"Brazil"}),
    ("Remote, Africa", AFRICA),
    ("Sub-Saharan Africa", AFRICA),
    ("East Africa", {"Kenya"}),
    ("Johannesburg", {"South Africa"}),
    ("Mombasa, Kenya", {"Kenya"}),
    ("Kenya, Nigeria or Ghana", {"Kenya", "Nigeria"}),
    ("Remote: Kenya and 54 other countries", {"Kenya"}),
    ("Worldwide (excluding Nigeria)", EVERYONE - {"Nigeria"}),
    ("Anywhere (European time zones)", EVERYONE),
    ("Edinburgh, Scotland", {"United Kingdom"}),
]


@pytest.mark.parametrize(("where", "may"), LOCATIONS)
def test_a_location_is_open_to_the_right_people(where: str, may: set[str]) -> None:
    got = {c for c, mine in HOME.items() if places.outside_reach(where, mine) is None}
    assert got == may


# What the posting itself says under a plain "Remote", and who may apply.
SENTENCES: list[tuple[str, set[str]]] = [
    ("Work from anywhere in the world.", EVERYONE),
    ("Our company is based in the US. We hire globally.", EVERYONE),
    ("You must overlap four hours with US Eastern time.", EVERYONE),
    ("You do not need to be based in Germany.", EVERYONE),
    ("Experience working in Europe is a plus.", EVERYONE),
    ("The pay range for candidates based in Austin is $150,000.", EVERYONE),
    ("Join us! We only hire kind people.", EVERYONE),
    ("If you are based in the UK we offer a pension.", EVERYONE),
    ("US residents only.", set()),
    ("Support Representative (US-REMOTE)", set()),
    ("Engineer (Remote, UK)", {"United Kingdom"}),
    ("Engineer (remote, join us)", EVERYONE),
    ("You must be authorized to work in the United States.", set()),
    ("Applicants must have US work authorization.", set()),
    ("We are only able to hire in the US at this time.", set()),
    ("This role is open to candidates in the US and Canada.", set()),
    ("Must reside in one of the following states: CA, NY, TX.", set()),
    ("US citizenship is required for this position.", set()),
    (
        "We can only consider applicants located in Europe.",
        {"Germany", "United Kingdom"},
    ),
    ("You must be based in the EU.", {"Germany"}),
    ("You need to have the right to work in the UK.", {"United Kingdom"}),
    ("Candidates must be based in India or the Philippines.", {"India", "Philippines"}),
    ("Open to people living in Kenya, Uganda or Tanzania.", {"Kenya"}),
    ("We only hire in Latin America.", {"Brazil"}),
]


@pytest.mark.parametrize(("says", "may"), SENTENCES)
def test_the_postings_own_words_decide(says: str, may: set[str]) -> None:
    got = {
        c
        for c, mine in HOME.items()
        if region_status("Engineer", "Remote", says, None, mine)[0] != "mismatch"
    }
    assert got == may


def test_notes_about_a_second_country_keep_the_job() -> None:
    says = "You must be authorized to work in the United States."
    notes = "Kenyan living in Nairobi, also a citizen of the United States."
    status, _ = region_status("Engineer", "Remote", says, notes, HOME["Kenya"])
    assert status == "compatible"


def test_a_two_word_country_is_not_matched_by_half_its_name() -> None:
    assert places.outside_reach("United States", ["United Kingdom"])
    assert places.outside_reach("South Korea", ["South Africa"])
    assert places.outside_reach("New York", ["New Zealand"])


def test_the_country_comes_from_the_time_zone_when_none_is_given() -> None:
    assert places.default_locations([], "Africa/Lagos") == ["Nigeria"]
    assert places.default_locations([], "America/Sao_Paulo") == ["Brazil"]
    assert places.default_locations([], "UTC") == []


# --- titles --------------------------------------------------------------------------


def query(roles: list[str], **more: Any) -> TrackQuery:
    base: dict[str, Any] = {
        "track_id": "00000000-0000-0000-0000-000000000001",
        "name": "Track",
        "kind": "job",
        "roles": roles,
        "skills": ["React", "Node.js"],
        "work_modes": [],
        "locations": ["Kenya"],
        "eligibility": None,
        "do_not_apply": [],
        "close": titles.close_titles(roles),
    }
    return TrackQuery(**{**base, **more})


def job(title: str, location: str | None = "Worldwide") -> sources.Posting:
    return sources.Posting("remotive", "Acme", title, location, "https://a.co/1", "")


ABOUT = "You will build our product with React and Node.js. " * 5


def test_whole_titles_are_asked_for() -> None:
    asked = search_terms([query(["Senior Full-Stack Developer"])], ["payments"])
    assert asked[:3] == ["payments", "full stack developer", "software engineer"]
    assert "full" not in asked and len(asked) <= 6
    assert "software engineer" in search_terms([query(["Software Engineer"])], [])
    assert search_terms([query(["Customer Support Specialist"])], [])[0] == (
        "customer support specialist"
    )


def test_every_role_gets_a_close_title_and_none_is_its_own() -> None:
    close = titles.close_titles(["Full Stack Developer", "Data Analyst"])
    assert {"Software Engineer", "Business Intelligence Analyst"} <= set(close)
    assert "Backend Engineer" not in titles.close_titles(
        ["Full Stack Developer", "Backend Developer"]
    )
    assert titles.close_titles(["Marine Biologist"]) == []
    assert "Backend Engineer" not in titles.kept(
        ["Full Stack Developer"], ["backend engineer"]
    )


def test_a_close_title_is_found_but_scores_below_their_own() -> None:
    mine = query(["Full Stack Developer"])
    own = score_for(job("Fullstack Engineer"), ABOUT, mine, [])
    near = score_for(job("Senior Backend Engineer"), ABOUT, mine, [])
    assert own is not None and near is not None and own.parts["role"] == 40
    assert near.parts["role"] < own.parts["role"]
    assert "Close to your work: “Backend Engineer”" in near.reasons
    # Without any of their skills, a close title alone is not enough.
    other = "Java and Spring on premises, for a bank. " * 5
    assert score_for(job("Backend Engineer"), other, mine, []) is None
    off = query(["Full Stack Developer"], skills=[], close=[])
    assert score_for(job("Backend Engineer"), ABOUT, off, []) is None


def test_a_job_closed_by_its_own_words_is_set_aside_with_the_reason() -> None:
    v = score_for(
        job("Full Stack Developer", "Remote"),
        ABOUT + "US residents only.",
        query(["Full Stack Developer"]),
        [],
    )
    said = "The posting is only open to people in the United States"
    assert v is not None and v.removed == said
    assert v.reach == places.REACH_OUT


# --- feeds ---------------------------------------------------------------------------


async def test_himalayas_is_asked_for_the_persons_country_page_by_page() -> None:
    asked: list[dict[str, list[str]]] = []
    many = [f"Country {n}" for n in range(60)] + ["Kenya"]

    async def get(url: str) -> Any:
        q = parse_qs(urlsplit(url).query)
        asked.append(q)
        page = int(q["page"][0])
        size = 20 if page == 1 else 3
        return {
            "jobs": [
                {
                    "title": "Engineer",
                    "companyName": "Acme",
                    "applicationLink": f"https://himalayas.app/{page}/{n}",
                    "description": "x",
                    "locationRestrictions": many if n else [],
                }
                for n in range(size)
            ]
        }

    found, problems = await sources.collect(
        ["himalayas"], [], ["software engineer"], get, ["Kenya"]
    )
    assert problems == [] and len(found) == 23
    assert [a["page"] for a in asked] == [["1"], ["2"]]
    assert all(a["country"] == ["KE"] for a in asked)
    assert found[0].location == "Worldwide"
    assert found[1].location == "Remote: Kenya and 60 other countries"
    assert places.reach(found[1].location, ["Kenya"]) == places.REACH_OPEN


async def test_himalayas_keeps_what_it_found_when_a_later_page_fails() -> None:
    async def get(url: str) -> Any:
        if "page=2" in url:
            raise sources.FeedError("answered with status 429", 429)
        return {"jobs": [{"title": "E", "applicationLink": f"u{n}"} for n in range(20)]}

    found, problems = await sources.collect(["himalayas"], [], ["x"], get)
    assert len(found) == 20 and problems == []


async def test_remotive_is_not_asked_again_when_it_repeats_itself() -> None:
    asked: list[str] = []

    async def get(url: str) -> Any:
        asked.append(url)
        return {"jobs": [{"title": "E", "company_name": "A", "url": "https://r/1"}]}

    found, _ = await sources.collect(["remotive"], [], ["a b", "c d", "e f"], get)
    assert len(found) == 1 and len(asked) == 2


async def test_jobgether_is_asked_near_the_person() -> None:
    asked: list[str] = []

    async def get(url: str) -> Any:
        asked.append(url)
        return {"jobs": []}

    for country in ("Germany", "Brazil", "Kenya"):
        await sources.collect(["jobgether"], [], ["x"], get, [country])
    assert "locations=germany,europe&" in asked[0]
    assert "locations=brazil,latin-america&" in asked[1]
    assert "locations=kenya,africa" in asked[2]
