"""Plain style checks on a written CV: how it reads, never whether it is true.

`kit_check` checks facts. This checks the things a recruiter's twenty-second scan
punishes: a bullet longer than two lines, the same tool named twice under one job, the
corporate verbs, and a summary that does not name the stack the posting asks for in its
first sentence. Nothing here changes the CV or flags a block; the result is stored next
to the fact check so the person can see it. It reads no meaning, only words, and it
logs nothing.
"""

import re
from collections.abc import Iterable, Sequence
from typing import Any

# Two lines of a CV column hold about this many characters.
LONG_BULLET = 200
MAX_SKILL_CHARS = 40
FIRST_SENTENCE_CHARS = 260

_CORPORATE = (
    "strengthened",
    "leveraged",
    "spearheaded",
    "orchestrated",
    "utilized",
    "utilised",
    "synergized",
    "championed",
    "pioneered",
    "revolutionized",
    "revolutionised",
)


def _term(name: str) -> re.Pattern[str]:
    return re.compile(rf"(?<!\w){re.escape(name)}(?!\w)", re.IGNORECASE)


def _terms(skills: Iterable[str]) -> list[str]:
    seen: dict[str, None] = {}
    for name in skills:
        name = name.strip()
        if 2 <= len(name) <= MAX_SKILL_CHARS:
            seen.setdefault(name, None)
    return list(seen)


def _first_sentence(text: str) -> str:
    cut = re.split(r"(?<=[.!?])\s", text.strip(), maxsplit=1)[0]
    return cut[:FIRST_SENTENCE_CHARS]


def check_cv(
    content: dict[str, Any], skills: Sequence[str], posting_text: str
) -> dict[str, Any]:
    """The style findings for a stored CV, as plain data.

    `skills` are the names of the person's own skill facts; they stand for the tools a
    keyword can be. `core_stack` is the part of them the posting also names.
    """
    terms = _terms(skills)
    long_bullets: list[str] = []
    repeats: list[dict[str, str]] = []
    corporate: list[dict[str, str]] = []
    for at, entry in enumerate(content.get("entries", []), start=1):
        texts = [b.get("text", "") for b in entry.get("bullets", [])]
        for n, text in enumerate(texts, start=1):
            path = f"entries.{at}.bullets.{n}"
            if len(text) > LONG_BULLET:
                long_bullets.append(path)
            for word in _CORPORATE:
                if _term(word).search(text):
                    corporate.append({"path": path, "word": word})
        for name in terms:
            pattern = _term(name)
            if sum(1 for text in texts if pattern.search(text)) > 1:
                repeats.append({"entry": entry.get("heading", ""), "term": name})
    summary_text = content.get("summary", {}).get("text", "")
    core_stack = [t for t in terms if _term(t).search(posting_text)]
    first = _first_sentence(summary_text)
    named = [t for t in core_stack if _term(t).search(first)]
    return {
        "longBullets": long_bullets,
        "repeatedTerms": repeats,
        "corporateWords": corporate,
        "coreStack": core_stack,
        "summaryNamesStack": bool(named) if core_stack else None,
        "maxBulletChars": LONG_BULLET,
    }
