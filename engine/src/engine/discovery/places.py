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
