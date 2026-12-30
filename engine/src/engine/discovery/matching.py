"""Decide, without a model, whether a posting fits a track and how well.

The rules are plain and visible: the title against the track's target roles, the
person's confirmed skills in the title and the text, and the person's own extra words.
The dealbreaker gates then remove what is clearly out. A posting that is not about the
person's work at all is dropped without a trace; a gated one is kept with its reason.
"""

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime

from engine.discovery import titles
from engine.discovery.facts import ENTRY_LEVEL, level
from engine.discovery.places import (
    REACH_AFRICA,
    REACH_HERE,
    REACH_OPEN,
    REACH_OUT,
    nearness,
    outside_reach,
    reach,
    tied_abroad,
)
from engine.discovery.sources import Posting
from engine.jobs.gates import region_status, run_gates

MIN_DESCRIPTION = 80
MAX_TERMS = 6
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
# Words for the same kind of work: a "Full Stack Development" role fits a
# "Full Stack Developer" or "Full Stack Engineer" title.
_MAKER = frozenset({"developer", "engineer", "development", "programmer", "dev"})
_SAME: dict[str, frozenset[str]] = {w: _MAKER for w in _MAKER}
# An entry-level job for someone who is not looking for one is never more than a
# "possible" fit, whatever else it matches.
ENTRY_CAP = 49
# The score is five parts, each with a ceiling, so 100 needs every part to line up.
# A close title ("Backend Engineer" for a full stack role) is worth less than their own.
CLOSE_POINTS = 26
ROLE_MAX, SKILLS_MAX, PLACE_MAX, LEVEL_MAX, FRESH_MAX = 40, 25, 20, 10, 5
SKILL_POINTS = 5
# A posting with less role and skill evidence than this is not this person's work.
MIN_WORK = 25
# Place: the same town 20, the same country 17, remote and open to them 15, elsewhere
# in Africa 10, not stated 4, out of reach 0.
_TOWN = 20
_PLACE_POINTS = {REACH_HERE: 17, REACH_OPEN: 15, REACH_AFRICA: 10, REACH_OUT: 0}
_PLACE_UNCLEAR = 4
_LEVELS = ("entry", "mid", "senior", "lead")
# A job board's page of many jobs posted as if it were one job: "Latest Vacancies",
# "Fresh Jobs", "Ongoing Recruitment", "Jobs at Acme". The whole title must be such
# words, so a real role such as "Recruitment Officer" is never caught.
_LISTING_PAGE = re.compile(
    r"^(?:(?:latest|current|new|fresh|ongoing|open|multiple|various|several|other"
    r"|daily|top|hot)\s+)*(?:job\s+|career\s+)?"
    r"(?:vacancies|vacancy|openings|jobs|positions|opportunities|recruitment|careers"
    r"|hiring)(?:\s+(?:at|in|with|for)\s.*)?[\s.!:]*$"
    r"|^we(?:'|\u2019)?re\s+hiring\b|^we\s+are\s+hiring\b",
    re.I,
)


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
    # Titles close to the roles, less the ones the person switched off.
    close: Sequence[str] = ()


@dataclass(frozen=True)
class Verdict:
    track_id: str
    score: int
    reasons: list[str] = field(default_factory=list)
    removed: str | None = None
    reach: int = 3
    parts: dict[str, int] = field(default_factory=dict)


_words = titles.words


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
        hit = sum(
            1 for w in strong if w in title_words or title_words & _SAME.get(w, set())
        )
        fit = hit / len(strong)
        if fit > best:
            best, which = fit, role
    return best, which


def listing_page(title: str) -> bool:
    """Whether a title names a page of many jobs rather than one job."""
    return _LISTING_PAGE.search(title.strip()) is not None


def score_for(
    posting: Posting, text: str, query: TrackQuery, extra: Sequence[str]
) -> Verdict | None:
    """The track's verdict on a posting, or None when it is not this person's work."""
    fit, role = _role_fit(posting.title, query.roles or [query.name])
    in_title = [s for s in query.skills if _has(posting.title, s)]
    in_text = [s for s in query.skills if s not in in_title and _has(text, s)]
    extra_title = [t for t in extra if _has(posting.title, t)]
    # A close title counts only when the posting also names a skill of theirs.
    close = None
    if fit < 1 and (in_title or in_text or not query.skills):
        close = next(
            (t for t in query.close if titles.same_work(posting.title, t)), None
        )
    if fit < 0.5 and not in_title and not extra_title and not close:
        return None
    reasons: list[str] = []
    role_points = round(fit * ROLE_MAX)
    if close and role_points < CLOSE_POINTS:
        role_points = CLOSE_POINTS
        reasons.append(f"Close to your work: “{close}”")
    elif role and fit >= 0.5:
        reasons.append(f"Title matches your target role “{role}”")
    if extra_title:
        # The person's own words are role evidence: they can fill the role part.
        role_points = ROLE_MAX
        reasons.append("Title has your word: " + ", ".join(extra_title[:3]))
    skills = [*in_title, *in_text]
    skill_points = min((2 * len(in_title) + len(in_text)) * SKILL_POINTS, SKILLS_MAX)
    if skills:
        reasons.append("Mentions your skills: " + ", ".join(skills[:5]))
    if role_points + skill_points < MIN_WORK:
        return None
    entry = ENTRY_LEVEL.search(posting.title) is not None
    wants_entry = any(ENTRY_LEVEL.search(r) for r in query.roles or [query.name])
    if entry:
        reasons.append("Entry-level role")
    # A place Google filled in from the search says nothing about the job itself.
    location = (
        None
        if tied_abroad(posting.location, text, query.locations)
        else posting.location
    )
    near = nearness(location, query.locations)
    if near:
        reasons.insert(0, near[1])
    where = (
        REACH_OUT
        if outside_reach(posting.location, query.locations)
        else reach(location, query.locations)
    )
    parts = {
        "role": role_points,
        "skills": skill_points,
        "place": _place_points(where, near),
        "level": level_points(posting.title, query.roles or [query.name]),
        "fresh": fresh_points(posting.posted_at),
    }
    score = sum(parts.values())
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
    if removed is None and status == "mismatch" and region:
        where = REACH_OUT
        removed = f"The posting is only open to people in {region}"
    if entry and not wants_entry:
        score = min(score, ENTRY_CAP)
    return Verdict(query.track_id, min(score, 100), reasons, removed, where, parts)


def _place_points(where: int, near: tuple[int, str] | None) -> int:
    # nearness gives its most points (15) only for the person's own town.
    if where == REACH_HERE and near and near[0] >= 15:
        return _TOWN
    return _PLACE_POINTS.get(where, _PLACE_UNCLEAR)


def level_points(title: str, roles: Sequence[str]) -> int:
    """How well the job's level suits the track's: same 10, unstated 5, a step off 3."""
    job = level(title)
    wanted = next((lv for r in roles if (lv := level(r)) is not None), None)
    if job is None:
        return 5
    if wanted is None:
        # No level in the track's roles: any level but entry suits.
        return 0 if job == "entry" else 7
    gap = abs(_LEVELS.index(job) - _LEVELS.index(wanted))
    return LEVEL_MAX if gap == 0 else 3 if gap == 1 else 0


def fresh_points(posted_at: datetime | None, now: datetime | None = None) -> int:
    """Newer jobs are likelier still open: this week 5, within three weeks 3."""
    if posted_at is None:
        return 0
    when = posted_at if posted_at.tzinfo else posted_at.replace(tzinfo=UTC)
    days = ((now or datetime.now(UTC)) - when).days
    return FRESH_MAX if days <= 7 else 3 if days <= 21 else 0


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
    """What to ask the feeds for: the person's own words, their roles, close titles.

    Whole titles, not single words: "full" finds little that a "Full Stack Developer"
    wants. A skill is asked for only when there is room left.
    """
    terms: list[str] = [t.casefold() for t in extra[:2]]
    terms.extend(titles.plain(r) for q in queries for r in (q.roles or [q.name])[:3])
    terms.extend(titles.plain(t) for q in queries for t in q.close)
    terms.extend(t.casefold() for t in extra[2:])
    terms.extend(s.casefold() for q in queries for s in q.skills[:2])
    return list(dict.fromkeys(t for t in terms if t))[:MAX_TERMS]
