"""Where a posting is and who may apply, for a person in any country.

One rule is used everywhere: a remote job must accept people in the person's country,
and any other job must be in it. The countries, regions and cities are a fixed table
(`world.py`). A job whose place says nothing gets no opinion; it is never guessed.
"""

import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from functools import lru_cache

from engine.discovery.world import (
    AFRICA,
    AREAS,
    CITIES,
    CODES,
    EAST_AFRICA,
    NAMES,
    PROVINCES,
    US_STATES,
)

_WORD = re.compile(r"[^\W\d_]{2,}", re.UNICODE)
_LONGEST = 5  # words in the longest name of the table
# Short codes count only in capitals, so "join us" is not a place.
_CAPITALS = re.compile(r"(?<![\w.])(?:U\.S\.A?\.?|US|U\.K\.|UK|EU|USA|UAE)(?![\w])")
_CAPITAL_NAMES = {
    "US": "united states",
    "USA": "united states",
    "UK": "united kingdom",
    "EU": "european union",
    "UAE": "united arab emirates",
}
# "Austin, TX", "Berlin, DE": a two-letter code after a comma or in brackets.
_CODE = re.compile(r"(?P<before>[^,;|/()]*)(?:,\s*|\()(?P<code>[A-Z]{2})(?![\w])")
_BY_CODE = {code: name for name, code in CODES.items()}


def _plain(text: str) -> str:
    """Accents off, short codes written out, so one table serves every spelling."""
    text = _CAPITALS.sub(
        lambda m: f" {_CAPITAL_NAMES[m.group(0).replace('.', '')]} ", text
    )
    flat = unicodedata.normalize("NFKD", text)
    return "".join(c for c in flat if not unicodedata.combining(c))


def _folded(text: str) -> str:
    return " ".join(_WORD.findall(_plain(text).casefold()))


@dataclass(frozen=True)
class Named:
    """What a place text names, read once."""

    countries: frozenset[str]  # named directly or by a city or state
    areas: frozenset[str]  # every country of the regions named
    towns: frozenset[str]  # the city words themselves
    left: frozenset[str]  # words the table does not know


@lru_cache(maxsize=4096)
def named(text: str) -> Named:
    countries: set[str] = set()
    areas: set[str] = set()
    towns: dict[str, str] = {}
    left: set[str] = set()
    codes: list[tuple[str, str]] = []

    def coded(found: re.Match[str]) -> str:
        code, before = found.group("code"), found.group("before")
        if code in ("US", "UK", "EU"):
            return found.group(0)
        city = _folded(before)
        home = CITIES.get(city) or NAMES.get(city)
        if home and CODES[home] == code:
            country = home
        elif code in US_STATES:
            country = "United States"
        elif code in PROVINCES:
            country = "Canada"
        elif code in _BY_CODE:
            country = _BY_CODE[code]
        else:
            return found.group(0)
        codes.append((city, country))
        return before + " ; "

    words = _folded(_CODE.sub(coded, text)).split()
    at = 0
    while at < len(words):
        for size in range(min(_LONGEST, len(words) - at), 0, -1):
            name = " ".join(words[at : at + size])
            if name in NAMES:
                countries.add(NAMES[name])
            elif name in AREAS:
                areas |= AREAS[name]
            elif name in CITIES:
                towns[name] = CITIES[name]
            else:
                continue
            at += size
            break
        else:
            left.add(words[at])
            at += 1
    for city, country in codes:
        # "Birmingham, AL" is the one in Alabama, whatever the city is best known for.
        if city in towns:
            towns[city] = country
        else:
            left -= set(city.split())
        countries.add(country)
    return Named(
        frozenset(countries | set(towns.values())),
        frozenset(areas),
        frozenset(towns),
        frozenset(left),
    )


def countries_in(text: str | None) -> set[str]:
    """The countries a place text names, directly or by a main city."""
    return set(named(text or "").countries)


def places_in(text: str | None) -> set[str]:
    """The known towns in a text, folded."""
    return set(named(text or "").towns)


def _the(country: str) -> str:
    return (
        f"the {country}"
        if country.startswith("United ") or country in ("Netherlands", "Philippines")
        else country
    )


def nearness(location: str | None, mine: Sequence[str]) -> tuple[int, str] | None:
    """(points, reason) when the posting is where the person is, else None.

    The same city or town is nearest, then the same country, then the same part of
    Africa. A person who gave no place, or a posting that names none, gets no opinion.
    """
    if not location or not mine:
        return None
    mine_text = ", ".join(mine)
    shared = places_in(mine_text) & places_in(location)
    if shared:
        town = sorted(shared)[0].title()
        return 15, f"In {town}, where you are"
    mine_countries = countries_in(mine_text)
    here = countries_in(location)
    common = mine_countries & here
    if common:
        home = _the(sorted(common)[0])
        if _several(location):
            return 12, f"Remote, open to people in {home}"
        return 12, f"In {home}, where you are"
    if mine_countries & EAST_AFRICA and here & EAST_AFRICA:
        return 6, f"In East Africa ({sorted(here)[0]})"
    return None


# A location that says anyone can apply, or that includes Africa where Kenya is.
OPEN_PLACES = re.compile(
    r"\b(?:worldwide|anywhere|global|globally|international|africa|african|emea|"
    r"east africa|sub-saharan|any location|all countries|remote)\b",
    re.I,
)
# Wording that says a job is open to the whole world.
_WIDE = re.compile(
    r"\b(?:worldwide|anywhere|global|globally|international|any location"
    r"|all countries)\b",
    re.I,
)
# "Anywhere" beside a country is only as wide as that country ("Anywhere in the US").
_WORLD = re.compile(
    r"\b(?:worldwide|global|globally|international|all countries)\b"
    r"|\banywhere (?:in|on|around) (?:the )?(?:world|globe|earth|planet)\b",
    re.I,
)
# "Global (excluding the US)": what follows is who may not apply.
_EXCEPT = re.compile(
    r"\b(?:excluding|excludes?|except(?: for)?|outside(?: of)?|other than"
    r"|not (?:available |open )?(?:in|to))\b(?P<places>.*)",
    re.I,
)
# "US hours", "European time zones": when the work is done, not where from.
_HOURS = re.compile(
    r"(?:\b[\w.]+\s+){1,2}(?:time\s?zones?|(?:business |working )?hours|overlap)\b",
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


def _several(location: str) -> bool:
    """Whether the location says remote and lists more than one country."""
    what = named(location)
    return bool(re.search(r"\bremote\b", location, re.I)) and bool(
        len(what.countries) > 1 or re.search(r"\bother countries\b", location, re.I)
    )


def outside_reach(location: str | None, mine: Sequence[str]) -> str | None:
    """A sentence when the posting's own location leaves the person out.

    The location a feed gives is a statement of who may apply. If it names places and
    none is the person's country, or a region it is in, the person cannot take the job,
    so it is set aside with the reason. No location, an open one, or no place of the
    person's own gives no opinion. "Remote" alone is open, but "Remote, USA" or
    "Anywhere in Europe" still names who may apply.
    """
    where = (location or "").strip()
    home = named(", ".join(mine))
    own = {w for w in home.left if w not in _NOT_PLACES}
    if not where or not (home.countries or home.areas or own):
        return None
    short = where if len(where) <= 60 else where[:57].rstrip(", ") + "…"
    out = f"Only open to people in {short}"
    said = _HOURS.sub(" ", where)
    apart = _EXCEPT.search(said)
    if apart:
        barred = named(apart.group("places"))
        if home.countries and home.countries <= barred.countries | barred.areas:
            return f"Not open to people in {_the(sorted(home.countries)[0])}"
        said = said[: apart.start()]
    if _WORLD.search(said):
        return None
    there = named(said)
    if there.countries or there.areas:
        # A region of the person's own ("Africa") meets any country inside it.
        if (there.countries | there.areas) & (home.countries | home.areas):
            return None
        return None if there.left & own else out
    unknown = there.left - _NOT_PLACES
    if not unknown or _WIDE.search(said) or unknown & own:
        return None
    return out


# Reach ranks, nearest first. 4 is set by the caller when the posting leaves the
# person out.
REACH_HERE, REACH_OPEN, REACH_AFRICA, REACH_UNCLEAR, REACH_OUT = 0, 1, 2, 3, 4


# --- who may apply, in the posting's own sentences ---------------------------------

_STATES = "|".join(sorted(US_STATES.values(), key=len, reverse=True))
_NAME = (
    r"(?:(?-i:US|U\.S\.A?\.?|USA|UK|U\.K\.|EU|UAE|EMEA|APAC|LATAM|EEA|DACH|MENA|GCC)"
    r"(?![A-Za-z])|(?:"
    + "|".join(
        re.escape(n).replace(r"\ ", r"[\s-]")
        for n in sorted({*NAMES, *AREAS} - {"eu", "uk", "uae"}, key=len, reverse=True)
    )
    + rf"|{_STATES})\b)"
)
_AND = r"\s*(?:,\s*(?:and\s+|or\s+)?|/|&|\band\b|\bor\b)\s*"
_THE = r"(?:the\s+)?(?:continental\s+|contiguous\s+)?"
_LIST = rf"(?P<places>{_THE}{_NAME}(?:{_AND}{_THE}{_NAME})*)"
_MUST = r"(?:must|need(?:s)? to|required to|have to|has to|should)"
_LIVE = (
    r"(?:reside|live|be\s+(?:physically\s+)?(?:located|based|living|residing|resident))"
)
_WHO = r"(?:candidates|applicants|people|residents|those|individuals|engineers|talent)"
_AT = (
    r"(?:who\s+(?:are|live)\s+)?(?:(?:located|based|residing|living)\s+)?"
    r"(?:in|within|from)"
)
_LIMITS = [
    re.compile(
        rf"\b{_MUST}\s+(?:currently\s+)?{_LIVE}\s+(?:in|within)\s+{_LIST}", re.I
    ),
    re.compile(
        rf"\b(?:only|open to|limited to|restricted to)\s+(?:\w+\s+){{0,3}}?{_WHO}"
        rf"\s+{_AT}\s+{_LIST}",
        re.I,
    ),
    re.compile(
        r"\b(?:only\s+(?:able\s+to\s+)?(?:hire|hiring|employ|accept(?:ing)?|recruit(?:ing)?)"
        r"|(?:can|able\s+to|are)\s+only\s+(?:hire|hiring|employ|accept(?:ing)?))"
        rf"\b(?:\s+\w+){{0,4}}?\s+(?:in|within|from)\s+{_LIST}",
        re.I,
    ),
    re.compile(
        r"\b(?:authori[sz]ed|authori[sz]ation|eligible|eligibility|permitted|right"
        rf"|permit)\s+to\s+(?:legally\s+)?work\s+(?:in|within)\s+{_LIST}",
        re.I,
    ),
    re.compile(
        rf"\bwork\s+(?:authori[sz]ation|permit|visa)\s+(?:in|for)\s+{_LIST}", re.I
    ),
    re.compile(
        r"\bmust\s+(?:reside|live|be\s+(?:located|based))\s+in\s+(?:one\s+of\s+)?"
        r"(?:the\s+)?following\s+(?:U\.?S\.?\s+)?(?P<states>states)\b",
        re.I,
    ),
    # A tag such as "(US-Remote)" or "(Remote, UK)", as titles write it.
    re.compile(
        r"\(\s*(?P<places>(?-i:US|USA|UK|EU))[\s-]+(?:remote|only|based)\b", re.I
    ),
    re.compile(r"\(\s*remote\s*[-,:]?\s*(?P<places>(?-i:US|USA|UK|EU))\s*\)", re.I),
]
# Phrases that come after the place: "US residents only", "US citizenship is required".
_AFTER = re.compile(
    r"\b(?:(?:based\s+)?(?:residents|citizens|nationals|candidates|applicants)\s+only"
    r"|only\b(?=\s*(?:$|[.,;:!)\n]))"
    r"|citizenship\s+(?:is\s+)?(?:required|needed)"
    r"|(?:work|employment)\s+(?:authori[sz]ation|permit)(?:\s+(?:is\s+)?required)?"
    r"|citizens?\s+(?:is|are)\s+required)",
    re.I,
)
_ENDS = re.compile(rf"(?<![\w-]){_LIST}[\s-]*$", re.I)
_TURNED = re.compile(
    r"(?:\bnot|\bno|\bnon|n['\u2019]t|\bnever|\bwithout|\boutside|\bexcept|\bexcluding"
    r"|\bif you)\W+(?:\w+\W+){0,3}$",
    re.I,
)
# "... in the US or anywhere else", "in Europe is a plus": not a limit after all.
_SOFTENED = re.compile(
    r"\s*(?:,\s*)?(?:(?:or|and)\s+(?:anywhere|remote|worldwide|elsewhere|beyond"
    r"|other|overseas)|(?:is|would be)\s+(?:a\s+)?(?:plus|preferred|ideal|bonus|nice"
    r"|not)|preferred|ideally|(?:time|business|working)\s?(?:zones?|hours))\b",
    re.I,
)


# Short codes, written out for the sentence a person reads.
_SPELLED = {
    code: f"the {name}"
    for name, codes in (
        ("United States", ("US", "U.S", "U.S.", "USA", "U.S.A", "U.S.A.")),
        ("United Kingdom", ("UK", "U.K", "U.K.")),
        ("European Union", ("EU",)),
    )
    for code in codes
}


@dataclass(frozen=True)
class Limit:
    words: str  # the place as the posting writes it
    countries: frozenset[str]


@lru_cache(maxsize=512)
def limits(text: str) -> tuple[Limit, ...]:
    """The places a posting's own sentences limit applicants to.

    Only wording about the applicant counts ("must live in", "authorized to work in",
    "US residents only"). A wish, a time zone or "our office is in Berlin" does not.
    """
    found: list[Limit] = []

    def keep(match: re.Match[str], start: int, end: int, words: str) -> None:
        if _TURNED.search(text[max(0, start - 40) : start]) or _SOFTENED.match(
            text, end
        ):
            return
        what = named(words)
        if what.countries or what.areas:
            said = " ".join(words.split())
            limit = Limit(_SPELLED.get(said, said), what.countries | what.areas)
            if limit not in found:
                found.append(limit)

    for pattern in _LIMITS:
        for m in pattern.finditer(text):
            words = "the United States" if "states" in m.groupdict() else m["places"]
            keep(m, m.start(), m.end(), words)
    for m in _AFTER.finditer(text):
        from_ = max(0, m.start() - 80)
        before = _ENDS.search(text[from_ : m.start()])
        if before:
            keep(m, from_ + before.start(), m.end(), before["places"])
    return tuple(found)


def text_limit(text: str, mine: Sequence[str]) -> tuple[str, bool] | None:
    """(place, whether the person is inside it) when the text limits who may apply."""
    home = named(", ".join(mine)).countries
    said = limits(text)
    if not said:
        return None
    for limit in said:
        if home & limit.countries:
            return limit.words, True
    return said[0].words, False


# --- a remote job tied elsewhere by its own words -----------------------------------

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
    if places_in(where) or not countries_in(where):
        return False
    if not _TIED_ABROAD.search(text):
        return False
    return not (countries_in(text) & countries_in(", ".join(mine)))


def default_locations(locations: Sequence[str], zone: str) -> list[str]:
    """The track's own places, or the country its time zone's city is in."""
    if locations:
        return list(locations)
    return sorted(countries_in(zone.rpartition("/")[2].replace("_", " ")))


def reach(location: str | None, mine: Sequence[str]) -> int:
    """How close a posting is to the person.

    0 their own country or town, 1 remote and open to them, 2 elsewhere in Africa,
    3 unclear, 4 not open to them. A person who gave no place, or a posting that
    names none, is "unclear".
    """
    where = (location or "").strip()
    if not where or not mine:
        return REACH_UNCLEAR
    there, home = named(where), named(", ".join(mine))
    if outside_reach(where, mine):
        both = there.countries & AFRICA and home.countries & AFRICA
        return REACH_AFRICA if both else REACH_OUT
    if there.countries & home.countries:
        # A list of countries a remote job accepts is not a job in the person's town.
        shared = there.towns & home.towns
        return REACH_OPEN if _several(where) and not shared else REACH_HERE
    if there.areas & home.countries or _WIDE.search(where):
        return REACH_OPEN
    return REACH_UNCLEAR
