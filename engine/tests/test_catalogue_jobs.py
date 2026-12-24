from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import pytest

from engine.catalogue import jobs
from engine.catalogue.jobs import Origin, is_remote, read, refresh, workable
from engine.db import Database
from engine.discovery.sources import FeedError, Posting
from tests.db import upgrade

AT = datetime(2026, 12, 22, 6, tzinfo=UTC)


def posting(**changes: Any) -> Posting:
    values: dict[str, Any] = {
        "source": "greenhouse",
        "company": "acme",
        "title": "Engineer",
        "location": "Nairobi",
        "url": "https://boards.greenhouse.io/acme/jobs/1",
        "html": "<p>Build things</p>",
    }
    return Posting(**(values | changes))


async def test_a_workable_list_becomes_postings() -> None:
    async def get(url: str) -> Any:
        assert url == (
            "https://apply.workable.com/api/v1/widget/accounts/acme?details=true"
        )
        return {
            "name": "Acme Ltd",
            "jobs": [
                {
                    "title": "Backend Engineer",
                    "url": "https://apply.workable.com/j/ABC123",
                    "city": "Berlin",
                    "country": "Germany",
                    "telecommuting": True,
                    "description": "<p>APIs</p>",
                    "published_on": "2026-12-20",
                },
                {"title": "No link", "url": "https://evil.example/j/1"},
                {"title": "", "url": "https://apply.workable.com/j/X"},
                "not a job",
            ],
        }

    found = await workable(get, "acme")
    assert len(found) == 1
    job = found[0]
    assert (job.company, job.title, job.location) == (
        "Acme Ltd",
        "Backend Engineer",
        "Berlin, Germany (remote)",
    )
    assert job.html == "<p>APIs</p>"
    assert job.posted_at is not None


async def test_a_workable_list_that_answers_badly_is_an_error() -> None:
    async def get(url: str) -> Any:
        return {"name": "x"}

    with pytest.raises(FeedError):
        await workable(get, "acme")


async def test_read_refuses_an_unknown_origin() -> None:
    async def get(url: str) -> Any:
        raise AssertionError("nothing should be fetched")

    with pytest.raises(FeedError):
        await read(Origin("smartrecruiters:acme"), get)
    with pytest.raises(FeedError):
        await read(Origin("workable:../x"), get)


@pytest.mark.parametrize(
    ("source", "location", "remote"),
    [
        ("weworkremotely", "USA", True),
        ("remoteok", None, True),
        ("greenhouse", "Remote - EMEA", True),
        ("ashby", "London (remote)", True),
        ("lever", "Anywhere", True),
        ("greenhouse", "Nairobi", False),
        ("myjobmag", "Kenya", False),
    ],
)
def test_remote_is_read_from_the_feed_or_the_place(
    source: str, location: str | None, remote: bool
) -> None:
    assert is_remote(posting(source=source, location=location)) is remote


async def rows(db_url: str, query: str, *args: object) -> list[Any]:
    connection = await asyncpg.connect(db_url)
    try:
        return [dict(r) for r in await connection.fetch(query, *args)]
    finally:
        await connection.close()


async def add_companies(db_url: str) -> None:
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "insert into engine.catalogue_company (slug, name, source, board) values "
            "('acme', 'Acme Inc', 'remoteintech', 'greenhouse:acme'), "
            "('beta', 'Beta', 'remoteintech', 'lever:beta'), "
            "('nojobs', 'No Jobs', 'remoteintech', null)"
        )
    finally:
        await connection.close()


def lists(greenhouse: list[dict[str, Any]], lever_fails: bool = False) -> Any:
    async def get(url: str) -> Any:
        if "greenhouse" in url:
            return {"jobs": greenhouse}
        if "lever" in url:
            if lever_fails:
                raise FeedError("took too long to answer")
            return [
                {
                    "text": "Mobile Engineer",
                    "hostedUrl": "https://jobs.lever.co/beta/1",
                    "categories": {"location": "Remote"},
                    "descriptionPlain": "Flutter",
                }
            ]
        if url.endswith(".rss") or url.endswith(".xml") or url.endswith("/feed/"):
            return b"<rss><channel></channel></rss>"
        if "remoteok" in url:
            return [{"legal": "notice"}]
        raise FeedError("answered with status 404", 404)

    return get


def gh(n: int, title: str = "Engineer") -> dict[str, Any]:
    return {
        "title": title,
        "absolute_url": f"https://boards.greenhouse.io/acme/jobs/{n}",
        "location": {"name": "Nairobi, Kenya"},
        "content": "&lt;p&gt;Build&lt;/p&gt;",
        "first_published": "2026-12-01T00:00:00Z",
    }


async def test_refresh_stores_jobs_and_removes_closed_ones(db_url: str) -> None:
    await upgrade(db_url)
    await add_companies(db_url)
    database = Database(db_url)
    try:
        first = await refresh(database, get=lists([gh(1), gh(2), gh(2)]), now=AT)
        assert first == {"read": 6, "failed": 0, "jobs": 3, "removed": 0}
        stored = await rows(
            db_url,
            "select url, origin, company, company_slug, remote, location "
            "from engine.catalogue_job order by url",
        )
        assert [(r["origin"], r["company"], r["remote"]) for r in stored] == [
            ("greenhouse:acme", "Acme Inc", False),
            ("greenhouse:acme", "Acme Inc", False),
            ("lever:beta", "Beta", True),
        ]
        assert stored[0]["company_slug"] == "acme"

        # Job 1 closed; job 3 opened; Lever failed, so its job stays.
        later = AT + timedelta(days=1)
        second = await refresh(
            database, get=lists([gh(2, "Senior Engineer"), gh(3)], True), now=later
        )
        assert second == {"read": 5, "failed": 1, "jobs": 2, "removed": 1}
        stored = await rows(
            db_url,
            "select url, title, first_seen_at, last_seen_at, closed_at "
            "from engine.catalogue_job order by url",
        )
        closed = {r["url"]: r["closed_at"] for r in stored if r["closed_at"]}
        assert closed == {"https://boards.greenhouse.io/acme/jobs/1": later}
        by_url = {r["url"]: r for r in stored if not r["closed_at"]}
        assert set(by_url) == {
            "https://boards.greenhouse.io/acme/jobs/2",
            "https://boards.greenhouse.io/acme/jobs/3",
            "https://jobs.lever.co/beta/1",
        }
        kept = by_url["https://boards.greenhouse.io/acme/jobs/2"]
        assert kept["title"] == "Senior Engineer"
        assert kept["first_seen_at"] == AT
        assert kept["last_seen_at"] == later

        runs = await rows(
            db_url,
            "select read, failed, jobs, removed, finished_at "
            "from engine.catalogue_refresh order by started_at",
        )
        assert [(r["read"], r["failed"]) for r in runs] == [(6, 0), (5, 1)]
        assert all(r["finished_at"] is not None for r in runs)
    finally:
        await database.dispose()


async def test_a_list_that_keeps_failing_loses_its_jobs_in_time(db_url: str) -> None:
    await upgrade(db_url)
    await add_companies(db_url)
    database = Database(db_url)
    try:
        await refresh(database, get=lists([gh(1)]), now=AT)
        much_later = AT + timedelta(days=jobs.STALE_DAYS + 1)
        await refresh(database, get=lists([gh(1)], True), now=much_later)
        stored = await rows(
            db_url, "select origin from engine.catalogue_job where closed_at is null"
        )
        assert [r["origin"] for r in stored] == ["greenhouse:acme"]
    finally:
        await database.dispose()


async def test_a_board_no_longer_listed_loses_its_jobs(db_url: str) -> None:
    await upgrade(db_url)
    await add_companies(db_url)
    database = Database(db_url)
    try:
        await refresh(database, get=lists([gh(1)]), now=AT)
        connection = await asyncpg.connect(db_url)
        try:
            await connection.execute(
                "update engine.catalogue_company set board = null where slug = 'beta'"
            )
        finally:
            await connection.close()
        await refresh(database, get=lists([gh(1)]), now=AT + timedelta(days=1))
        stored = await rows(
            db_url, "select origin from engine.catalogue_job where closed_at is null"
        )
        assert [r["origin"] for r in stored] == ["greenhouse:acme"]
    finally:
        await database.dispose()


async def test_a_closed_job_opens_again_if_seen_and_is_forgotten_later(
    db_url: str,
) -> None:
    await upgrade(db_url)
    await add_companies(db_url)
    database = Database(db_url)
    url = "https://boards.greenhouse.io/acme/jobs/1"
    try:
        await refresh(database, get=lists([gh(1)]), now=AT)
        found = await rows(db_url, "select key from engine.catalogue_job")
        assert jobs.job_key(url) in {r["key"] for r in found}
        assert len(jobs.job_key(url)) == 12

        await refresh(database, get=lists([]), now=AT + timedelta(days=1))
        await refresh(database, get=lists([gh(1)]), now=AT + timedelta(days=2))
        back = await rows(
            db_url,
            "select closed_at from engine.catalogue_job where url = $1",
            url,
        )
        assert back == [{"closed_at": None}]

        await refresh(database, get=lists([]), now=AT + timedelta(days=3))
        gone_at = AT + timedelta(days=3 + jobs.FORGET_CLOSED_DAYS + 1)
        await refresh(database, get=lists([]), now=gone_at)
        left = await rows(
            db_url, "select url from engine.catalogue_job where url = $1", url
        )
        assert left == []
    finally:
        await database.dispose()


async def test_a_refresh_is_due_once_a_day(db_url: str) -> None:
    await upgrade(db_url)
    database = Database(db_url)
    try:
        assert await jobs.is_due(database, AT)
        await refresh(database, get=lists([]), now=AT)
        assert not await jobs.is_due(database, AT + timedelta(hours=10))
        assert await jobs.is_due(database, AT + timedelta(hours=21))
    finally:
        await database.dispose()
