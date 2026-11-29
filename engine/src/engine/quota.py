"""Monthly allowances for model work, by plan.

The usage ledger already records every model answer per person, so the allowance is read
from it rather than counted twice: this month's answers that really reached the model
(not a cache hit, and not a failed or rejected one) against the plan's limit for that
kind of work. A person is never charged for something that failed. The check runs in the
gateway, after the cache has been tried, so an answer already paid for is always free.
Limits are in model calls: one fit check is two, a CV and letter two or three.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.errors import PlanRequiredError, QuotaReachedError
from engine.db import Database
from engine.errors import ApiError
from engine.models import Entitlement, UsageEvent


# Model calls a month, by the kind of work (the ledger's `workflow`). `starter`, `plus`
# and `ke_pro` are the Kenya plans; `week` and `pro` are sold in dollars.
def _limits(
    parse: int, screen: int, evaluate: int, tailor: int, outreach: int, research: int
) -> dict[str, int]:
    return {
        "parse": parse,
        "screen": screen,
        "evaluate": evaluate,
        "tailor": tailor,
        "outreach": outreach,
        "research": research,
    }


PLANS: dict[str, dict[str, int]] = {
    "free": _limits(5, 100, 4, 2, 0, 0),
    "starter": _limits(10, 100, 10, 4, 2, 0),
    "plus": _limits(20, 200, 30, 12, 5, 0),
    "week": _limits(20, 200, 40, 20, 6, 90),
    "ke_pro": _limits(30, 500, 60, 30, 15, 60),
    "pro": _limits(30, 500, 120, 60, 20, 150),
}
# Smallest to largest: a bigger plan may replace a smaller one that is running.
PLAN_ORDER = ("free", "starter", "plus", "week", "ke_pro", "pro")
# What a day of each plan sells for, in shillings (dollar plans at 130 to the dollar),
# used to turn days of one plan into days of another. Keep in step with the price list
# in `web/src/lib/pricing.ts`.
DAY_VALUE: dict[str, float] = {
    "starter": 149 / 30,
    "plus": 349 / 30,
    "week": 5 * 130 / 7,
    "ke_pro": 699 / 30,
    "pro": 12 * 130 / 30,
}
# What each kind of work is called to a person, and about how many whole things it is.
LABELS: dict[str, tuple[str, int]] = {
    "parse": ("CVs read", 1),
    "screen": ("quick job checks", 1),
    "evaluate": ("fit checks and company briefs", 2),
    "tailor": ("CVs and letters", 2),
    "outreach": ("messages written", 1),
    "research": ("job study steps", 1),
}


def month_start(now: datetime | None = None) -> datetime:
    moment = (now or datetime.now(UTC)).astimezone(UTC)
    return moment.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def plan_of(
    session: AsyncSession, user_id: uuid.UUID, now: datetime | None = None
) -> str:
    """The plan a person is on now: a paid plan that has ended is the free plan."""
    row = await session.get(Entitlement, user_id)
    if row is None or row.plan not in PLANS:
        return "free"
    if row.until is not None and row.until <= (now or datetime.now(UTC)):
        return "free"
    return row.plan


PERIOD = timedelta(days=30)


async def period_start(
    session: AsyncSession, user_id: uuid.UUID, now: datetime | None = None
) -> datetime:
    """When this allowance period began.

    The free plan counts the calendar month. A pass counts from the day it was given,
    in 30-day periods: a 7 or 30-day pass is one period and a 90-day pass is three, so
    a pass never gets a second allowance because the 1st came, and use before the pass
    does not count against it.
    """
    moment = (now or datetime.now(UTC)).astimezone(UTC)
    plan = await plan_of(session, user_id, moment)
    row = await session.get(Entitlement, user_id)
    if plan == "free" or row is None:
        return month_start(moment)
    given = row.updated_at.astimezone(UTC)
    if given > moment:
        return given
    return given + PERIOD * ((moment - given) // PERIOD)


async def renews_at(
    session: AsyncSession, user_id: uuid.UUID, now: datetime | None = None
) -> datetime | None:
    """When the next allowance starts, or None when the pass brings no more."""
    moment = (now or datetime.now(UTC)).astimezone(UTC)
    plan = await plan_of(session, user_id, moment)
    row = await session.get(Entitlement, user_id)
    if plan == "free" or row is None:
        return month_start(month_start(moment) + timedelta(days=32))
    following = await period_start(session, user_id, moment) + PERIOD
    if row.until is not None and following >= row.until.astimezone(UTC):
        return None
    return following


async def used(
    session: AsyncSession,
    user_id: uuid.UUID,
    workflow: str,
    now: datetime | None = None,
) -> int:
    since = await period_start(session, user_id, now)
    count = await session.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(
            UsageEvent.user_id == user_id,
            UsageEvent.workflow == workflow,
            UsageEvent.cache_hit.is_(False),
            UsageEvent.outcome == "ok",
            UsageEvent.created_at >= since,
        )
    )
    return count or 0


async def check(
    database: Database,
    user_id: uuid.UUID,
    workflow: str,
    now: datetime | None = None,
    *,
    pending: int = 0,
) -> None:
    """Raise `quota_reached` when the allowance for this work is used.

    `pending` is how many calls of this kind are running right now and not yet written
    to the ledger.
    """
    async with AsyncSession(database.engine) as session:
        limit = PLANS[await plan_of(session, user_id, now)].get(workflow)
        if limit is None:
            return
        if limit == 0:
            raise PlanRequiredError("Your plan does not include this.")
        if await used(session, user_id, workflow, now) + pending >= limit:
            raise QuotaReachedError


async def require_paid(
    database: Database, user_id: uuid.UUID, now: datetime | None = None
) -> None:
    """Downloading a CV or letter needs a paid pass; seeing it on screen is free."""
    async with AsyncSession(database.engine) as session:
        if await plan_of(session, user_id, now) == "free":
            raise PlanRequiredError


class _Camel(BaseModel):
    """Sent to the web app in camelCase, like every other engine answer."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class PassOut(_Camel):
    plan: str
    until: datetime | None = None


class GrantIn(BaseModel):
    plan: Literal["free", "starter", "plus", "week", "ke_pro", "pro"]
    # How long the pass lasts from now, or from its end when it is still running.
    days: int = Field(default=30, ge=1, le=400)
    # A bought pass is never refused: money paid always becomes days. Staff grants and
    # rewards leave this off.
    paid: bool = False


def _converted(left: timedelta, source: str, target: str) -> timedelta:
    """Days of one plan as days of another, by price, and never more than there were.

    The cap matters because a day may have been free (a reward, a staff grant), and the
    7-day plan sells its day dearest.
    """
    return left * min(1.0, DAY_VALUE[source] / DAY_VALUE[target])


def plan_rank(plan: str) -> int:
    return PLAN_ORDER.index(plan) if plan in PLAN_ORDER else 0


async def current_pass(database: Database, user_id: uuid.UUID) -> PassOut:
    """The plan a person is on now, and when it ends."""
    async with AsyncSession(database.engine) as session:
        plan = await plan_of(session, user_id)
        row = await session.get(Entitlement, user_id)
        until = row.until if row is not None and plan != "free" else None
    return PassOut(plan=plan, until=until)


async def grant_pass(
    database: Database,
    user_id: uuid.UUID,
    grant: GrantIn,
    now: datetime | None = None,
) -> PassOut:
    """Give a person a pass. One runs at a time.

    The plan they are on adds to its end. A bigger one starts now, and when bought, the
    days left are added at their price in the new plan. A smaller one is refused, unless
    it was already paid for: then it becomes days of the running plan at its price.
    Turned into another plan's days, days never grow in number.
    """
    async with AsyncSession(database.engine) as session, session.begin():
        # One grant at a time per person. Before a first pass there is no row to lock,
        # so two payments at once would both insert it and one would fail.
        await session.execute(
            select(func.pg_advisory_xact_lock(func.hashtext(f"pass:{user_id}")))
        )
        moment = now or datetime.now(UTC)
        row = await session.scalar(
            select(Entitlement).where(Entitlement.user_id == user_id).with_for_update()
        )
        if grant.plan == "free":
            if row is not None:
                await session.delete(row)
            return PassOut(plan="free", until=None)
        running = (
            row is not None
            and plan_rank(row.plan) > 0
            and (row.until is None or row.until > moment)
        )
        plan: str = grant.plan
        days = timedelta(days=grant.days)
        if running and row is not None and plan_rank(plan) < plan_rank(row.plan):
            if not grant.paid:
                raise ApiError(
                    409,
                    "pass_running",
                    f"They are on a {row.plan} pass that is still running. End it "
                    "first if you want to give them a smaller one.",
                )
            # Paid for anyway (two tabs, a late payment): its price in the bigger plan.
            days = _converted(days, plan, row.plan)
            plan = row.plan
        same = running and row is not None and row.plan == plan
        start = moment
        if running and row is not None and row.until is not None:
            if same:
                start = row.until
            elif grant.paid:
                # A bought upgrade: the days left, at their price in the new plan.
                days += _converted(row.until - moment, row.plan, plan)
        until = start + days
        if row is None:
            session.add(
                Entitlement(user_id=user_id, plan=plan, until=until, updated_at=moment)
            )
        else:
            row.plan = plan
            row.until = until
            # The same pass extended keeps its allowance period; a new plan starts now.
            if not same:
                row.updated_at = moment
    return PassOut(plan=plan, until=until)


class UsageItem(_Camel):
    workflow: str
    label: str
    used: int
    limit: int
    # The same in whole things a person recognises, rounded down.
    used_whole: int
    limit_whole: int


class UsageOut(_Camel):
    plan: str
    until: datetime | None = None
    month: str
    # When the next allowance starts; None when the running pass brings no more.
    renews_at: datetime | None = None
    items: list[UsageItem]


async def report(database: Database, user_id: uuid.UUID) -> UsageOut:
    """What a person has used this month against their plan."""
    async with AsyncSession(database.engine) as session:
        plan = await plan_of(session, user_id)
        row = await session.get(Entitlement, user_id)
        until = row.until if row is not None and plan != "free" else None
        since = await period_start(session, user_id)
        renews = await renews_at(session, user_id)
        items: list[UsageItem] = []
        for workflow, limit in PLANS[plan].items():
            label, per = LABELS[workflow]
            spent = await used(session, user_id, workflow)
            items.append(
                UsageItem(
                    workflow=workflow,
                    label=label,
                    used=spent,
                    limit=limit,
                    used_whole=spent // per,
                    limit_whole=limit // per,
                )
            )
    return UsageOut(
        plan=plan,
        until=until,
        month=since.strftime("%Y-%m"),
        renews_at=renews,
        items=items,
    )
