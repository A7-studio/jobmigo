"""What the web server needs to decide a person's lifecycle emails.

One read per person: their pass (as stored, so a pass that ended is still visible
for the win-back email) and the new matches the daily search found in the last day.
"""

import uuid
from datetime import UTC, datetime, timedelta

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.models import DiscoveryMatch, Entitlement

TOP = 3


class _Camel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class TopMatch(_Camel):
    title: str
    company: str
    score: int
    location: str | None = None
    salary: str | None = None
    posted_at: datetime | None = Field(default=None, alias="postedAt")
    # The first reason the match scored well, as already stored.
    reason: str | None = None


class LifecycleOut(_Camel):
    # The stored plan and its end, even after it ended; null if there never was one.
    plan: str | None = None
    until: datetime | None = None
    new_matches: int = Field(default=0, alias="newMatches")
    top: list[TopMatch] = []


async def summary(
    database: Database, user_id: uuid.UUID, now: datetime | None = None
) -> LifecycleOut:
    since = (now or datetime.now(UTC)) - timedelta(days=1)
    async with AsyncSession(database.engine) as session:
        row = await session.get(Entitlement, user_id)
        fresh = (
            DiscoveryMatch.user_id == user_id,
            DiscoveryMatch.state == "new",
            DiscoveryMatch.found_at >= since,
        )
        count = await session.scalar(select(func.count()).where(*fresh)) or 0
        top = (
            await session.execute(
                select(
                    DiscoveryMatch.title,
                    DiscoveryMatch.company,
                    DiscoveryMatch.score,
                    DiscoveryMatch.location,
                    DiscoveryMatch.salary,
                    DiscoveryMatch.posted_at,
                    DiscoveryMatch.reasons,
                )
                .where(*fresh)
                .order_by(DiscoveryMatch.score.desc(), DiscoveryMatch.found_at.desc())
                .limit(TOP)
            )
        ).all()
    return LifecycleOut(
        plan=row.plan if row is not None else None,
        until=row.until if row is not None else None,
        new_matches=count,
        top=[
            TopMatch(
                title=t,
                company=c,
                score=s,
                location=loc,
                salary=pay,
                posted_at=posted,
                reason=reasons[0] if reasons else None,
            )
            for t, c, s, loc, pay, posted, reasons in top
        ],
    )
