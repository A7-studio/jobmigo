"""Code-only rules that remove a job from a track before any model is called.

A gate removes a job only on a clear match. Any doubt passes the job on, because a job
wrongly removed is worse than one extra look. A removal keeps a plain sentence saying
what was found; the job itself is never deleted.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from engine.discovery.places import (
    OPEN_PLACES,
    countries_in,
    named,
    outside_reach,
    text_limit,
)

_LEGAL_SUFFIXES = {
    "inc",
    "incorporated",
    "ltd",
    "limited",
    "llc",
    "plc",
    "corp",
    "corporation",
    "co",
    "gmbh",
    "ag",
    "sa",
    "bv",
    "srl",
}


@dataclass(frozen=True)
class Removal:
    code: str
    reason: str


def _company_key(name: str) -> str:
    words = re.sub(r"[^\w]+", " ", name.casefold()).split()
    while len(words) > 1 and words[-1] in _LEGAL_SUFFIXES:
        words.pop()
    return " ".join(words)


def _do_not_apply(company: str, entries: Sequence[str]) -> Removal | None:
    key = _company_key(company)
    if key and any(_company_key(entry) == key for entry in entries):
        return Removal(
            "do_not_apply", f'"{company}" is on your do-not-apply list for this track.'
        )
    return None


# Wording that turns a phrase around ("not fully remote", "no EU only restriction")
# or makes it one item of a list ("the US or Canada only"). Such a phrase proves
# nothing.
_NEGATION = re.compile(
    r"(?:\bnot|\bno|\bnon|n['\u2019]t|\bnever|\bwithout)\W+(?:\w+\W+){0,2}$", re.I
)
# A location that gives choices ("Nairobi or Remote", "Remote / Hybrid").
_OFFERS = re.compile(r"\bor\b|\band\b|[/&]", re.I)
# A denial anywhere in a location ("Nairobi (Remote work not allowed)").
_DENIAL = re.compile(r"\b(?:not|no|never|without|cannot)\b|n['\u2019]t\b", re.I)
_LISTED = re.compile(r"(?:,|/|&|\bor|\band)\s*$", re.I)
# A region phrase turned inside out ("candidates outside the US only").
_OUTSIDE = re.compile(
    r"(?:\boutside|\bexcluding|\bexcept|\bother than|\bnon)[\s-]*(?:of )?(?:the )?$",
    re.I,
)
# A phrase that is taken back or limited right after it ("is not an option", "only
# during onboarding").
_LIMITED = re.compile(
    r"\s*(?:(?:is|are|was|will be|would be)\s*)?(?:not|n['\u2019]t)\b"
    r"|\s*(?:during|until|while|initially|temporarily|at first|for the first)\b",
    re.I,
)


def _stated(pattern: re.Pattern[str], text: str, *, region: bool = False) -> bool:
    """Whether the pattern matches somewhere that clearly says it.

    A match does not count when it is negated before it, taken back or limited after it,
    or, for a region, one item of a list or turned inside out ("outside the US").
    """
    for found in pattern.finditer(text):
        before = text[max(0, found.start() - 24) : found.start()]
        if _NEGATION.search(before) or _LIMITED.match(text, found.end()):
            continue
        if region and (_LISTED.search(before[-8:]) or _OUTSIDE.search(before)):
            continue
        return True
    return False


# Each mode is found only by a phrase that says it about the role. Bare words such as
# "hybrid" or "on-site" are too common in everyday text ("hybrid apps", "on-site
# interviews"), so they count only in the location field or inside these phrases.
_MODE_PHRASES: dict[str, re.Pattern[str]] = {
    "remote": re.compile(
        r"\b(?:fully|100%|completely|entirely)[ -]remote\b"
        r"|\bremote[- ]only\b"
        r"|\bwork(?:ing)? from anywhere\b"
        r"|\bthis (?:is a |role is |position is )remote\b",
        re.I,
    ),
    "hybrid": re.compile(
        r"\bhybrid (?:work|working) (?:model|schedule|setup|arrangement|policy)\b"
        r"|\bhybrid (?:role|position)\b"
        r"|\b\d days? (?:a|per) week (?:in|at) the office\b",
        re.I,
    ),
    "onsite": re.compile(
        r"\b(?:fully |100% )?on[- ]?site (?:role|position|work|only)\b"
        r"|\bin[- ]office (?:role|position)\b"
        r"|\bmust (?:work|be) (?:on[- ]?site|in the office)\b",
        re.I,
    ),
}
_MODE_LOCATION: dict[str, re.Pattern[str]] = {
    "remote": re.compile(r"\bremote\b", re.I),
    "hybrid": re.compile(r"\bhybrid\b", re.I),
    "onsite": re.compile(r"\bon[- ]?site\b", re.I),
}
_MODE_NAME = {"remote": "remote", "hybrid": "hybrid", "onsite": "on-site"}


def _modes_stated(title: str, location: str | None, description: str) -> set[str]:
    found: set[str] = set()
    text = f"{title}\n{description}"
    for mode, pattern in _MODE_PHRASES.items():
        if _stated(pattern, text):
            found.add(mode)
    if location:
        in_location = {
            mode
            for mode, pattern in _MODE_LOCATION.items()
            if _stated(pattern, location)
        }
        found |= in_location
        # "Nairobi or Remote" offers remote as one of several, and "Nairobi (Remote work
        # not allowed)" denies it: neither states one mode, so the mark below makes the
        # whole posting unclear.
        if in_location and (_OFFERS.search(location) or _DENIAL.search(location)):
            found.add("unclear")
    return found


def _work_mode(
    title: str, location: str | None, description: str, wanted: Sequence[str]
) -> Removal | None:
    if not wanted:
        return None
    stated = _modes_stated(title, location, description)
    if len(stated) != 1:
        return None  # nothing clear, or mixed wording
    mode = next(iter(stated))
    if mode in wanted:
        return None
    chosen = ", ".join(_MODE_NAME[item] for item in wanted)
    return Removal(
        "work_mode",
        f"The posting says the role is {_MODE_NAME[mode]}; "
        f"you chose {chosen} for this track.",
    )


# Region names as a posting writes them. "US" must be capitalised: lowercase "us" is a
# pronoun and appears in sentences such as "contact us only by email".
_REGIONS: dict[str, tuple[str, str]] = {
    "the United States": (
        r"(?:(?-i:US|U\.S\.|USA)|united states)",
        r"(?:(?-i:US|U\.S\.|USA)|united states|america)",
    ),
    "the European Union": (
        r"(?:(?-i:EU)|european union|europe)",
        r"(?:(?-i:EU)|european union|europe)",
    ),
    "the United Kingdom": (
        r"(?:(?-i:UK|U\.K\.)|united kingdom|britain)",
        r"(?:(?-i:UK|U\.K\.)|united kingdom|britain|england)",
    ),
    "Canada": (r"canada", r"(?:canada|canadian)"),
    "Latin America": (
        r"(?:latin america|latam|(?-i:LATAM))",
        r"(?:latin america|latam|mexico|brazil|argentina|colombia|chile|peru)",
    ),
}
_REGION_SAYS = [
    (
        name,
        re.compile(
            rf"\b{says}\s+(?:only|residents only|citizens only|candidates only"
            rf"|applicants only)\b"
            rf"|\bmust (?:currently )?(?:reside|live|be (?:located|based|living"
            rf"|residing)) in (?:the )?{says}\b(?!\s*(?:,|/|&|or\b|and\b))",
            re.I,
        ),
        re.compile(rf"\b{excuse}\b", re.I),
    )
    for name, (says, excuse) in _REGIONS.items()
]


def _region_only(
    title: str,
    location: str | None,
    description: str,
    eligibility: str | None,
    locations: Sequence[str],
) -> Removal | None:
    # Without eligibility notes there is nothing to compare with: a place name such as
    # "New York" does not say which country it is in, so the job passes.
    if not (eligibility or "").strip():
        return None
    text = f"{title}\n{location or ''}\n{description}"
    mine = "\n".join([eligibility or "", *locations])
    for name, says, excuse in _REGION_SAYS:
        if _stated(says, text, region=True) and not excuse.search(mine):
            return Removal(
                "region_only",
                f"The posting limits applicants to {name}, and neither your "
                "eligibility notes nor your locations for this track mention it.",
            )
    return None


def run_gates(
    *,
    company: str,
    title: str,
    location: str | None,
    description: str,
    do_not_apply: Sequence[str],
    work_modes: Sequence[str],
    eligibility: str | None,
    locations: Sequence[str],
) -> Removal | None:
    """The first rule that clearly removes the job for this track, or None."""
    return (
        _do_not_apply(company, do_not_apply)
        or _work_mode(title, location, description, work_modes)
        or _region_only(title, location, description, eligibility, locations)
    )


def stated_work_mode(title: str, location: str | None, description: str) -> str | None:
    """The one work mode the posting clearly states, or None when unclear or mixed."""
    stated = _modes_stated(title, location, description)
    if len(stated) != 1:
        return None
    mode = next(iter(stated))
    return mode if mode in _MODE_NAME else None


# A place name as a posting writes it: one to three capitalised words ("Serbia", "New
# Zealand", "Bosnia and Herzegovina" is cut at "Bosnia", which still names it).
_PLACE = r"(?P<place>[A-Z][\w'\u2019-]+(?:[ ][A-Z][\w'\u2019-]+){0,2})"
# Residency wording for any country, beyond the named regions above. Each needs a word
# that makes it about the applicant, so "our office is based in Berlin" is not a limit.
_RESIDENCY = [
    re.compile(
        r"(?i:\b(?:must|should|need to|needs to|required to|have to|has to)"
        r"\s+(?:currently\s+)?(?:be\s+)?(?:based|located|living|residing|resident)"
        r"\s+in)\s+(?:the\s+)?" + _PLACE
    ),
    re.compile(
        r"(?i:\b(?:candidates?|applicants?)\s+(?:who\s+are\s+|must\s+be\s+)?"
        r"(?:based|located|living|residing)\s+in)\s+(?:the\s+)?"
        + _PLACE
        + r"(?i:\s+only)?"
    ),
    re.compile(
        r"(?i:\bonly\s+(?:open\s+to\s+)?(?:candidates|applicants|residents|people)"
        r"\s+(?:(?:based|located|living)\s+)?in)\s+(?:the\s+)?" + _PLACE
    ),
    re.compile(_PLACE + r"(?i:[ -]based\s+(?:candidates|applicants)\s+only\b)"),
    re.compile(_PLACE + r"(?i:\s+(?:residents|citizens|nationals)\s+only\b)"),
    re.compile(
        r"(?i:\b(?:the\s+)?(?:legal\s+)?right\s+to\s+work\s+in)\s+(?:the\s+)?" + _PLACE
    ),
    # A requirement line that starts with the place ("- Based in Serbia with ...").
    re.compile(
        r"(?m:^)[ \t]*(?:[-•*·▪\u2013][ \t]*)?(?i:(?:be\s+)?based\s+in)\s+"
        + _PLACE
        + r"(?=[ \t]*(?:$|;|\.|\(|[ \t]with\b|[ \t]and\b))"
    ),
]
# Capitalised words that start a sentence but are not places.
_NOT_A_PLACE = {"our", "one", "a", "an", "any", "this", "your", "office", "person"}


def residency(text: str) -> str | None:
    """A country or city the posting says applicants must live in, or None.

    Wording that is negated ("you do not need to be based in Germany") or that names an
    open place ("based in Africa", "located in EMEA") says nothing.
    """
    for pattern in _RESIDENCY:
        for found in pattern.finditer(text):
            before = text[max(0, found.start() - 24) : found.start()]
            if _NEGATION.search(before) or _NEGATION.search(found.group(0)[:40]):
                continue
            # "The range for candidates based in Austin is ..." is about pay.
            if before.casefold().endswith("for "):
                continue
            place = found.group("place").strip()
            if place.split()[0].casefold() in _NOT_A_PLACE:
                continue
            if OPEN_PLACES.search(place):
                continue
            return place
    return None


def _place_is_mine(place: str, mine: str) -> bool:
    there, home = named(place), named(mine)
    if there.countries:
        return bool(there.countries & (home.countries | home.areas))
    return bool(there.left & home.left)


def region_status(
    title: str,
    location: str | None,
    description: str,
    eligibility: str | None,
    locations: Sequence[str],
) -> tuple[str, str | None]:
    """How a posting's region limit sits with a track, as (status, region name).

    `none_found`: no clear limit. `unclear`: a limit, but the track has no eligibility
    notes to compare with. `compatible`: a limit the track's notes or locations mention.
    `mismatch`: a limit the track does not mention.

    Besides the named regions, a posting can limit applicants to any country in words
    ("must be based in Serbia"), or by its location alone when that names only places
    the person is not in. A job pasted by link has no feed to set it aside for that,
    so the fit check has to say it here.
    """
    text = f"{title}\n{location or ''}\n{description}"
    said = text_limit(
        f"{title}\n{description}", [*locations, *([eligibility] if eligibility else [])]
    )
    if said:
        words, inside = said
        if inside:
            return "compatible", words
        # Notes or a known country to compare with; with neither, nothing to go on.
        known = (eligibility or "").strip() or countries_in(", ".join(locations))
        return ("mismatch" if known else "unclear"), words
    limits = [
        (name, excuse)
        for name, says, excuse in _REGION_SAYS
        if _stated(says, text, region=True)
    ]
    if not limits:
        mine_text = "\n".join([eligibility or "", *locations])
        place = residency(f"{title}\n{description}")
        if place:
            if not mine_text.strip():
                return "unclear", place
            if _place_is_mine(place, mine_text):
                return "compatible", place
            return "mismatch", place
        if outside_reach(location, locations):
            return "mismatch", (location or "").strip()
        return "none_found", None
    if not (eligibility or "").strip():
        return "unclear", limits[0][0]
    mine = "\n".join([eligibility or "", *locations])
    for name, excuse in limits:
        if excuse.search(mine):
            return "compatible", name
    return "mismatch", limits[0][0]
