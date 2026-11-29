# ruff: noqa: E501
"""Monthly allowances: counted from the ledger, never charged for a cache hit or a failure."""

import itertools
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from engine import autofill, quota
from engine.ai.errors import PlanRequiredError, QuotaReachedError
from engine.ai.gateway import run_task
from engine.cv import service as cv_service
from engine.db import Database
from engine.models import Entitlement
from engine.research import hunter
from engine.whatsapp import allowance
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
    assert (evaluate.limit, evaluate.limit_whole) == (4, 2)
    assert out.month == quota.month_start().strftime("%Y-%m")


def test_every_plan_limits_every_kind_of_work_and_pro_is_larger() -> None:
    assert set(quota.PLAN_ORDER) == set(quota.PLANS)
    assert set(quota.DAY_VALUE) == set(quota.PLANS) - {"free"}
    for limits in quota.PLANS.values():
        assert set(limits) == set(quota.LABELS)
    for work, limit in quota.PLANS["free"].items():
        assert quota.PLANS["pro"][work] > limit
    # Each Kenya plan gives at least as much as the one below it.
    kenya = ["free", "starter", "plus", "ke_pro"]
    for smaller, bigger in itertools.pairwise(kenya):
        for work, limit in quota.PLANS[smaller].items():
            assert quota.PLANS[bigger][work] >= limit


def test_every_list_of_plans_knows_every_plan() -> None:
    plans = set(quota.PLANS)
    for per_plan in (
        autofill.FILLS,
        allowance.ALERTS,
        cv_service.CV_FILES_BY_PLAN,
        hunter.PER_PERSON,
    ):
        assert set(per_plan) == plans


async def test_work_a_plan_does_not_include_asks_for_a_pass(
    database: Database,
) -> None:
    with pytest.raises(PlanRequiredError):
        await quota.check(database, USER, "research")
    with pytest.raises(PlanRequiredError):
        await quota.check(database, USER, "outreach")
    await quota.grant_pass(database, USER, quota.GrantIn(plan="starter"))
    await quota.check(database, USER, "outreach")
    with pytest.raises(PlanRequiredError):
        await quota.check(database, USER, "research")


@pytest.mark.parametrize("plan", ["starter", "plus", "ke_pro"])
async def test_a_kenya_plan_can_be_held_and_allows_downloads(
    database: Database, plan: str
) -> None:
    now = datetime(2026, 11, 15, tzinfo=UTC)
    given = await quota.grant_pass(
        database,
        USER,
        quota.GrantIn.model_validate({"plan": plan, "days": 30, "paid": True}),
        now=now,
    )
    assert (given.plan, given.until) == (plan, now + timedelta(days=30))
    await quota.require_paid(database, USER, now=now)


async def test_an_upgrade_starts_now_and_turns_days_left_into_their_price(
    database: Database,
) -> None:
    now = datetime(2026, 11, 15, tzinfo=UTC)
    await quota.grant_pass(
        database, USER, quota.GrantIn(plan="starter", days=30, paid=True), now=now
    )
    later = now + timedelta(days=15)
    upgraded = await quota.grant_pass(
        database, USER, quota.GrantIn(plan="plus", days=30, paid=True), now=later
    )
    # 15 days of Starter are worth 15 x 149/349 days of Plus, never 15.
    left = 15 * 149 / 349
    assert upgraded.plan == "plus" and upgraded.until is not None
    assert (upgraded.until - later).total_seconds() == pytest.approx(
        (30 + left) * 86_400, abs=1
    )
    async with AsyncSession(database.engine) as session:
        assert await quota.period_start(session, USER, later) == later


async def test_a_cheap_pass_paid_over_a_big_one_buys_only_its_price(
    database: Database,
) -> None:
    now = datetime(2026, 11, 15, tzinfo=UTC)
    await quota.grant_pass(
        database, USER, quota.GrantIn(plan="ke_pro", days=30, paid=True), now=now
    )
    after = await quota.grant_pass(
        database, USER, quota.GrantIn(plan="starter", days=30, paid=True), now=now
    )
    assert after.plan == "ke_pro" and after.until is not None
    assert (after.until - now).total_seconds() == pytest.approx(
        (30 + 30 * 149 / 699) * 86_400, abs=1
    )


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
    # On a 30-day pass, paying for 7 days adds their price in pro days.
    await quota.grant_pass(database, USER, quota.GrantIn(plan="pro", days=30), now=now)
    smaller = await quota.grant_pass(
        database, USER, quota.GrantIn(plan="week", days=7, paid=True), now=now
    )
    assert smaller.plan == "pro" and smaller.until is not None
    # The 7-day plan sells its day dearer, yet 7 days never become more than 7.
    assert (smaller.until - now).total_seconds() == pytest.approx(37 * 86_400, abs=1)
    # On a 7-day pass, buying 30 days upgrades now and keeps the week's days' price.
    await quota.grant_pass(database, OTHER, quota.GrantIn(plan="week", days=7), now=now)
    later = now + timedelta(days=2)
    upgraded = await quota.grant_pass(
        database, OTHER, quota.GrantIn(plan="pro", days=30, paid=True), now=later
    )
    assert upgraded.plan == "pro"
    assert upgraded.until is not None
    assert (upgraded.until - later).total_seconds() == pytest.approx(35 * 86_400, abs=1)
    async with AsyncSession(database.engine) as session:
        # The bigger allowance starts on the day of the upgrade.
        assert await quota.period_start(session, OTHER, later) == later


async def test_two_first_payments_at_once_are_both_given(database: Database) -> None:
    import asyncio

    now = datetime(2026, 11, 15, tzinfo=UTC)
    paid = quota.GrantIn(plan="starter", days=30, paid=True)
    # Without a lock this fails on most pairs; several pairs make a miss unlikely.
    for _ in range(10):
        user = uuid.uuid4()
        await asyncio.gather(
            quota.grant_pass(database, user, paid, now),
            quota.grant_pass(database, user, paid, now),
        )
        async with AsyncSession(database.engine) as session:
            row = await session.get(Entitlement, user)
        assert row is not None
        assert row.until == now + timedelta(days=60)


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


async def _period(database: Database, moment: datetime) -> datetime:
    async with AsyncSession(database.engine) as session:
        return await quota.period_start(session, USER, moment)


async def _renews(database: Database, moment: datetime) -> datetime | None:
    async with AsyncSession(database.engine) as session:
        return await quota.renews_at(session, USER, moment)


async def _buy(database: Database, plan: str, days: int, moment: datetime) -> None:
    grant = quota.GrantIn.model_validate({"plan": plan, "days": days, "paid": True})
    await quota.grant_pass(database, USER, grant, now=moment)


async def test_paying_again_never_takes_an_allowance_away(
    database: Database,
) -> None:
    now = datetime(2026, 11, 15, tzinfo=UTC)
    await _buy(database, "starter", 30, now)
    await quota.grant_pass(
        database, USER, quota.GrantIn(plan="starter", days=7), now=now
    )
    day_36 = now + timedelta(days=36)
    # The odd days after day 30 have their own allowance, and paying leaves it there.
    assert await _period(database, day_36) == now + timedelta(days=30)
    await _buy(database, "starter", 30, day_36)
    assert await _period(database, day_36) == now + timedelta(days=30)
    assert await _renews(database, day_36) == now + timedelta(days=60)


async def test_free_days_never_multiply_into_a_bigger_plan(database: Database) -> None:
    now = datetime(2026, 11, 15, tzinfo=UTC)
    # Ten rewards of 7 days each on the 7-day plan, all free.
    for _ in range(10):
        await quota.grant_pass(
            database, USER, quota.GrantIn(plan="week", days=7), now=now
        )
    await _buy(database, "ke_pro", 30, now)
    held = await quota.current_pass(database, USER)
    async with AsyncSession(database.engine) as session:
        row = await session.get(Entitlement, USER)
    assert row is not None and row.until is not None and held.plan == "ke_pro"
    assert row.until - now == timedelta(days=100)
    # 100 days are four allowances, the last for the 10 days over.
    assert await _period(database, now + timedelta(days=99)) == now + timedelta(days=90)


async def test_the_next_allowance_date_is_told_only_when_there_is_one(
    database: Database,
) -> None:
    now = datetime(2026, 11, 15, tzinfo=UTC)
    # Free: the 1st of next month, across a year end too.
    assert await _renews(database, now) == datetime(2026, 12, 1, tzinfo=UTC)
    december = datetime(2026, 12, 31, 12, tzinfo=UTC)
    assert await _renews(database, december) == datetime(2027, 1, 1, tzinfo=UTC)
    await _buy(database, "pro", 90, now)
    assert await _renews(database, now) == now + timedelta(days=30)
    assert await _renews(database, now + timedelta(days=61)) is None
    await quota.grant_pass(database, USER, quota.GrantIn(plan="free"))
    await _buy(database, "week", 7, now)
    await _buy(database, "week", 7, now)  # more days, no second allowance
    assert await _renews(database, now) is None
