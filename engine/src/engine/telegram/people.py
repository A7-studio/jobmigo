"""Find who to contact in a job post: the handles and emails the poster wrote.

Only what the post itself shows is used, each with the post's own link as its source:
an `@handle`, a `t.me/handle` link, or an email address. Nothing is looked up, guessed
or built from a name. Bots, the channel itself and Telegram's own addresses are left
out.
"""

import re
from dataclasses import dataclass

HANDLE = re.compile(r"(?<![\w@/.])@([A-Za-z][A-Za-z0-9_]{4,31})\b")
LINK = re.compile(
    r"^https?://(?:www\.)?t\.me/([A-Za-z][A-Za-z0-9_]{4,31})/?(?:\?.*)?$", re.IGNORECASE
)
EMAIL = re.compile(r"\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,}\b")
NOT_PEOPLE = {"joinchat", "addstickers", "share", "proxy", "socks", "login", "telegram"}
MAX_PEOPLE = 5


@dataclass(frozen=True)
class Person:
    kind: str  # "telegram" or "email"
    value: str
    link: str


def find_people(text: str, hrefs: list[str], channel: str) -> list[Person]:
    """The contacts a post names, in the order it shows them, without repeats."""
    seen: set[str] = set()
    out: list[Person] = []

    def telegram(handle: str) -> None:
        key = handle.casefold()
        if (
            key in seen
            or key == channel.casefold()
            or key in NOT_PEOPLE
            or key.endswith("bot")
        ):
            return
        seen.add(key)
        out.append(Person("telegram", f"@{handle}", f"https://t.me/{handle}"))

    for href in hrefs:
        found = LINK.match(href.strip())
        if found:
            telegram(found.group(1))
    for found in HANDLE.finditer(text):
        telegram(found.group(1))
    for found in EMAIL.finditer(text):
        address = found.group(0).lower()
        if address not in seen:
            seen.add(address)
            out.append(Person("email", address, f"mailto:{address}"))
    return out[:MAX_PEOPLE]
