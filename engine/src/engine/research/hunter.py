"""Look up hiring contacts on Hunter, when the person has a key.

Only the company's name leaves the machine: no posting text, no personal details. Each
lookup costs one credit and is counted for everyone together, because the key's plan is
shared. An address is only used as Hunter gives it, with its own confidence and its
source; nothing is ever guessed or built from a name and a domain.
"""

import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

from engine.discovery.sources import FeedError, Getter

# Each person gets a share, so one account cannot use everyone's credits.
PER_PERSON = {
    "free": 3,
    "starter": 3,
    "plus": 8,
    "week": 8,
    "ke_pro": 15,
    "pro": 15,
}
HUNTER_MONTHLY_LIMIT = 40  # of a 50-credit free plan, so a slip never costs
MAX_FOUND = 8
MIN_CONFIDENCE = 50
_EMAIL = re.compile(r"^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[A-Za-z]{2,}$")


@dataclass(frozen=True)
class Found:
    name: str
    role: str | None
    email: str
    confidence: int
    source_url: str | None


def _text(value: object, limit: int) -> str:
    return " ".join(value.split())[:limit] if isinstance(value, str) else ""


async def search(get: Getter, key: str, company: str) -> list[Found]:
    """People Hunter lists for a company in hiring roles, best confidence first."""
    data = await get(
        "https://api.hunter.io/v2/domain-search"
        f"?company={quote(company)}&department=hr&limit=10&api_key={quote(key)}"
    )
    body: Any = data.get("data") if isinstance(data, dict) else None
    emails = body.get("emails") if isinstance(body, dict) else None
    if not isinstance(emails, list):
        # Hunter answers an unknown company with an empty list; anything else is odd.
        if isinstance(data, dict) and data.get("errors"):
            raise FeedError("answered with an error")
        return []
    found: list[Found] = []
    for item in emails:
        if not isinstance(item, dict) or item.get("type") != "personal":
            continue
        email = item.get("value")
        confidence = item.get("confidence")
        name = _text(
            f"{item.get('first_name') or ''} {item.get('last_name') or ''}", 80
        )
        if (
            not name
            or not isinstance(email, str)
            or not _EMAIL.fullmatch(email)
            or not isinstance(confidence, int)
            or confidence < MIN_CONFIDENCE
        ):
            continue
        sources = item.get("sources")
        uri = None
        if isinstance(sources, list) and sources and isinstance(sources[0], dict):
            uri = _text(sources[0].get("uri"), 500) or None
        found.append(
            Found(
                name=name,
                role=_text(item.get("position"), 80) or None,
                email=email.lower(),
                confidence=confidence,
                source_url=uri,
            )
        )
    found.sort(key=lambda f: -f.confidence)
    return found[:MAX_FOUND]
