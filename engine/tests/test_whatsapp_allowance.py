"""WhatsApp alerts are capped by plan, counted from the message log."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from engine import quota
from engine.ai.errors import PlanRequiredError, QuotaReachedError
from engine.db import Database
from engine.models import WhatsappMessage
from engine.whatsapp import allowance, contact
from tests.db import upgrade

USER = uuid.UUID("3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44")
OTHER = uuid.UUID("9a1c2d3e-4b5f-4a6b-8c7d-0e1f2a3b4c5d")


@pytest.fixture
async def database(db_url: str) -> AsyncIterator[Database]:
    await upgrade(db_url)
    db = Database(db_url)
    yield db
    await db.dispose()


async def give(database: Database, plan: str, days: int = 30) -> None:
    # Dated a moment back: this machine's clock stamps the pass, the database's stamps
    # a message, and a lag of milliseconds would put an alert before the pass.
    given = datetime.now(UTC) - timedelta(seconds=1)
    await quota.grant_pass(database, USER, quota.GrantIn(plan=plan, days=days), given)


async def test_the_free_plan_has_no_alerts(database: Database) -> None:
    assert (await allowance.usage(database, USER)).limit == 0
    with pytest.raises(PlanRequiredError):
        await allowance.reserve(database, USER)
    assert (await contact.state(database, USER)).included is False


async def test_a_week_pass_gets_ten_then_is_refused(database: Database) -> None:
    await give(database, "week", 7)
    for left in range(9, -1, -1):
        await allowance.reserve(database, USER)
        assert (await allowance.usage(database, USER)).left == left
    with pytest.raises(QuotaReachedError):
        await allowance.reserve(database, USER)
    # The refusal wrote nothing, and another person is unaffected.
    assert (await allowance.usage(database, USER)).used == 10
    assert (await allowance.usage(database, OTHER)).used == 0


async def test_a_bigger_pass_gets_more(database: Database) -> None:
    await give(database, "pro")
    assert (await allowance.usage(database, USER)).limit == 60


async def test_a_failed_send_gives_the_alert_back(database: Database) -> None:
    await give(database, "week", 7)
    kept = await allowance.reserve(database, USER)
    lost = await allowance.reserve(database, USER)
    await allowance.settle(database, kept, "wamid.1")
    await allowance.release(database, lost)
    assert (await allowance.usage(database, USER)).used == 1
    async with AsyncSession(database.engine) as session:
        rows = (await session.execute(select(WhatsappMessage))).scalars().all()
        assert [(r.kind, r.wa_message_id) for r in rows] == [("alert", "wamid.1")]


async def test_codes_and_last_period_do_not_count(database: Database) -> None:
    await give(database, "week", 7)
    long_ago = datetime.now(UTC) - timedelta(days=62)
    async with AsyncSession(database.engine) as session:
        session.add_all(
            [WhatsappMessage(user_id=USER, kind="code") for _ in range(5)]
            + [
                WhatsappMessage(user_id=USER, kind="alert", created_at=long_ago)
                for _ in range(5)
            ]
        )
        await session.commit()
    assert (await allowance.usage(database, USER)).left == 10


async def test_two_at_once_cannot_both_take_the_last_one(database: Database) -> None:
    await give(database, "week", 7)
    for _ in range(9):
        await allowance.reserve(database, USER)
    results = await asyncio.gather(
        allowance.reserve(database, USER),
        allowance.reserve(database, USER),
        return_exceptions=True,
    )
    assert sum(isinstance(r, QuotaReachedError) for r in results) == 1
    assert (await allowance.usage(database, USER)).used == 10


async def test_the_state_shows_what_is_left(database: Database) -> None:
    await give(database, "week", 7)
    await allowance.reserve(database, USER)
    out = await contact.state(database, USER)
    assert (out.included, out.alerts.used, out.alerts.limit, out.alerts.left) == (
        True,
        1,
        10,
        9,
    )
