"""WhatsApp alerts a person may be sent in a period, by plan.

Each alert is a template message Meta charges for, so the allowance is part of the
pass, not unlimited. It is counted from the message log (`whatsapp_message`, kind
`alert`) in the same periods as the other allowances: the calendar month on the free
plan, 30-day periods from the pass on a paid one. The free plan has none.

Sending takes an allowance first (`reserve`), sends, then `settle`s with Meta's id; if
the send fails the reservation is `release`d, so nobody is charged for a message that
never left. A reservation left behind by a crash stays counted, which errs on the side
of the business, by at most one message.
"""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.errors import PlanRequiredError, QuotaReachedError
from engine.db import Database
from engine.models import WhatsappMessage
from engine.quota import period_start, plan_of

# Alerts a period, by plan. A 7-day pass is one period; a 30-day pass is one and a
# 90-day pass is three. Sized to a daily digest with some room for extra alerts.
ALERTS: dict[str, int] = {
    "free": 0,
    "starter": 4,
    "plus": 10,
    "week": 10,
    "ke_pro": 20,
    "pro": 60,
}


class AlertUsage(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    plan: str
    used: int
    limit: int
    left: int


async def usage_in(
    session: AsyncSession, user_id: uuid.UUID, now: datetime | None = None
) -> AlertUsage:
    plan = await plan_of(session, user_id, now)
    limit = ALERTS.get(plan, 0)
    since = await period_start(session, user_id, now)
    used = (
        await session.scalar(
            select(func.count())
            .select_from(WhatsappMessage)
            .where(
                WhatsappMessage.user_id == user_id,
                WhatsappMessage.kind == "alert",
                WhatsappMessage.created_at >= since,
            )
        )
        or 0
    )
    return AlertUsage(plan=plan, used=used, limit=limit, left=max(limit - used, 0))


async def usage(database: Database, user_id: uuid.UUID) -> AlertUsage:
    async with AsyncSession(database.engine) as session:
        return await usage_in(session, user_id)


async def reserve(
    database: Database, user_id: uuid.UUID, now: datetime | None = None
) -> uuid.UUID:
    """Take one alert from the allowance, or refuse. Returns the reservation's id."""
    async with AsyncSession(database.engine) as session, session.begin():
        # One at a time per person, so two sends cannot both take the last one.
        await session.execute(
            select(func.pg_advisory_xact_lock((user_id.int ^ 0x57A) % 2**63))
        )
        before = await usage_in(session, user_id, now)
        if before.limit == 0:
            raise PlanRequiredError("WhatsApp alerts are part of the paid passes.")
        if before.left <= 0:
            raise QuotaReachedError(
                "You have used this period's WhatsApp alerts. Plan and billing shows "
                "when it renews."
            )
        row = WhatsappMessage(user_id=user_id, kind="alert")
        session.add(row)
        await session.flush()
        return row.id


async def settle(
    database: Database, reservation: uuid.UUID, wa_message_id: str | None
) -> None:
    """The alert went out: keep the reservation, with Meta's id for it."""
    async with AsyncSession(database.engine) as session, session.begin():
        await session.execute(
            update(WhatsappMessage)
            .where(WhatsappMessage.id == reservation)
            .values(wa_message_id=wa_message_id)
        )


async def release(database: Database, reservation: uuid.UUID) -> None:
    """The alert did not go out: give the allowance back."""
    async with AsyncSession(database.engine) as session, session.begin():
        await session.execute(
            delete(WhatsappMessage).where(WhatsappMessage.id == reservation)
        )
