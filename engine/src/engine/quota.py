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

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.errors import PlanRequiredError, QuotaReachedError
from engine.db import Database
from engine.models import Entitlement, UsageEvent

# Model calls a month, by the kind of work (the ledger's `workflow`).
PLANS: dict[str, dict[str, int]] = {
    "free": {"parse": 5, "screen": 100, "evaluate": 10, "tailor": 2, "outreach": 2},
    "week": {"parse": 20, "screen": 200, "evaluate": 40, "tailor": 20, "outreach": 6},
    "pro": {
        "parse": 30,
        "screen": 500,
        "evaluate": 120,
        "tailor": 60,
        "outreach": 20,
    },
}
# What each kind of work is called to a person, and about how many whole things it is.
LABELS: dict[str, tuple[str, int]] = {
    "parse": ("CVs read", 1),
    "screen": ("quick job checks", 1),
    "evaluate": ("fit checks and company briefs", 2),
    "tailor": ("CVs and letters", 2),
    "outreach": ("messages written", 1),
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


async def used(
    session: AsyncSession,
    user_id: uuid.UUID,
    workflow: str,
    now: datetime | None = None,
) -> int:
    count = await session.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(
            UsageEvent.user_id == user_id,
            UsageEvent.workflow == workflow,
            UsageEvent.cache_hit.is_(False),
            UsageEvent.outcome == "ok",
            UsageEvent.created_at >= month_start(now),
        )
    )
    return count or 0


async def check(
    database: Database,
    user_id: uuid.UUID,
    workflow: str,
    now: datetime | None = None,
) -> None:
    """Raise `quota_reached` when this month's allowance for this work is used."""
    async with AsyncSession(database.engine) as session:
        limit = PLANS[await plan_of(session, user_id, now)].get(workflow)
        if limit is None:
            return
        if await used(session, user_id, workflow, now) >= limit:
            raise QuotaReachedError


async def require_paid(
    database: Database, user_id: uuid.UUID, now: datetime | None = None
) -> None:
    """Downloading a CV or letter needs a paid pass; seeing it on screen is free."""
    async with AsyncSession(database.engine) as session:
        if await plan_of(session, user_id, now) == "free":
            raise PlanRequiredError


class PassOut(BaseModel):
    plan: str
    until: datetime | None = None


class GrantIn(BaseModel):
    plan: Literal["free", "week", "pro"]
    # How long the pass lasts from now, or from its end when it is still running.
    days: int = Field(default=30, ge=1, le=400)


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
    """Give a person a pass. Granting the plan they are already on adds to its end."""
    moment = now or datetime.now(UTC)
    async with AsyncSession(database.engine) as session, session.begin():
        row = await session.get(Entitlement, user_id)
        if grant.plan == "free":
            if row is not None:
                await session.delete(row)
            return PassOut(plan="free", until=None)
        start = moment
        if (
            row is not None
            and row.plan == grant.plan
            and row.until is not None
            and row.until > moment
        ):
            start = row.until
        until = start + timedelta(days=grant.days)
        if row is None:
            session.add(Entitlement(user_id=user_id, plan=grant.plan, until=until))
        else:
            row.plan = grant.plan
            row.until = until
            row.updated_at = moment
    return PassOut(plan=grant.plan, until=until)


class UsageItem(BaseModel):
    workflow: str
    label: str
    used: int
    limit: int
    # The same in whole things a person recognises, rounded down.
    used_whole: int
    limit_whole: int


class UsageOut(BaseModel):
    plan: str
    until: datetime | None = None
    month: str
    items: list[UsageItem]


async def report(database: Database, user_id: uuid.UUID) -> UsageOut:
    """What a person has used this month against their plan."""
    async with AsyncSession(database.engine) as session:
        plan = await plan_of(session, user_id)
        row = await session.get(Entitlement, user_id)
        until = row.until if row is not None and plan != "free" else None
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
        plan=plan, until=until, month=month_start().strftime("%Y-%m"), items=items
    )
