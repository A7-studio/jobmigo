"""Remove everything the engine holds for one person.

Used for guests whose day is over and, later, for a person who deletes their account.
The CV files in storage go first: if storage fails, nothing else is removed and the
whole thing can be tried again. Then every table with a `user_id` is cleared, children
before parents, so no foreign key stands in the way.
"""

import uuid
from collections.abc import Callable

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.models import Base, CvFile
from engine.storage import ObjectStore


async def delete_account(
    *,
    user_id: uuid.UUID,
    database: Database,
    store_factory: Callable[[], ObjectStore],
) -> dict[str, int]:
    """Delete the person's files and rows. Returns the rows removed per table."""
    async with AsyncSession(database.engine) as session:
        keys = list(
            (
                await session.execute(
                    select(CvFile.storage_key).where(CvFile.user_id == user_id)
                )
            ).scalars()
        )
    if keys:
        store = store_factory()
        for key in keys:
            await store.delete(key)
    removed: dict[str, int] = {}
    async with AsyncSession(database.engine) as session:
        for table in reversed(Base.metadata.sorted_tables):
            if "user_id" not in table.c:
                continue
            result = await session.execute(
                delete(table).where(table.c.user_id == user_id)
            )
            count = int(getattr(result, "rowcount", 0) or 0)
            if count:
                removed[table.name] = count
        await session.commit()
    return removed
