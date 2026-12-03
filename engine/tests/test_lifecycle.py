"""The per-person summary behind the lifecycle emails."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from engine import lifecycle
from engine.db import Database
from engine.models import DiscoveryMatch, DiscoveryRun, Entitlement, Track
from tests.db import upgrade

USER = uuid.UUID("3f1c2d3e-4b5f-4a6b-8c7d-0e1f2a3b4c5d")
NOW = datetime(2026, 11, 19, 6, tzinfo=UTC)


@pytest.fixture
async def database(db_url: str) -> AsyncIterator[Database]:
    await upgrade(db_url)
    db = Database(db_url)
    yield db
    await db.dispose()


async def seed(db: Database, *matches: tuple[str, int, str, timedelta]) -> None:
    track, run = uuid.uuid4(), uuid.uuid4()
    async with AsyncSession(db.engine) as s, s.begin():
        s.add(Track(id=track, user_id=USER, name="Flutter"))
        s.add(DiscoveryRun(id=run, user_id=USER, trigger="schedule"))
        await s.flush()
        for i, (title, score, state, age) in enumerate(matches):
            s.add(
                DiscoveryMatch(
                    user_id=USER,
                    track_id=track,
                    run_id=run,
                    source="lever",
                    dedupe_key=f"k{i}",
                    company="Acme",
                    title=title,
                    url=f"https://x/{i}",
                    description="d",
                    state=state,
                    score=score,
                    found_at=NOW - age,
                )
            )


async def test_counts_only_new_matches_from_the_last_day_best_first(
    database: Database,
) -> None:
    await seed(
        database,
        ("A", 60, "new", timedelta(hours=2)),
        ("B", 90, "new", timedelta(hours=3)),
        ("C", 70, "new", timedelta(hours=4)),
        ("D", 80, "new", timedelta(hours=5)),
        ("Old", 99, "new", timedelta(days=2)),
        ("Kept", 99, "kept", timedelta(hours=1)),
    )
    out = await lifecycle.summary(database, USER, now=NOW)
    assert out.new_matches == 4
    assert [m.title for m in out.top] == ["B", "D", "C"]
    assert out.plan is None and out.until is None


async def test_an_ended_pass_is_still_reported(database: Database) -> None:
    ended = NOW - timedelta(days=8)
    async with AsyncSession(database.engine) as s, s.begin():
        s.add(Entitlement(user_id=USER, plan="week", until=ended))
    out = await lifecycle.summary(database, USER, now=NOW)
    assert out.plan == "week" and out.until == ended
    assert out.model_dump(by_alias=True)["newMatches"] == 0


async def test_top_matches_carry_what_the_email_shows(database: Database) -> None:
    await seed(database, ("A", 88, "new", timedelta(hours=2)))
    async with AsyncSession(database.engine) as s, s.begin():
        row = (await s.execute(select(DiscoveryMatch))).scalars().one()
        row.location = "Nairobi"
        row.salary = "KES 300k"
        row.posted_at = NOW - timedelta(days=2)
        row.reasons = ["Flutter and payments match", "Remote friendly"]
    top = (
        (await lifecycle.summary(database, USER, now=NOW))
        .top[0]
        .model_dump(by_alias=True)
    )
    assert top["location"] == "Nairobi" and top["salary"] == "KES 300k"
    assert top["reason"] == "Flutter and payments match"
    assert top["postedAt"] == NOW - timedelta(days=2)
