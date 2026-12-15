"""Where a posting is, in plain terms, so nearby jobs can be put first.

A small, fixed table: the countries Jobmigo's first people live in or look at, and their
main cities. A location that names none of them is simply "somewhere else"; it is never
removed here (that is the job of the region gates), only not boosted.
"""

import re
from collections.abc import Sequence

COUNTRIES: dict[str, tuple[str, ...]] = {
    "Kenya": (
        "kenya",
        "nairobi",
        "mombasa",
        "kisumu",
        "nakuru",
        "eldoret",
        "thika",
        "nyeri",
        "kiambu",
        "naivasha",
        "malindi",
        "machakos",
        "meru",
        "kikuyu",
        "kitale",
        "garissa",
    ),
    "Uganda": ("uganda", "kampala", "entebbe", "jinja"),
    "Tanzania": ("tanzania", "dodoma", "arusha", "zanzibar", "mwanza"),
    "Rwanda": ("rwanda", "kigali"),
    "Ethiopia": ("ethiopia",),
    "Nigeria": ("nigeria", "lagos", "abuja"),
    "Ghana": ("ghana", "accra"),
    "South Africa": ("johannesburg", "pretoria", "durban"),
    "Egypt": ("egypt", "cairo"),
}
# Phrases of more than one word, checked before single words.
_PHRASES = {
    "dar es salaam": "Tanzania",
    "addis ababa": "Ethiopia",
    "cape town": "South Africa",
    "south africa": "South Africa",
}
EAST_AFRICA = frozenset({"Kenya", "Uganda", "Tanzania", "Rwanda", "Ethiopia"})
_WORD = re.compile(r"[^\W\d_]{2,}", re.UNICODE)
_INDEX = {w: country for country, words in COUNTRIES.items() for w in words}


def _folded(text: str) -> str:
    return " ".join(_WORD.findall(text.casefold()))


def countries_in(text: str | None) -> set[str]:
    """The countries a place text names, directly or by a main city."""
    folded = _folded(text or "")
    found = {country for phrase, country in _PHRASES.items() if phrase in folded}
    found.update(c for w in folded.split() if (c := _INDEX.get(w)))
    return found


def places_in(text: str | None) -> set[str]:
    """The known place words in a text (cities and country names), folded."""
    folded = _folded(text or "")
    return {w for w in folded.split() if w in _INDEX} | {
        p for p in _PHRASES if p in folded
    }


def nearness(location: str | None, mine: Sequence[str]) -> tuple[int, str] | None:
    """(points, reason) when the posting is where the person is, else None.

    The same city or town is nearest, then the same country, then the same part of
    Africa. A person who gave no place, or a posting that names none, gets no opinion.
    """
    if not location or not mine:
        return None
    mine_text = ", ".join(mine)
    their_cities = places_in(mine_text) - {c.casefold() for c in COUNTRIES}
    theirs = places_in(location) - {c.casefold() for c in COUNTRIES}
    shared = their_cities & theirs
    if shared:
        town = sorted(shared)[0].title()
        return 15, f"In {town}, where you are"
    mine_countries = countries_in(mine_text)
    here = countries_in(location)
    common = mine_countries & here
    if common:
        return 12, f"In {sorted(common)[0]}, where you are"
    if mine_countries & EAST_AFRICA and here & EAST_AFRICA:
        return 6, f"In East Africa ({sorted(here)[0]})"
    return None


# A location that says anyone can apply, or that includes Africa where Kenya is.
OPEN_PLACES = re.compile(
    r"\b(?:worldwide|anywhere|global|globally|international|africa|african|emea|"
    r"east africa|sub-saharan|any location|all countries|remote)\b",
    re.I,
)
# Wording that says a remote job is open well beyond one country.
_WIDE = re.compile(
    r"\b(?:worldwide|anywhere|global|globally|international|africa|african|emea|"
    r"east africa|sub-saharan|any location|all countries)\b",
    re.I,
)
_PLACE_WORDS = re.compile(r"[^\W\d_]{2,}", re.UNICODE)
# Words that are not places: a posting location of only these names no place at all.
_NOT_PLACES = {
    "remote",
    "hybrid",
    "onsite",
    "site",
    "office",
    "only",
    "work",
    "from",
    "home",
    "on",
    "in",
    "or",
    "of",
    "and",
    "the",
    "to",
    "at",
    "for",
    "wfh",
    "flexible",
}


def outside_reach(location: str | None, mine: Sequence[str]) -> str | None:
    """A sentence when the posting's own location leaves the person out.

    The location a feed gives is a statement of who may apply. If it lists places and
    none is where the person is (or Africa, or "anywhere"), the person cannot take the
    job, so it is set aside with the reason, not shown as a match. No location, an open
    one, or no place of the person's own gives no opinion. "Remote" alone is open, but
    "Remote, USA" or "Remote - Europe" still names who may apply.
    """
    where = (location or "").strip()
    if not where or _WIDE.search(where):
        return None
    wanted = {
        w.casefold()
        for place in mine
        for w in _PLACE_WORDS.findall(place)
        if w.casefold() not in _NOT_PLACES
    }
    if not wanted:
        return None
    named = {w.casefold() for w in _PLACE_WORDS.findall(where)} - _NOT_PLACES
    if not named or named & wanted:
        return None
    if countries_in(where) & countries_in(", ".join(mine)):
        return None  # another town in the person's own country is not a barrier
    short = where if len(where) <= 60 else where[:57].rstrip(", ") + "…"
    return f"Only open to people in {short}"


# Reach ranks, nearest first. 4 is set by the caller when the posting leaves the
# person out.
REACH_HERE, REACH_OPEN, REACH_AFRICA, REACH_UNCLEAR, REACH_OUT = 0, 1, 2, 3, 4


# Places a posting's own text can tie a remote job to, outside Africa. "US", "UK" and
# "EU" are matched in capitals only, so "join us" is not read as a place.
_ABROAD = (
    r"(?:united states(?: of america)?|(?-i:US|U\.S\.A?\.?)|usa|canada|united kingdom"
    r"|(?-i:UK)|europe|european union|(?-i:EU)|india|australia|brazil|mexico|latam"
    r"|latin america|apac|north america)"
)
_TIED_ABROAD = re.compile(
    rf"\bremote\s*[-\u2013\u2014(:,]\s*{_ABROAD}(?![a-z])"
    rf"|\b(?:based|located|living|residing) in (?:the )?{_ABROAD}(?![a-z])"
    rf"|\b{_ABROAD}[\s-]based\b"
    rf"|\bwithin (?:the )?{_ABROAD}(?![a-z])",
    re.I,
)


def tied_abroad(location: str | None, text: str, mine: Sequence[str]) -> bool:
    """True when a country-only location is likely the searcher's place, not the job's.

    Google Jobs labels many remote jobs with the place that was searched for, so a job
    "in Kenya" can say "Remote - United States" in its own words. When the location
    names no town and the text ties the job to a country outside Africa without also
    naming the person's own country, the location says nothing reliable.
    """
    where = (location or "").strip()
    if not where or not mine:
        return False
    towns = places_in(where) - {c.casefold() for c in COUNTRIES}
    if towns or not countries_in(where):
        return False
    if not _TIED_ABROAD.search(text):
        return False
    return not (countries_in(text) & countries_in(", ".join(mine)))


def default_locations(locations: Sequence[str], zone: str) -> list[str]:
    """The track's own places, or Kenya for an account on Nairobi time."""
    if locations:
        return list(locations)
    return ["Kenya"] if zone == "Africa/Nairobi" else []


def reach(location: str | None, mine: Sequence[str]) -> int:
    """How close a posting is to the person.

    0 their own country or town, 1 remote and open to them, 2 elsewhere in Africa,
    3 unclear. A person who gave no place, or a posting that names none, is "unclear".
    """
    where = (location or "").strip()
    if not where or not mine:
        return REACH_UNCLEAR
    here = countries_in(where)
    if here & countries_in(", ".join(mine)) or (
        places_in(where) & places_in(", ".join(mine))
    ):
        return REACH_HERE
    # "South Africa" says nothing of the whole continent.
    if _WIDE.search(re.sub(r"south africa", " ", where, flags=re.I)):
        return REACH_OPEN
    if here:
        return REACH_AFRICA
    return REACH_UNCLEAR
