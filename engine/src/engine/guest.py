"""Limits for a guest: someone trying Jobmigo without an account.

The web server says a caller is a guest with `X-Jobmigo-Guest: 1` (it can only do so for
an anonymous session). A guest may read their CV once or twice and check a job's fit a
few times; everything that costs more, or that only makes sense with an account, is
refused with `guest_limit`. A shared daily ceiling on guest model calls stops a flood of
guests from running up a bill: when it is reached, guests are told to come back later.
"""

import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime
from typing import Literal

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from engine.auth import CurrentUser
from engine.db import Database
from engine.errors import ApiError

GUEST_HEADER = "x-jobmigo-guest"
MAX_PARSES = 2
# One, so a guest who then signs up still has a free fit check left this month.
MAX_EVALUATIONS = 1
DAILY_GUEST_CALLS = 300

Action = Literal["parse", "evaluate"]
_LIMIT = {"parse": MAX_PARSES, "evaluate": MAX_EVALUATIONS}
# One fixed statement per action, so no column name is ever built from text.
_TAKE = {
    "parse": text(
        "update engine.guest set parses = parses + 1 "
        "where user_id = :u and parses < :limit returning parses"
    ),
    "evaluate": text(
        "update engine.guest set evaluations = evaluations + 1 "
        "where user_id = :u and evaluations < :limit returning evaluations"
    ),
}
_GIVE = {
    "parse": text("update engine.guest set parses = parses - 1 where user_id = :u"),
    "evaluate": text(
        "update engine.guest set evaluations = evaluations - 1 where user_id = :u"
    ),
}


def is_guest(request: Request) -> bool:
    return request.headers.get(GUEST_HEADER) == "1"


def _needs_account() -> ApiError:
    return ApiError(403, "guest_limit", "Create a free account to use this.")


async def forbid_guest(request: Request, user_id: CurrentUser) -> None:
    """For routes that need an account: a guest is refused before anything happens."""
    del user_id
    if is_guest(request):
        raise _needs_account()


async def take(
    database: Database, user_id: uuid.UUID, action: Action, *, today: str | None = None
) -> None:
    """Use one of a guest's allowances and one of the day's shared calls, or refuse."""
    limit = _LIMIT[action]
    day = today or datetime.now(UTC).date().isoformat()
    async with AsyncSession(database.engine) as session:
        await session.execute(
            text(
                "insert into engine.guest (user_id) values (:u) on conflict do nothing"
            ),
            {"u": user_id},
        )
        mine = await session.scalar(_TAKE[action], {"u": user_id, "limit": limit})
        if mine is None:
            await session.commit()
            raise ApiError(
                403,
                "guest_limit",
                "You have used what a guest can try. Create a free account to go on.",
            )
        shared = await session.scalar(
            text(
                "insert into engine.guest_day (day, calls) values (:d, 1) "
                "on conflict (day) do update set calls = engine.guest_day.calls + 1 "
                "where engine.guest_day.calls < :cap returning calls"
            ),
            {"d": date.fromisoformat(day), "cap": DAILY_GUEST_CALLS},
        )
        if shared is None:
            # Give the allowance back: the guest did nothing wrong.
            await session.execute(_GIVE[action], {"u": user_id})
            await session.commit()
            raise ApiError(
                503,
                "guest_busy",
                "Too many people are trying it today. Come back later.",
            )
        await session.commit()


def spend(action: Action) -> Callable[[Request, CurrentUser], Awaitable[None]]:
    """A route dependency: a guest spends an allowance; everyone else passes."""

    async def dependency(request: Request, user_id: CurrentUser) -> None:
        if is_guest(request):
            await take(request.app.state.database, user_id, action)

    return dependency
