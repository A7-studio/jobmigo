"""The browser extension's allowance: forms filled a month, by plan.

Filling a form by rules costs nothing to run, so it is counted here rather than in the
model-call ledger (which prices model work). A form is counted when the extension asks
to fill it; a refusal at the limit writes nothing. A form filled from the apply queue
names its job, and filling the same job again in a period is free. Periods are the same
as for model work: the calendar month on the free plan, 30-day periods from the pass on
a paid one.
"""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.errors import QuotaReachedError
from engine.db import Database
from engine.errors import ApiError
from engine.models import AutofillEvent, Job
from engine.quota import period_start, plan_of

# Forms filled a period, by plan.
FILLS: dict[str, int] = {
    "free": 3,
    "starter": 10,
    "plus": 30,
    "week": 30,
    "ke_pro": 100,
    "pro": 100,
}


class AutofillUsage(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    plan: str
    used: int
    limit: int
    left: int


class FillIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    job_id: uuid.UUID | None = Field(default=None, alias="jobId")
    host: str = Field(min_length=3, max_length=100, pattern=r"^[a-z0-9.\-]+$")


async def _usage(
    session: AsyncSession, user_id: uuid.UUID, now: datetime | None = None
) -> AutofillUsage:
    plan = await plan_of(session, user_id, now)
    since = await period_start(session, user_id, now)
    spent = (
        await session.scalar(
            select(func.count())
            .select_from(AutofillEvent)
            .where(AutofillEvent.user_id == user_id, AutofillEvent.created_at >= since)
        )
        or 0
    )
    limit = FILLS[plan]
    return AutofillUsage(plan=plan, used=spent, limit=limit, left=max(limit - spent, 0))


async def usage(database: Database, user_id: uuid.UUID) -> AutofillUsage:
    async with AsyncSession(database.engine) as session:
        return await _usage(session, user_id)


async def record_fill(
    database: Database,
    user_id: uuid.UUID,
    fill: FillIn,
    now: datetime | None = None,
) -> AutofillUsage:
    """Count one form filled, or refuse when the allowance is used up."""
    async with AsyncSession(database.engine) as session, session.begin():
        # One fill at a time per person, so two tabs cannot both take the last one.
        await session.execute(select(func.pg_advisory_xact_lock(user_id.int % 2**63)))
        before = await _usage(session, user_id, now)
        if fill.job_id is not None:
            owned = await session.scalar(
                select(Job.id).where(Job.id == fill.job_id, Job.user_id == user_id)
            )
            if owned is None:
                raise ApiError(404, "not_found", "Not found.")
            since = await period_start(session, user_id, now)
            again = await session.scalar(
                select(AutofillEvent.id)
                .where(
                    AutofillEvent.user_id == user_id,
                    AutofillEvent.job_id == fill.job_id,
                    AutofillEvent.created_at >= since,
                )
                .limit(1)
            )
            if again is not None:
                return before
        if before.left <= 0:
            raise QuotaReachedError(
                "You have used this period's autofills. Plan and billing shows "
                "when it renews."
            )
        session.add(AutofillEvent(user_id=user_id, host=fill.host, job_id=fill.job_id))
        await session.flush()
        return await _usage(session, user_id, now)
