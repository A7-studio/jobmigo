"""The shared job catalogue: every open job from the stored boards and the open feeds.

Run once a day by the scheduler, or by hand: `python -m engine.catalogue.jobs`.

1. Reads the public job list of every company board found by `catalogue.companies`
   (Greenhouse, Lever, Ashby, Workable) and the feeds that need no search words
   (Remote OK, We Work Remotely, MyJobMag, Career Point Kenya).
2. Keeps one row per job page: title, company, place, remote or not, salary if given,
   posted date, description and the link where people apply.
3. Marks a job closed once the list it came from answers without it. A list that fails
   keeps its jobs, but no job stays open more than `STALE_DAYS` after it was last seen.
   A closed job's public page says so for `FORGET_CLOSED_DAYS`, then the job is gone.

Every read goes through the same guarded getter as the personal searches: a timeout,
a size cap, no redirects. Nothing here holds a user id, and nothing reads LinkedIn or
Indeed.
"""

import argparse
import asyncio
import hashlib
import sys
from collections.abc import Awaitable, Callable, Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from sqlalchemy import CursorResult, delete, select, update
from sqlalchemy import true as sa_true
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.discovery import sources
from engine.discovery.sources import FeedError, Posting
from engine.models import CatalogueCompany, CatalogueJob, CatalogueRefresh

Getter = Callable[[str], Awaitable[Any]]

# The feeds that give their newest jobs without search words.
FEEDS = ("remoteok", "weworkremotely", "myjobmag", "careerpoint")
# Feeds whose every job is remote.
REMOTE_FEEDS = frozenset({"remoteok", "weworkremotely"})
REMOTE_WORDS = ("remote", "anywhere", "worldwide", "work from home")
AT_ONCE = 6
STALE_DAYS = 7
# How long a closed job's page still says it has closed before it is gone.
FORGET_CLOSED_DAYS = 30
MAX_DESCRIPTION = 100_000
# A refresh started this recently counts as today's.
EVERY = timedelta(hours=20)


@dataclass(frozen=True)
class Origin:
    """One list to read: a company board or a feed."""

    key: str
    company_slug: str | None = None
    company_name: str | None = None


async def workable(get: Getter, token: str) -> list[Posting]:
    """A Workable account's public job list, with descriptions."""
    data = await get(
        f"https://apply.workable.com/api/v1/widget/accounts/{token}?details=true"
    )
    jobs = data.get("jobs") if isinstance(data, dict) else None
    if not isinstance(jobs, list):
        raise FeedError("answered badly")
    name = sources._text(data.get("name")) or token
    out: list[Posting] = []
    for j in jobs:
        if not isinstance(j, dict):
            continue
        url = sources._text(j.get("url")) or sources._text(j.get("shortlink"))
        title = sources._text(j.get("title"))
        if not (url.startswith("https://apply.workable.com/") and title):
            continue
        place = ", ".join(
            p
            for p in (sources._text(j.get("city")), sources._text(j.get("country")))
            if p
        )
        if j.get("telecommuting") and "remote" not in place.casefold():
            place = f"{place} (remote)" if place else "Remote"
        out.append(
            Posting(
                "workable",
                name,
                title,
                place or None,
                url,
                sources._text(j.get("description")) or title,
                sources._when(j.get("published_on"))
                or sources._when(j.get("created_at")),
            )
        )
    return out


async def read(origin: Origin, get: Getter) -> list[Posting]:
    """Every posting one origin gives. Raises `FeedError` when it cannot be read."""
    if origin.key in sources.FEEDS:
        return await sources.FEEDS[origin.key](get, ())
    kind, _, token = origin.key.partition(":")
    if kind == "workable" and sources._TOKEN.fullmatch(token):
        return await workable(get, token.lower())
    parsed = sources.parse_board(origin.key)
    if parsed is None:
        raise FeedError("is not a list we can read")
    return await sources.BOARDS[parsed[0]](get, parsed[1])


def is_remote(posting: Posting) -> bool:
    if posting.source in REMOTE_FEEDS:
        return True
    place = (posting.location or "").casefold()
    return any(word in place for word in REMOTE_WORDS)


def _row(posting: Posting, origin: Origin, at: datetime) -> dict[str, Any] | None:
    url = posting.url.strip()
    title = posting.title.strip()
    if not (url.startswith("https://") and title):
        return None
    company = posting.company.strip()
    # A board names its company by token; the company list has its real name.
    if origin.company_name and (
        not company or company.lower() == origin.key.split(":")[-1]
    ):
        company = origin.company_name
    return {
        "url": url,
        "key": job_key(url),
        "origin": origin.key,
        "source": posting.source,
        "company": company or "Unknown",
        "company_slug": origin.company_slug,
        "title": title,
        "location": (posting.location or "").strip() or None,
        "remote": is_remote(posting),
        "salary": posting.salary,
        "posted_at": posting.posted_at,
        "description": posting.html[:MAX_DESCRIPTION],
        "markup": posting.markup,
        "first_seen_at": at,
        "last_seen_at": at,
    }


async def origins(session: AsyncSession) -> list[Origin]:
    """The feeds, then every company board, one origin per board."""
    rows = (
        await session.execute(
            select(CatalogueCompany.board, CatalogueCompany.slug, CatalogueCompany.name)
            .where(CatalogueCompany.board.is_not(None))
            .order_by(CatalogueCompany.slug)
        )
    ).all()
    seen: dict[str, Origin] = {name: Origin(name) for name in FEEDS}
    for board, slug, name in rows:
        if board and board not in seen:
            seen[board] = Origin(board, slug, name)
    return list(seen.values())


async def _read_all(
    work: Sequence[Origin], get: Getter
) -> list[tuple[Origin, list[Posting] | None]]:
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(origin: Origin) -> tuple[Origin, list[Posting] | None]:
        async with gate:
            try:
                return origin, await read(origin, get)
            except Exception:  # a failed list keeps its jobs; the run goes on
                return origin, None

    return list(await asyncio.gather(*(one(origin) for origin in work)))


def job_key(url: str) -> str:
    """A job's short id in public addresses: the start of its url's MD5."""
    return hashlib.md5(url.encode(), usedforsecurity=False).hexdigest()[:12]


async def _close(session: AsyncSession, at: datetime, where: Any) -> int:
    """Mark the open jobs that match as closed now; how many were."""
    done = await session.execute(
        update(CatalogueJob)
        .where(where, CatalogueJob.closed_at.is_(None))
        .values(closed_at=at)
    )
    return cast(CursorResult[Any], done).rowcount or 0


async def refresh(
    database: Database,
    *,
    get: Getter = sources.http_get,
    now: datetime | None = None,
) -> dict[str, int]:
    """Read every origin into the catalogue and remove the jobs that have closed."""
    at = now or datetime.now(UTC)
    async with AsyncSession(database.engine) as session:
        run = CatalogueRefresh(started_at=at)
        session.add(run)
        await session.flush()
        run_id = run.id
        work = await origins(session)
        await session.commit()

    results = await _read_all(work, get)
    stored: set[str] = set()
    read_ok = failed = removed = 0
    async with AsyncSession(database.engine) as session:
        for origin, postings in results:
            if postings is None:
                failed += 1
                continue
            read_ok += 1
            urls: list[str] = []
            for posting in postings:
                row = _row(posting, origin, at)
                # The same page from two lists is one job: the first list keeps it.
                if row is None or row["url"] in stored:
                    continue
                stored.add(row["url"])
                urls.append(row["url"])
                # Seen again: a job marked closed by mistake opens again.
                statement = insert(CatalogueJob).values(**row, closed_at=None)
                await session.execute(
                    statement.on_conflict_do_update(
                        index_elements=["url"],
                        set_={
                            k: v
                            for k, v in {**row, "closed_at": None}.items()
                            if k not in ("url", "first_seen_at")
                        },
                    )
                )
            # Closed: this list answered and no longer holds them.
            removed += await _close(
                session,
                at,
                (CatalogueJob.origin == origin.key)
                & (CatalogueJob.url.not_in(urls) if urls else sa_true()),
            )
        # Lists that are no longer read, and jobs not seen for too long.
        keys = [origin.key for origin in work]
        removed += await _close(
            session,
            at,
            CatalogueJob.origin.not_in(keys)
            | (CatalogueJob.last_seen_at < at - timedelta(days=STALE_DAYS)),
        )
        # A closed job's page says so for a while, then the job is forgotten.
        await session.execute(
            delete(CatalogueJob).where(
                CatalogueJob.closed_at < at - timedelta(days=FORGET_CLOSED_DAYS)
            )
        )
        summary = {
            "read": read_ok,
            "failed": failed,
            "jobs": len(stored),
            "removed": removed,
        }
        await session.execute(
            update(CatalogueRefresh)
            .where(CatalogueRefresh.id == run_id)
            .values(finished_at=datetime.now(UTC), **summary)
        )
        await session.commit()
    return summary


async def is_due(database: Database, now: datetime) -> bool:
    """Whether no refresh has started in the last `EVERY`."""
    async with AsyncSession(database.engine) as session:
        last = await session.scalar(
            select(CatalogueRefresh.started_at)
            .order_by(CatalogueRefresh.started_at.desc())
            .limit(1)
        )
    return last is None or last < now - EVERY


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.parse_args(list(argv) if argv is not None else None)

    from engine.config import load_settings

    database = Database(load_settings().database_url)

    async def go() -> dict[str, int]:
        try:
            return await refresh(database)
        finally:
            await database.dispose()

    summary = asyncio.run(go())
    print(" ".join(f"{k}={v}" for k, v in summary.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
