"""Search chosen public channels for job posts, and say who posted each."""

import asyncio
import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator

from engine.cv.parse import _clean
from engine.jobs import posting_guard
from engine.telegram import pages, people

MAX_CHANNELS = 20
MAX_KEYWORDS = 8
MAX_POSTS = 60
MAX_TEXT = 2_000
CONCURRENCY = 3

_Keyword = Annotated[
    str,
    BeforeValidator(_clean),
    Field(min_length=2, max_length=40),
]


class SearchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    channels: list[str] = Field(min_length=1, max_length=MAX_CHANNELS)
    keywords: list[_Keyword] = Field(min_length=1, max_length=MAX_KEYWORDS)
    days: int = Field(default=14, ge=1, le=60, strict=True)

    @field_validator("channels")
    @classmethod
    def _channels(cls, value: list[str]) -> list[str]:
        clean: list[str] = []
        for raw in value:
            name = pages.channel_name(raw)
            if name is None:
                raise ValueError("not a channel")
            if name.casefold() not in {c.casefold() for c in clean}:
                clean.append(name)
        return clean


class PersonOut(BaseModel):
    kind: str
    value: str
    link: str


class PostOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    channel: str
    post_id: int = Field(serialization_alias="postId")
    url: str
    posted_at: datetime | None = Field(serialization_alias="postedAt")
    title: str
    text: str
    matched: list[str]
    people: list[PersonOut]


class SearchOut(BaseModel):
    posts: list[PostOut]
    problems: list[str]


@dataclass
class _Read:
    channel: str
    posts: list[pages.RawPost]
    problem: str | None


async def _read(channel: str, get: pages.PageGetter) -> _Read:
    try:
        html = await get(f"https://t.me/s/{channel}")
    except pages.PageError as error:
        return _Read(channel, [], f"@{channel} {error}.")
    return _Read(channel, pages.parse_posts(html, channel), None)


def _title(text: str) -> str:
    first = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
    return re.sub(r"\s+", " ", first)[:120]


def _matches(text: str, keywords: Sequence[str]) -> list[str]:
    folded = text.casefold()
    return [k for k in keywords if k.casefold() in folded]


async def search(
    body: SearchIn,
    *,
    get: pages.PageGetter | None = None,
    now: datetime | None = None,
) -> SearchOut:
    """Posts from the chosen channels that mention a keyword, newest first."""
    fetch = get or pages.get_page
    since = (now or datetime.now(UTC)) - timedelta(days=body.days)
    gate = asyncio.Semaphore(CONCURRENCY)

    async def one(channel: str) -> _Read:
        async with gate:
            return await _read(channel, fetch)

    reads = await asyncio.gather(*(one(c) for c in body.channels))
    out: list[PostOut] = []
    problems: list[str] = []
    for read in reads:
        if read.problem:
            problems.append(read.problem)
        for post in read.posts:
            if post.posted_at is not None and post.posted_at < since:
                continue
            text, _ = posting_guard.clean_posting(post.text, "text")
            matched = _matches(text, body.keywords)
            if not matched:
                continue
            out.append(
                PostOut(
                    channel=post.channel,
                    post_id=post.post_id,
                    url=f"https://t.me/{post.channel}/{post.post_id}",
                    posted_at=post.posted_at,
                    title=_title(text),
                    text=text[:MAX_TEXT],
                    matched=matched,
                    people=[
                        PersonOut(kind=p.kind, value=p.value, link=p.link)
                        for p in people.find_people(text, post.hrefs, post.channel)
                    ],
                )
            )
    out.sort(
        key=lambda p: p.posted_at or datetime.min.replace(tzinfo=UTC), reverse=True
    )
    return SearchOut(posts=out[:MAX_POSTS], problems=problems)
