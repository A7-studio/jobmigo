"""Decide, without a model, whether a posting fits a track and how well.

The rules are plain and visible: the title against the track's target roles, the
person's confirmed skills in the title and the text, and the person's own extra words.
The dealbreaker gates then remove what is clearly out. A posting that is not about the
person's work at all is dropped without a trace; a gated one is kept with its reason.
"""

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field

from engine.discovery.places import countries_in, nearness
from engine.discovery.sources import Posting
from engine.jobs.gates import region_status, run_gates

MIN_DESCRIPTION = 80
MAX_TERMS = 4
# Words that say little about the kind of work.
_WEAK = {
    "senior",
    "sr",
    "lead",
    "staff",
    "principal",
    "junior",
    "jr",
    "mid",
    "the",
    "a",
    "an",
    "of",
    "and",
    "for",
    "in",
    "at",
    "engineer",
    "developer",
    "software",
    "remote",
    "specialist",
    "manager",
}
_SAME = {"developer": "engineer", "engineer": "developer"}
_JUNIOR = re.compile(r"\b(?:junior|jr|intern(?:ship)?|trainee|graduate)\b", re.I)
_WORD = re.compile(r"[a-z0-9][a-z0-9+#.]*", re.I)


@dataclass(frozen=True)
class TrackQuery:
    track_id: str
    name: str
    kind: str
    roles: Sequence[str]
    skills: Sequence[str]
    work_modes: Sequence[str]
    locations: Sequence[str]
    eligibility: str | None
    do_not_apply: Sequence[str]


@dataclass(frozen=True)
class Verdict:
    track_id: str
    score: int
    reasons: list[str] = field(default_factory=list)
    removed: str | None = None


def _words(text: str) -> list[str]:
    return [w.strip(".").casefold() for w in _WORD.findall(text) if w.strip(".")]


def _has(text: str, phrase: str) -> bool:
    """The phrase as whole words, so "go" does not match "google"."""
    folded = phrase.casefold().strip()
    if not folded:
        return False
    pattern = rf"(?<![a-z0-9+#]){re.escape(folded)}(?![a-z0-9+#])"
    return re.search(pattern, text.casefold()) is not None


def _role_fit(title: str, roles: Sequence[str]) -> tuple[float, str | None]:
    title_words = set(_words(title))
    best, which = 0.0, None
    for role in roles:
        words = _words(role)
        strong = [w for w in words if w not in _WEAK] or words
        if not strong:
            continue
        hit = sum(1 for w in strong if w in title_words or _SAME.get(w) in title_words)
        fit = hit / len(strong)
        if fit > best:
            best, which = fit, role
    return best, which


# A location that says anyone can apply, or that includes Africa where Kenya is.
_OPEN_PLACES = re.compile(
    r"\b(?:worldwide|anywhere|global|globally|international|africa|african|emea|"
    r"east africa|sub-saharan|any location|all countries|remote)\b",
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
    one, or no place of the person's own gives no opinion.
    """
    where = (location or "").strip()
    if not where or _OPEN_PLACES.search(where):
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


def score_for(
    posting: Posting, text: str, query: TrackQuery, extra: Sequence[str]
) -> Verdict | None:
    """The track's verdict on a posting, or None when it is not this person's work."""
    fit, role = _role_fit(posting.title, query.roles or [query.name])
    in_title = [s for s in query.skills if _has(posting.title, s)]
    in_text = [s for s in query.skills if s not in in_title and _has(text, s)]
    extra_title = [t for t in extra if _has(posting.title, t)]
    if fit < 0.5 and not in_title and not extra_title:
        return None
    reasons: list[str] = []
    score = round(fit * 55)
    if role and fit >= 0.5:
        reasons.append(f"Title matches your target role “{role}”")
    skills = [*in_title, *in_text]
    score += min(len(skills), 6) * 5 + (20 if in_title else 0)
    if skills:
        reasons.append("Mentions your skills: " + ", ".join(skills[:5]))
    if extra_title:
        score += 30
        reasons.append("Title has your word: " + ", ".join(extra_title[:3]))
    if _JUNIOR.search(posting.title):
        score -= 25
        reasons.append("Looks like an entry-level role")
    score = max(0, min(score, 100))
    if score < 30:
        return None
    near = nearness(posting.location, query.locations)
    if near:
        # Only after the work itself fits: being near never makes a bad match good.
        score = min(score + near[0], 100)
        reasons.insert(0, near[1])
    status, region = region_status(
        posting.title, posting.location, text, query.eligibility, query.locations
    )
    if status == "unclear" and region:
        score = max(score - 15, 0)
        reasons.append(
            f"Limited to {region}. Check you are eligible, or add eligibility "
            "notes to the track so this can be filtered"
        )
    removal = run_gates(
        company=posting.company,
        title=posting.title,
        location=posting.location,
        description=text,
        do_not_apply=query.do_not_apply,
        work_modes=query.work_modes,
        eligibility=query.eligibility,
        locations=query.locations,
    )
    removed = removal.reason if removal else None
    if removed is None:
        removed = outside_reach(posting.location, query.locations)
    return Verdict(query.track_id, score, reasons, removed)


def best_verdict(
    posting: Posting, text: str, queries: Iterable[TrackQuery], extra: Sequence[str]
) -> Verdict | None:
    """The best track for a posting, preferring one that does not remove it."""
    verdicts = [
        v for q in queries if (v := score_for(posting, text, q, extra)) is not None
    ]
    if not verdicts:
        return None
    return max(verdicts, key=lambda v: (v.removed is None, v.score))


def search_terms(queries: Sequence[TrackQuery], extra: Sequence[str]) -> list[str]:
    """A few short words to ask the feeds for: the person's own, then each role's."""
    terms: list[str] = [t.casefold() for t in extra]
    for q in queries:
        for role in q.roles or [q.name]:
            strong = [w for w in _words(role) if w not in _WEAK]
            if strong:
                terms.append(strong[0])
    for q in queries:
        terms.extend(s.casefold() for s in q.skills[:2])
    seen: list[str] = []
    for term in terms:
        if term and term not in seen:
            seen.append(term)
    return seen[:MAX_TERMS]
