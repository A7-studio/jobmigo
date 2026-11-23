"""The WhatsApp job alert: one message after a person's daily search, if it found jobs.

Only people who confirmed their number and are on a pass with alerts left are messaged,
and only about matches found since their last alert, so nothing is sent twice. No new
matches means no message, so no cost. The message carries the count and the best match;
the rest is one tap away in the app. A failed send gives the allowance back and leaves
the matches for the next day's alert.
"""

import logging
import re
import uuid
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.errors import PlanRequiredError, QuotaReachedError
from engine.db import Database
from engine.models import DiscoveryMatch, WhatsappContact
from engine.whatsapp import allowance

log = logging.getLogger("engine")

_TOP_LIMIT = 80


class AlertSender(Protocol):
    async def send_alert(self, phone: str, count: int, top: str) -> str | None:
        """Send the alert. Returns the provider's id for the message, if it gave one."""
        ...


def one_line(text: str, limit: int = _TOP_LIMIT) -> str:
    """Template values may not hold line breaks, tabs or long runs of spaces."""
    flat = re.sub(r"\s+", " ", text).strip()
    return flat if len(flat) <= limit else flat[: limit - 1].rstrip() + "…"


async def send_digest(
    database: Database,
    sender: AlertSender,
    user_id: uuid.UUID,
    now: datetime | None = None,
) -> bool:
    """Send this person's alert if anything is new. Returns whether one went out."""
    moment = now or datetime.now(UTC)
    async with AsyncSession(database.engine) as session:
        row = await session.get(WhatsappContact, user_id)
        if row is None or row.status != "verified" or row.verified_at is None:
            return False
        phone = row.phone
        since = row.last_digest_at or row.verified_at
        fresh = (
            DiscoveryMatch.user_id == user_id,
            DiscoveryMatch.state == "new",
            DiscoveryMatch.found_at > since,
        )
        count = await session.scalar(
            select(func.count()).select_from(DiscoveryMatch).where(*fresh)
        )
        best = (
            await session.execute(
                select(DiscoveryMatch.title, DiscoveryMatch.company)
                .where(*fresh)
                .order_by(DiscoveryMatch.score.desc(), DiscoveryMatch.found_at.desc())
                .limit(1)
            )
        ).first()
    if not count or best is None:
        return False
    try:
        reservation = await allowance.reserve(database, user_id, moment)
    except (PlanRequiredError, QuotaReachedError):
        return False
    top = one_line(f"{best.title} at {best.company}")
    try:
        message_id = await sender.send_alert(phone, count, top)
    except Exception:
        # The person is not charged, and the same matches go out in the next alert.
        await allowance.release(database, reservation)
        log.warning("whatsapp alert failed for one person")
        return False
    await allowance.settle(database, reservation, message_id)
    async with AsyncSession(database.engine) as session, session.begin():
        stored = await session.get(WhatsappContact, user_id, with_for_update=True)
        if stored is not None:
            stored.last_digest_at = moment
            stored.updated_at = moment
    return True
