"""A person's weekly targets, and the messages they have sent.

Every statement filters on the user id.
"""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.models import Outreach, SearchTarget
from engine.profile.service import _validated

DEFAULT_FOUND = 15
DEFAULT_SENT = 3
DEFAULT_GOAL = 100


class TargetsOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    found_per_week: int = Field(serialization_alias="foundPerWeek")
    sent_per_weekday: int = Field(serialization_alias="sentPerWeekday")
    goal_total: int = Field(serialization_alias="goalTotal")


class TargetsIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    found_per_week: int = Field(ge=1, le=200, alias="foundPerWeek")
    sent_per_weekday: int = Field(ge=1, le=50, alias="sentPerWeekday")
    goal_total: int = Field(ge=1, le=1000, alias="goalTotal")


class SentMessage(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    job_id: uuid.UUID = Field(serialization_alias="jobId")
    channel: str
    kind: str
    sent_at: datetime = Field(serialization_alias="sentAt")


async def get_targets(*, user_id: uuid.UUID, database: Database) -> TargetsOut:
    async with AsyncSession(database.engine) as session:
        row = await session.get(SearchTarget, user_id)
    if row is None:
        return TargetsOut(
            found_per_week=DEFAULT_FOUND,
            sent_per_weekday=DEFAULT_SENT,
            goal_total=DEFAULT_GOAL,
        )
    return TargetsOut(
        found_per_week=row.found_per_week,
        sent_per_weekday=row.sent_per_weekday,
        goal_total=row.goal_total,
    )


async def set_targets(
    *, user_id: uuid.UUID, body: dict[str, Any], database: Database
) -> TargetsOut:
    parsed = _validated(TargetsIn, body)
    values = {
        "found_per_week": parsed.found_per_week,
        "sent_per_weekday": parsed.sent_per_weekday,
        "goal_total": parsed.goal_total,
    }
    statement = insert(SearchTarget).values(user_id=user_id, **values)
    async with AsyncSession(database.engine) as session:
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=[SearchTarget.user_id], set_=values
            )
        )
        await session.commit()
    return await get_targets(user_id=user_id, database=database)


async def sent_messages(*, user_id: uuid.UUID, database: Database) -> list[SentMessage]:
    """Every message marked sent, oldest first: job, channel, kind and when."""
    async with AsyncSession(database.engine) as session:
        rows = (
            await session.execute(
                select(
                    Outreach.job_id, Outreach.channel, Outreach.kind, Outreach.sent_at
                )
                .where(
                    Outreach.user_id == user_id,
                    Outreach.status == "sent",
                    Outreach.sent_at.is_not(None),
                )
                .order_by(Outreach.sent_at, Outreach.created_at)
            )
        ).all()
    return [SentMessage(job_id=j, channel=c, kind=k, sent_at=t) for j, c, k, t in rows]
