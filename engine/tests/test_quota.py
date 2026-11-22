# ruff: noqa: E501
"""Monthly allowances: counted from the ledger, never charged for a cache hit or a failure."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from engine import quota
from engine.ai.errors import PlanRequiredError, QuotaReachedError
from engine.ai.gateway import run_task
from engine.db import Database
from tests.db import upgrade
from tests.test_ai_gateway import ENV, TASK, Fake, reply

USER = uuid.UUID("3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44")
OTHER = uuid.UUID("9a1c2d3e-4b5f-4a6b-8c7d-0e1f2a3b4c5d")
GOOD = reply('{"name": "Sam"}')


@pytest.fixture
async def database(db_url: str) -> AsyncIterator[Database]:
    await upgrade(db_url)
    db = Database(db_url)
    yield db
    await db.dispose()


async def put(
    url: str,
    user: uuid.UUID,
    n: int,
    *,
    cache_hit: bool = False,
    outcome: str = "ok",
    when: datetime | None = None,
) -> None:
    connection = await asyncpg.connect(url)
    try:
        for _ in range(n):
            await connection.execute(
                "insert into engine.usage_event (user_id, workflow, provider, model, "
                "prompt_version, tokens_in, tokens_out, cache_hit, outcome, created_at) "
                "values ($1, 'parse', 'p', 'm', 'v', 1, 1, $2, $3, $4)",
                user,
                cache_hit,
                outcome,
                when or datetime.now(UTC),
            )
    finally:
        await connection.close()


async def ask(db: Database, text: str, fake: Fake, user: uuid.UUID = USER) -> object:
    return await run_task(
        TASK, {"text": text}, user_id=user, database=db, env=ENV, provider=fake
    )


async def test_a_fresh_call_is_refused_at_the_limit_and_nothing_reaches_the_model(
    db_url: str, database: Database
) -> None:
    await put(db_url, USER, quota.PLANS["free"]["parse"])
    fake = Fake(GOOD)
    with pytest.raises(QuotaReachedError) as caught:
        await ask(database, "Sam", fake)
    assert caught.value.status == 429 and caught.value.code == "quota_reached"
    assert fake.calls == []
    # Someone else's allowance is their own.
    assert await ask(database, "Sam", Fake(GOOD), OTHER)


async def test_an_answer_already_paid_for_is_free_even_at_the_limit(
    db_url: str, database: Database
) -> None:
    first = Fake(GOOD)
    await ask(database, "Sam", first)  # paid for, and cached
    await put(db_url, USER, quota.PLANS["free"]["parse"])
    again = Fake()
    result = await ask(database, "Sam", again)
    assert result and again.calls == []


async def test_failures_cache_hits_and_last_month_do_not_count(
    db_url: str, database: Database
) -> None:
    limit = quota.PLANS["free"]["parse"]
    last_month = quota.month_start() - timedelta(days=3)
    await put(db_url, USER, limit, outcome="failed")
    await put(db_url, USER, limit, outcome="rejected")
    await put(db_url, USER, limit, cache_hit=True)
    await put(db_url, USER, limit, when=last_month)
    assert await ask(database, "Sam", Fake(GOOD))


async def test_a_paid_plan_raises_the_limit_until_it_ends(
    db_url: str, database: Database
) -> None:
    await put(db_url, USER, quota.PLANS["free"]["parse"])
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "insert into engine.entitlement (user_id, plan, until) values ($1, 'pro', $2)",
            USER,
            datetime.now(UTC) + timedelta(days=3),
        )
        assert await ask(database, "Sam", Fake(GOOD))
        await connection.execute(
            "update engine.entitlement set until = $2 where user_id = $1",
            USER,
            datetime.now(UTC) - timedelta(minutes=1),
        )
    finally:
        await connection.close()
    with pytest.raises(QuotaReachedError):  # an ended plan is the free plan again
        await ask(database, "Someone Else", Fake(GOOD))


async def test_the_report_says_used_against_the_limit_in_whole_things(
    db_url: str, database: Database
) -> None:
    await put(db_url, USER, 3)
    out = await quota.report(database, USER)
    parse = next(i for i in out.items if i.workflow == "parse")
    assert (out.plan, parse.used, parse.limit) == ("free", 3, 5)
    evaluate = next(i for i in out.items if i.workflow == "evaluate")
    assert (evaluate.limit, evaluate.limit_whole) == (10, 5)
    assert out.month == quota.month_start().strftime("%Y-%m")


def test_every_plan_limits_every_kind_of_work_and_pro_is_larger() -> None:
    assert set(quota.PLANS["free"]) == set(quota.LABELS) == set(quota.PLANS["pro"])
    for work, limit in quota.PLANS["free"].items():
        assert quota.PLANS["pro"][work] > limit


async def test_a_granted_pass_lifts_the_limits_and_extends_when_repeated(
    database: Database,
) -> None:
    from datetime import UTC, datetime, timedelta

    now = datetime(2026, 11, 15, tzinfo=UTC)
    first = await quota.grant_pass(
        database, USER, quota.GrantIn(plan="week", days=7), now=now
    )
    assert first.plan == "week" and first.until == now + timedelta(days=7)
    again = await quota.grant_pass(
        database, USER, quota.GrantIn(plan="week", days=7), now=now
    )
    assert again.until == now + timedelta(days=14)  # added to the end, not the start
    await quota.require_paid(database, USER, now=now)  # a pass allows downloads
    ended = await quota.grant_pass(database, USER, quota.GrantIn(plan="free"))
    assert ended.plan == "free" and ended.until is None
    assert (await quota.current_pass(database, USER)).plan == "free"
    with pytest.raises(PlanRequiredError):
        await quota.require_paid(database, USER)


async def test_a_pass_counts_from_the_day_it_was_given_not_the_calendar_month(
    db_url: str, database: Database
) -> None:
    from datetime import UTC, datetime, timedelta

    given = datetime(2026, 11, 28, tzinfo=UTC)
    await quota.grant_pass(
        database, USER, quota.GrantIn(plan="pro", days=90), now=given
    )
    async with AsyncSession(database.engine) as session:
        # The 1st has come, but it is the same pass period: no second allowance.
        after_the_first = datetime(2026, 12, 2, tzinfo=UTC)
        assert await quota.period_start(session, USER, after_the_first) == given
        # A 90-day pass renews every 30 days from the day it was given.
        later = given + timedelta(days=31)
        assert await quota.period_start(session, USER, later) == given + timedelta(
            days=30
        )


async def test_a_smaller_pass_never_replaces_one_that_is_still_running(
    database: Database,
) -> None:
    from datetime import UTC, datetime

    from engine.errors import ApiError

    now = datetime(2026, 11, 15, tzinfo=UTC)
    await quota.grant_pass(database, USER, quota.GrantIn(plan="pro", days=30), now=now)
    with pytest.raises(ApiError) as caught:
        await quota.grant_pass(
            database, USER, quota.GrantIn(plan="week", days=7), now=now
        )
    assert caught.value.code == "pass_running"
    # A bigger one may replace a smaller one.
    await quota.grant_pass(database, OTHER, quota.GrantIn(plan="week"), now=now)
    upgraded = await quota.grant_pass(
        database, OTHER, quota.GrantIn(plan="pro", days=30), now=now
    )
    assert upgraded.plan == "pro"


async def test_a_bought_pass_is_never_refused_and_keeps_the_days_left(
    database: Database,
) -> None:
    from datetime import UTC, datetime, timedelta

    now = datetime(2026, 11, 15, tzinfo=UTC)
    # On a 30-day pass, buying 7 days adds 7 days to it, still on pro.
    await quota.grant_pass(database, USER, quota.GrantIn(plan="pro", days=30), now=now)
    smaller = await quota.grant_pass(
        database, USER, quota.GrantIn(plan="week", days=7, paid=True), now=now
    )
    assert smaller.plan == "pro"
    assert smaller.until == now + timedelta(days=37)
    # On a 7-day pass, buying 30 days upgrades now and keeps the week's days left.
    await quota.grant_pass(database, OTHER, quota.GrantIn(plan="week", days=7), now=now)
    later = now + timedelta(days=2)
    upgraded = await quota.grant_pass(
        database, OTHER, quota.GrantIn(plan="pro", days=30, paid=True), now=later
    )
    assert upgraded.plan == "pro"
    assert upgraded.until == now + timedelta(days=37)
    async with AsyncSession(database.engine) as session:
        # The bigger allowance starts on the day of the upgrade.
        assert await quota.period_start(session, OTHER, later) == later


async def test_requests_at_the_same_time_cannot_all_use_the_last_of_the_allowance(
    db_url: str, database: Database
) -> None:
    import asyncio

    await put(db_url, USER, quota.PLANS["free"]["parse"] - 1)  # one call left
    fake = Fake(GOOD)
    results = await asyncio.gather(
        *(ask(database, f"Sam {i}", fake) for i in range(6)),
        return_exceptions=True,
    )
    refused = [r for r in results if isinstance(r, QuotaReachedError)]
    assert len(fake.calls) == 1 and len(refused) == 5


async def test_the_usage_route_speaks_camel_case_like_the_rest_of_the_engine(
    db_url: str,
) -> None:
    from fastapi import FastAPI

    from engine.config import Settings
    from engine.main import create_app
    from tests.conftest import TOKEN
    from tests.test_cv_routes import USER_A, auth, http

    await upgrade(db_url)
    app: FastAPI = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    try:
        async with http(app) as client:
            response = await client.get("/internal/usage", headers=auth(USER_A))
    finally:
        await app.state.database.dispose()
    assert response.status_code == 200
    body = response.json()
    assert body["plan"] == "free" and "until" in body
    item = body["items"][0]
    assert {"usedWhole", "limitWhole"} <= set(item)
    assert "used_whole" not in item
