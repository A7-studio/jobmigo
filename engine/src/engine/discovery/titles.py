"""Job titles for the same work under another name, and close ones worth a look.

A fixed list, so nothing here is a model's guess. The person sees the close titles in
their search settings and can switch any of them off.
"""

import re
from collections.abc import Iterable, Sequence

MAX_CLOSE = 8
_WORD = re.compile(r"[a-z0-9][a-z0-9+#.]*", re.I)
_LEVEL = re.compile(
    r"\b(?:senior|snr|sr|junior|jnr|jr|lead|staff|principal|mid|entry|level|head of"
    r"|intern|graduate|trainee|associate|i{1,3}|iv)\b\.?",
    re.I,
)
_JOINED = (
    (re.compile(r"\bfull[\s-]?stack\b", re.I), "full stack"),
    (re.compile(r"\bfront[\s-]?end\b", re.I), "frontend"),
    (re.compile(r"\bback[\s-]?end\b", re.I), "backend"),
    (re.compile(r"\bdev[\s-]?ops\b", re.I), "devops"),
)
_MAKERS = {"developer", "development", "programmer", "dev", "engineering"}

# Words a role must hold -> close titles. The first line that fits is used, so the
# narrower ones come first.
_CLOSE: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "full stack",
        (
            "Software Engineer",
            "Backend Engineer",
            "Frontend Engineer",
            "Product Engineer",
            "Web Developer",
        ),
    ),
    ("frontend", ("Full Stack Engineer", "Web Developer", "UI Engineer")),
    ("backend", ("Full Stack Engineer", "Software Engineer", "Platform Engineer")),
    ("flutter", ("Mobile Engineer", "Android Engineer", "iOS Engineer")),
    ("react native", ("Mobile Engineer", "Frontend Engineer")),
    ("android", ("Mobile Engineer", "Flutter Engineer")),
    ("ios", ("Mobile Engineer", "Flutter Engineer")),
    ("mobile engineer", ("Flutter Engineer", "Android Engineer", "iOS Engineer")),
    ("devops", ("Platform Engineer", "Site Reliability Engineer", "Cloud Engineer")),
    ("site reliability", ("DevOps Engineer", "Platform Engineer")),
    ("cloud engineer", ("DevOps Engineer", "Platform Engineer")),
    ("web engineer", ("Frontend Engineer", "Full Stack Engineer")),
    ("machine learning", ("AI Engineer", "Data Scientist")),
    ("ai engineer", ("Machine Learning Engineer", "Software Engineer")),
    ("data scientist", ("Machine Learning Engineer", "Data Analyst")),
    ("data engineer", ("Analytics Engineer", "Backend Engineer")),
    ("data analyst", ("Business Intelligence Analyst", "Reporting Analyst")),
    ("business analyst", ("Data Analyst", "Systems Analyst")),
    ("qa", ("Test Engineer", "Quality Assurance Engineer")),
    ("quality assurance", ("QA Engineer", "Test Engineer")),
    ("test engineer", ("QA Engineer", "Quality Assurance Engineer")),
    (
        "software engineer",
        ("Full Stack Engineer", "Backend Engineer", "Product Engineer"),
    ),
    ("product manager", ("Product Owner", "Technical Product Manager")),
    ("product owner", ("Product Manager",)),
    ("project manager", ("Program Manager", "Project Coordinator")),
    ("project coordinator", ("Project Manager", "Program Coordinator")),
    ("product designer", ("UX Designer", "UI Designer")),
    ("ux", ("Product Designer", "UI Designer")),
    ("ui", ("Product Designer", "UX Designer")),
    ("graphic designer", ("Visual Designer", "Brand Designer")),
    (
        "customer support",
        ("Customer Service Representative", "Technical Support", "Customer Success"),
    ),
    ("customer service", ("Customer Support", "Customer Success")),
    ("customer success", ("Customer Support", "Account Manager")),
    ("technical support", ("Customer Support", "IT Support")),
    ("it support", ("Technical Support", "Help Desk")),
    ("virtual assistant", ("Executive Assistant", "Administrative Assistant")),
    ("executive assistant", ("Virtual Assistant", "Administrative Assistant")),
    ("administrative assistant", ("Office Administrator", "Executive Assistant")),
    ("accountant", ("Bookkeeper", "Finance Officer", "Accounts Assistant")),
    ("bookkeeper", ("Accountant", "Accounts Assistant")),
    ("account executive", ("Business Development Representative", "Sales Executive")),
    ("business development", ("Account Executive", "Sales Executive")),
    ("sales", ("Account Executive", "Business Development")),
    ("social media", ("Community Manager", "Content Creator")),
    ("content writer", ("Copywriter", "Content Editor")),
    ("copywriter", ("Content Writer", "Content Editor")),
    ("marketing", ("Digital Marketing", "Growth Marketing", "Content Marketing")),
    ("recruiter", ("Talent Acquisition", "Human Resources")),
    ("human resources", ("People Operations", "Talent Acquisition")),
)


def words(text: str) -> list[str]:
    """The words of a title, with "Full-stack" and "Fullstack" written one way."""
    for pattern, plain in _JOINED:
        text = pattern.sub(plain, text)
    return [w.strip(".").casefold() for w in _WORD.findall(text) if w.strip(".")]


def _key(title: str) -> list[str]:
    return ["engineer" if w in _MAKERS else w for w in words(_LEVEL.sub(" ", title))]


def plain(role: str) -> str:
    """A role as search words: no level, "Full-Stack" as "full stack"."""
    return " ".join(words(_LEVEL.sub(" ", role)))[:60].strip()


def same_work(title: str, other: str) -> bool:
    """Whether a title holds every word of another, whatever its level or maker word."""
    wanted = _key(other)
    return bool(wanted) and set(wanted) <= set(_key(title))


def close_titles(roles: Sequence[str]) -> list[str]:
    """Titles close to a person's roles, without the ones they already look for."""
    each: list[Sequence[str]] = []
    for role in roles:
        have = f" {' '.join(_key(role))} "
        each.append(next((c for k, c in _CLOSE if f" {k} " in have), ()))
    out: list[str] = []
    # One from each role in turn, so a second role is not crowded out by the first.
    for at in range(max((len(e) for e in each), default=0)):
        for titles in each:
            if at < len(titles):
                title = titles[at]
                known = any(_key(title) == _key(r) for r in roles)
                if not known and title not in out:
                    out.append(title)
    return out[:MAX_CLOSE]


def kept(roles: Sequence[str], skipped: Iterable[str]) -> list[str]:
    """The close titles the person has not switched off."""
    off = {s.casefold() for s in skipped}
    return [t for t in close_titles(roles) if t.casefold() not in off]
