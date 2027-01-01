"""Plain facts about a posting, read from its words, for the filters.

Every fact is None unless the posting clearly says it: a job is never called remote,
senior or full-time on a guess. They are read from the title, the place and the start
of the description, so a text that only mentions "contract law" changes nothing.
"""

import re
from typing import Literal

from engine.discovery import places
from engine.discovery.world import EAST_AFRICA

WorkMode = Literal["remote", "hybrid", "onsite"]
Level = Literal["entry", "mid", "senior", "lead"]
JobType = Literal["full_time", "part_time", "contract", "internship"]
Place = Literal["kenya", "east_africa", "africa", "worldwide", "elsewhere"]

_HEAD = 1_200  # how much of the description is read for type and mode

_HYBRID = re.compile(r"\bhybrid\b", re.I)
_ONSITE = re.compile(r"\bon[\s-]?site\b|\bin[\s-]?office\b|\bin[\s-]person\b", re.I)
_REMOTE = re.compile(
    r"\bremote(?:ly)?\b|\bwork(?:ing)? from home\b|\bwfh\b|\bfully distributed\b", re.I
)
# Words in a title that say the job is for people starting out. Shared with the fit
# rules, so the level filter and the score agree.
ENTRY_WORDS = (
    r"intern(?:ship)?|trainee|graduate|new[\s-]grad(?:uate)?|recent[\s-]grad(?:uate)?"
    r"|entry[\s-]level|early[\s-]career|junior|jr"
)
ENTRY_LEVEL = re.compile(rf"\b(?:{ENTRY_WORDS})\b", re.I)
_ENTRY = re.compile(rf"\b(?:{ENTRY_WORDS}|associate)\b", re.I)
_MID = re.compile(r"\b(?:mid[\s-]?level|intermediate|mid)\b", re.I)
_SENIOR = re.compile(r"\b(?:senior|sr|staff|principal|expert)\b", re.I)
_LEAD = re.compile(
    r"\b(?:lead|head|director|manager|vp|vice president|chief|cto|ceo|cfo)\b", re.I
)
_INTERNSHIP = re.compile(r"\bintern(?:ship)?\b|\battachment\b", re.I)
_PART = re.compile(r"\bpart[\s-]?time\b", re.I)
_CONTRACT = re.compile(r"\bcontract(?:or)?\b|\bfreelance\b|\bfixed[\s-]term\b", re.I)
_FULL = re.compile(r"\bfull[\s-]?time\b|\bpermanent\b", re.I)
_WORLD = re.compile(
    r"\b(?:worldwide|anywhere|global(?:ly)?|international|any location|remote)\b", re.I
)
_AFRICA = re.compile(r"\bafrica(?:n)?\b|\bemea\b", re.I)


def work_mode(title: str, location: str | None, description: str) -> WorkMode | None:
    near = f"{title} {location or ''} {description[:_HEAD]}"
    if _HYBRID.search(near):
        return "hybrid"
    # The title and place are the posting's own label; the text can mention "remote" in
    # passing, so a plain on-site label wins over it.
    label = f"{title} {location or ''}"
    if _REMOTE.search(label):
        return "remote"
    if _ONSITE.search(near):
        return "onsite"
    if _REMOTE.search(description[:_HEAD]):
        return "remote"
    return None


def level(title: str) -> Level | None:
    # Order matters: "Senior Manager" is a lead, "Associate Director" is a lead.
    if _LEAD.search(title):
        return "lead"
    if _SENIOR.search(title):
        return "senior"
    if _ENTRY.search(title):
        return "entry"
    if _MID.search(title):
        return "mid"
    return None


def job_type(title: str, location: str | None, description: str) -> JobType | None:
    near = f"{title} {location or ''} {description[:_HEAD]}"
    if _INTERNSHIP.search(title):
        return "internship"
    if _PART.search(near):
        return "part_time"
    if _CONTRACT.search(title) or _CONTRACT.search(near):
        return "contract"
    if _FULL.search(near):
        return "full_time"
    return None


def place(location: str | None) -> Place | None:
    """Where the job is open: Kenya, East Africa, Africa, anyone, or somewhere else."""
    where = (location or "").strip()
    if not where:
        return None
    here = places.countries_in(where)
    if "Kenya" in here:
        return "kenya"
    if here & EAST_AFRICA:
        return "east_africa"
    if _AFRICA.search(where):
        return "africa"
    if _WORLD.search(where):
        return "worldwide"
    return "elsewhere"


def facts(title: str, location: str | None, description: str) -> dict[str, str | None]:
    return {
        "workMode": work_mode(title, location, description),
        "level": level(title),
        "jobType": job_type(title, location, description),
        "place": place(location),
    }
