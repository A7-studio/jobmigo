"""The WhatsApp alert after the daily search: only what is new, only when allowed."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from engine import quota
from engine.db import Database
from engine.discovery import scheduler, service
from engine.errors import ApiError
from engine.models import (
    DiscoveryMatch,
    DiscoveryRun,
    Track,
    WhatsappContact,
    WhatsappMessage,
)
from engine.whatsapp import allowance, digest
from tests.db import upgrade

USER = uuid.UUID("3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44")
PHONE = "+254712345678"


class FakeAlerts:
    def __init__(self) -> None:
        self.sent: list[tuple[str, int, str]] = []
        self.fail = False

    async def send_alert(self, phone: str, count: int, top: str) -> str | None:
        if self.fail:
            raise ApiError(502, "whatsapp_unavailable", "down")
        self.sent.append((phone, count, top))
        return f"wamid.{len(self.sent)}"


@pytest.fixture
async def database(db_url: str) -> AsyncIterator[Database]:
    await upgrade(db_url)
    db = Database(db_url)
    await quota.grant_pass(db, USER, quota.GrantIn(plan="week", days=7))
    yield db
    await db.dispose()


@pytest.fixture
def alerts() -> FakeAlerts:
    return FakeAlerts()


@pytest.fixture
def now() -> datetime:
    return datetime.now(UTC)


async def confirmed(
    database: Database, now: datetime, status: str = "verified"
) -> None:
    async with AsyncSession(database.engine) as session:
        session.add(
            WhatsappContact(
                user_id=USER,
                phone=PHONE,
                status=status,
                verified_at=now - timedelta(days=1),
            )
        )
        await session.commit()


async def matches(
    database: Database,
    now: datetime,
    *rows: tuple[str, str, int, datetime | None, str],
) -> None:
    """(title, company, score, found_at, state); found_at None means just now."""
    async with AsyncSession(database.engine) as session, session.begin():
        track = Track(user_id=USER, name=f"Mobile {uuid.uuid4().hex[:6]}")
        run = DiscoveryRun(user_id=USER, trigger="schedule")
        session.add_all([track, run])
        await session.flush()
        for n, (title, company, score, found, state) in enumerate(rows):
            session.add(
                DiscoveryMatch(
                    user_id=USER,
                    track_id=track.id,
                    run_id=run.id,
                    source="remotive",
                    dedupe_key=f"{uuid.uuid4().hex}{n}",
                    company=company,
                    title=title,
                    url=f"https://example.test/{n}",
                    description="d",
                    score=score,
                    state=state,
                    found_at=found or now,
                )
            )


async def test_a_new_match_is_sent_with_the_count_and_the_best_one(
    database: Database, alerts: FakeAlerts, now: datetime
) -> None:
    await confirmed(database, now)
    await matches(
        database,
        now,
        ("Flutter Engineer", "Acme", 70, None, "new"),
        ("Senior Payments Engineer", "Pesa Ltd", 90, None, "new"),
    )
    assert await digest.send_digest(database, alerts, USER, now) is True
    assert alerts.sent == [(PHONE, 2, "Senior Payments Engineer at Pesa Ltd")]
    assert (await allowance.usage(database, USER)).used == 1


async def test_nothing_is_sent_twice(
    database: Database, alerts: FakeAlerts, now: datetime
) -> None:
    await confirmed(database, now)
    await matches(database, now, ("Dev", "Acme", 80, now - timedelta(minutes=1), "new"))
    assert await digest.send_digest(database, alerts, USER, now) is True
    assert await digest.send_digest(database, alerts, USER, now) is False
    assert len(alerts.sent) == 1
    # A match found after that alert goes out in the next one.
    await matches(database, now, ("Dev 2", "Beta", 60, now + timedelta(hours=1), "new"))
    later = now + timedelta(days=1)
    assert await digest.send_digest(database, alerts, USER, later) is True
    assert alerts.sent[-1][1:] == (1, "Dev 2 at Beta")


async def test_old_skipped_and_filtered_matches_do_not_count(
    database: Database, alerts: FakeAlerts, now: datetime
) -> None:
    await confirmed(database, now)
    await matches(
        database,
        now,
        ("Old", "A", 90, now - timedelta(days=5), "new"),
        ("Skipped", "B", 90, None, "skipped"),
        ("Filtered", "C", 90, None, "filtered"),
    )
    assert await digest.send_digest(database, alerts, USER, now) is False
    assert alerts.sent == []
    assert (await allowance.usage(database, USER)).used == 0


@pytest.mark.parametrize("status", ["pending", "stopped"])
async def test_only_a_confirmed_active_number_is_messaged(
    database: Database, alerts: FakeAlerts, now: datetime, status: str
) -> None:
    await confirmed(database, now, status)
    await matches(database, now, ("Dev", "Acme", 80, None, "new"))
    assert await digest.send_digest(database, alerts, USER, now) is False
    assert alerts.sent == []


async def test_no_number_and_no_pass_mean_no_message(
    database: Database, alerts: FakeAlerts, now: datetime
) -> None:
    await matches(database, now, ("Dev", "Acme", 80, None, "new"))
    assert await digest.send_digest(database, alerts, USER, now) is False
    other = uuid.uuid4()
    async with AsyncSession(database.engine) as session:
        session.add(
            WhatsappContact(
                user_id=other, phone="+254700000001", status="verified", verified_at=now
            )
        )
        await session.commit()
    assert await digest.send_digest(database, alerts, other, now) is False


async def test_a_used_up_allowance_stops_the_alerts(
    database: Database, alerts: FakeAlerts, now: datetime
) -> None:
    await confirmed(database, now)
    await matches(database, now, ("Dev", "Acme", 80, None, "new"))
    for _ in range(10):
        await allowance.reserve(database, USER)
    assert await digest.send_digest(database, alerts, USER, now) is False
    assert alerts.sent == []


async def test_a_failed_send_costs_nothing_and_is_retried_next_time(
    database: Database, alerts: FakeAlerts, now: datetime
) -> None:
    await confirmed(database, now)
    await matches(database, now, ("Dev", "Acme", 80, None, "new"))
    alerts.fail = True
    assert await digest.send_digest(database, alerts, USER, now) is False
    assert (await allowance.usage(database, USER)).used == 0
    alerts.fail = False
    assert await digest.send_digest(database, alerts, USER, now) is True
    assert alerts.sent[0][1] == 1


def test_template_values_are_one_tidy_line() -> None:
    assert (
        digest.one_line("Senior\n\tEngineer   at   Acme") == "Senior Engineer at Acme"
    )
    long = digest.one_line("x" * 200)
    assert len(long) == 80 and long.endswith("…")


async def test_the_daily_tick_sends_the_alert_after_the_search(
    database: Database,
    alerts: FakeAlerts,
    now: datetime,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await confirmed(database, now)
    await matches(database, now, ("Dev", "Acme", 80, None, "new"))

    async def fake_run(**_: object) -> None:
        return None

    monkeypatch.setattr(service, "run_discovery", fake_run)
    # The run made by matches() counts as today's; backdate it so the search is due.
    async with AsyncSession(database.engine) as session, session.begin():
        await session.execute(
            update(DiscoveryRun).values(started_at=now - timedelta(days=2))
        )
    far = now.replace(hour=12)
    started = await scheduler.tick(database, now=far, alert_sender=alerts)
    assert started == 1
    assert len(alerts.sent) == 1
    # The log holds the alert, not the number or the text.
    async with AsyncSession(database.engine) as session:
        kinds = (await session.execute(select(WhatsappMessage.kind))).scalars().all()
    assert kinds == ["alert"]
