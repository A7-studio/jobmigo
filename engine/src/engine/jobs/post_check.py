"""Does a saved job's link still open its job post?

A CV is only worth downloading for a post that is there. Three answers:

* `open`: the page names the job, or marks itself up as a job post;
* `gone`: the site says there is no such page, or the page says the job has closed;
* `unsure`: we were not allowed to look, could not reach it, or did not recognise it.
  Then only the person can tell, and their word is needed before a download.

A job with no link has nothing to check. Nor has one already applied to: posts close
after that, and the person may still want the CV they sent. Nothing here logs the
address or any text.
"""

import re
import time
import uuid
from typing import Any, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.cv.service import not_found
from engine.db import Database
from engine.errors import ApiError
from engine.jobs import fetch
from engine.jobs.service import _id, _within_rate_limit
from engine.models import Job

PostStatus = Literal["open", "gone", "unsure", "none"]
Seen = Literal["open", "gone", "unsure"]

# How long an answer is kept, in seconds. A post that is gone is looked at again soon,
# so "Check again" means it; two documents saved at once still share one look.
KEEP: dict[Seen, float] = {"open": 600, "gone": 20, "unsure": 300}
MAX_KEPT = 2000
# A page says it has closed near its top. Further down it may speak of other jobs.
TOP_CHARS = 5000

_CLOSED = re.compile(
    r"no longer (?:accepting|taking) applications"
    r"|(?:job|position|role|vacancy|posting|opening|listing)"
    r"(?: (?:that )?you(?: are|'re|\u2019re) looking for)?"
    r" (?:is|has been|was|has) (?:now |already )?"
    r"(?:no longer (?:available|open|active|exists?)|filled|closed|expired|removed)"
    r"|(?:job|position|vacancy|posting|page) (?:was )?not found",
    re.IGNORECASE,
)
# "Once the position has been filled we will..." is said by posts that are open.
_CONDITION = re.compile(
    r"\b(?:if|once|when|until|after|unless|before)\b[^.!?\n]*$", re.I
)
_BRACKETS = re.compile(r"\([^)]*\)|\[[^\]]*\]")
_NOT_WORD = re.compile(r"[\W_]+")


class PostOut(BaseModel):
    status: PostStatus
    url: str | None = None


_kept: dict[str, tuple[float, Seen]] = {}


def _plain(text: str) -> str:
    return f" {_NOT_WORD.sub(' ', text.casefold()).strip()} "


def _says_closed(page: fetch.Page) -> bool:
    top = f"{page.title or ''}\n{page.text[:TOP_CHARS]}"
    return any(
        _CONDITION.search(top[max(0, m.start() - 80) : m.start()]) is None
        for m in _CLOSED.finditer(top)
    )


def _sent_up(url: str, final_url: str) -> bool:
    """True when the link now leads to a page above it, such as the list of all jobs."""
    asked = urlsplit(url).path.rstrip("/")
    got = urlsplit(final_url).path.rstrip("/")
    return got != asked and (got == "" or asked.startswith(f"{got}/"))


def read_page(page: fetch.Page, *, url: str, title: str) -> Seen:
    """What a page that did open says about the job."""
    if _says_closed(page):
        return "gone"
    if _sent_up(url, page.final_url):
        return "unsure"
    name = _plain(_BRACKETS.sub(" ", title))
    if name.strip() and name in _plain(f"{page.title or ''} {page.text}"):
        return "open"
    if re.search(r'"@type"\s*:\s*"JobPosting"', page.markup):
        return "open"
    return "unsure"


async def look(user_id: uuid.UUID, url: str, title: str, fetcher: Any = None) -> Seen:
    """Read the page, or use what it said a moment ago."""
    now = time.monotonic()
    known = _kept.get(url)
    if known is not None and now - known[0] < KEEP[known[1]]:
        return known[1]
    if not _within_rate_limit(user_id, now):
        return "unsure"
    found: Seen
    try:
        page = await (fetcher or fetch.fetch_page)(url)
        found = read_page(page, url=url, title=title)
    except fetch.PageGoneError:
        found = "gone"
    except ApiError:
        found = "unsure"
    if len(_kept) >= MAX_KEPT:
        _kept.clear()
    _kept[url] = (now, found)
    return found


async def check_post(
    *, user_id: uuid.UUID, job_id: str, database: Database, fetcher: Any = None
) -> PostOut:
    jid = _id(job_id)
    async with AsyncSession(database.engine) as session:
        row = (
            await session.execute(
                select(Job.source_url, Job.title, Job.stage).where(
                    Job.id == jid, Job.user_id == user_id
                )
            )
        ).one_or_none()
    if row is None:
        raise not_found()
    url, title, stage = row
    if not url or stage not in ("saved", "preparing"):
        return PostOut(status="none", url=url)
    return PostOut(status=await look(user_id, url, title, fetcher), url=url)


async def require_post(
    *,
    user_id: uuid.UUID,
    job_id: str,
    seen: bool,
    database: Database,
    fetcher: Any = None,
) -> None:
    """Refuse a download unless the post is there. `seen`: the person saw it open."""
    post = await check_post(
        user_id=user_id, job_id=job_id, database=database, fetcher=fetcher
    )
    if post.status == "gone":
        raise ApiError(409, "post_gone", "This job post is no longer there.")
    if post.status == "unsure" and not seen:
        raise ApiError(409, "post_unsure", "Open the job post first.")
