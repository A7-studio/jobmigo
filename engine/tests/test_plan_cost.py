"""The plan-cost report prices a full month from the tokens seen, never from a guess."""

import uuid
from decimal import Decimal

from engine.ai.plan_cost import plan_cost_report
from engine.db import Database
from tests.test_usage_report import database, put  # noqa: F401

PRICE = {"AI_COMPARE_PRICE": "3,15", "AI_COMPARE_LABEL": "Model X"}


async def test_without_a_price_nothing_is_priced(database: Database) -> None:  # noqa: F811
    report = await plan_cost_report(database, env={})
    assert report.configured is False
    assert all(plan.full_month_usd is None for plan in report.plans)


async def test_a_full_month_is_the_allowance_times_the_average(
    database: Database,  # noqa: F811
    db_url: str,
) -> None:
    user = uuid.uuid4()
    await put(
        db_url, workflow="tailor", tokens_in=1_000_000, tokens_out=100_000, user=user
    )
    report = await plan_cost_report(database, env=PRICE)
    free = next(p for p in report.plans if p.plan == "free")
    tailor = next(w for w in free.workflows if w.workflow == "tailor")
    # One call of 1M in and 0.1M out at 3 and 15 dollars per million is 4.50 dollars.
    assert tailor.sampled is True
    assert tailor.cost_usd == Decimal("270.00")
    assert report.active_people == 1
    assert report.people[0].person == str(user)[:8]
    parse = next(w for w in free.workflows if w.workflow == "parse")
    assert parse.sampled is False
