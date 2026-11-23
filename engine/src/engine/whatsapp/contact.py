"""Add, confirm, pause and remove a WhatsApp number.

WhatsApp only allows a business to message people who agreed to it, so a number is
used for alerts only after the person types back a code sent to it (`verified`) and
until they stop it. Alerts are part of the paid passes: a free account cannot add a
number. The code goes out through a `Sender`, so this module never touches Meta's API.
"""

import hashlib
import hmac
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.errors import PlanRequiredError
from engine.db import Database
from engine.errors import ApiError
from engine.models import WhatsappContact, WhatsappMessage
from engine.quota import plan_of
from engine.whatsapp.allowance import AlertUsage, usage_in

CODE_LIFETIME = timedelta(minutes=10)
RESEND_AFTER = timedelta(seconds=60)
MAX_ATTEMPTS = 5
MAX_SENDS_A_DAY = 5
_PHONE = re.compile(r"^\+[1-9]\d{7,14}$")

Status = Literal["none", "pending", "verified", "stopped"]


class Sender(Protocol):
    async def send_code(self, phone: str, code: str) -> str | None:
        """Send the code. Returns the provider's id for the message, if it gave one."""
        ...


class UnavailableSender:
    """Used until WhatsApp is switched on: nothing is sent, and the person is told."""

    async def send_code(self, phone: str, code: str) -> str | None:
        del phone, code
        raise ApiError(
            503, "whatsapp_not_configured", "WhatsApp alerts are not switched on yet."
        )


class NumberIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    phone: str = Field(max_length=30)

    @field_validator("phone")
    @classmethod
    def _e164(cls, value: str) -> str:
        """Spaces, dashes and brackets are fine; the number must be international."""
        cleaned = re.sub(r"[\s\-().]", "", value)
        if not _PHONE.match(cleaned):
            raise ValueError("Use the international form, like +254712345678.")
        return cleaned


class CodeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(pattern=r"^\d{6}$")


class WhatsappState(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    status: Status
    # The number with its middle hidden, so a shared screen does not give it away.
    phone_hint: str | None = None
    # Whether this person's plan includes alerts, and how many are left this period.
    included: bool
    alerts: AlertUsage
    # Whether WhatsApp is switched on for the whole service. The app hides the card
    # until it is.
    available: bool = False


def hint(phone: str) -> str:
    return f"{phone[:4]}{'•' * max(len(phone) - 7, 3)}{phone[-3:]}"


def _digest(user_id: uuid.UUID, code: str) -> str:
    return hmac.new(user_id.bytes, code.encode(), hashlib.sha256).hexdigest()


def _bad(status: int, code: str, message: str) -> ApiError:
    return ApiError(status, code, message)


async def _state(
    session: AsyncSession,
    user_id: uuid.UUID,
    row: WhatsappContact | None,
    now: datetime | None = None,
) -> WhatsappState:
    alerts = await usage_in(session, user_id, now)
    included = alerts.limit > 0
    if row is None:
        return WhatsappState(status="none", included=included, alerts=alerts)
    return WhatsappState(
        status=row.status,
        phone_hint=hint(row.phone),
        included=included,
        alerts=alerts,
    )


async def state(database: Database, user_id: uuid.UUID) -> WhatsappState:
    async with AsyncSession(database.engine) as session:
        return await _state(
            session, user_id, await session.get(WhatsappContact, user_id)
        )


async def start(
    database: Database,
    sender: Sender,
    user_id: uuid.UUID,
    number: NumberIn,
    now: datetime | None = None,
) -> WhatsappState:
    """Send a code to the number. Nothing is saved unless the code was sent."""
    moment = now or datetime.now(UTC)
    async with AsyncSession(database.engine) as session, session.begin():
        if await plan_of(session, user_id, moment) == "free":
            raise PlanRequiredError("WhatsApp alerts are part of the paid passes.")
        row = await session.get(WhatsappContact, user_id, with_for_update=True)
        if (
            row is not None
            and row.phone == number.phone
            and row.status in ("verified", "stopped")
        ):
            # Already confirmed: nothing to send. A stopped number is turned back on
            # with `resume`.
            return await _state(session, user_id, row, moment)
        taken = await session.scalar(
            select(WhatsappContact.user_id).where(
                WhatsappContact.phone == number.phone,
                WhatsappContact.status != "pending",
                WhatsappContact.user_id != user_id,
            )
        )
        if taken is not None:
            raise _bad(
                409, "phone_in_use", "That number is already used by an account."
            )
        if (
            row is not None
            and row.last_sent_at is not None
            and moment - row.last_sent_at < RESEND_AFTER
        ):
            raise _bad(429, "too_soon", "Wait a minute before asking for another code.")
        fresh_day = (
            row is None
            or row.sends_since is None
            or moment - row.sends_since >= timedelta(days=1)
        )
        sent_today = 0 if fresh_day or row is None else row.sends
        if sent_today >= MAX_SENDS_A_DAY:
            raise _bad(
                429, "too_many_codes", "Too many codes today. Try again tomorrow."
            )
        code = f"{secrets.randbelow(10**6):06d}"
        message_id = await sender.send_code(number.phone, code)
        session.add(
            WhatsappMessage(user_id=user_id, kind="code", wa_message_id=message_id)
        )
        if row is None:
            row = WhatsappContact(user_id=user_id, phone=number.phone)
            session.add(row)
        # A new number starts over: the old agreement does not cover it.
        row.status = "pending"
        row.phone = number.phone
        row.code_hash = _digest(user_id, code)
        row.code_expires_at = moment + CODE_LIFETIME
        row.attempts = 0
        row.sends = sent_today + 1
        row.sends_since = moment if fresh_day else row.sends_since
        row.last_sent_at = moment
        row.updated_at = moment
        row.verified_at = None
        row.stopped_at = None
        try:
            await session.flush()
        except IntegrityError as error:
            raise _bad(
                409, "phone_in_use", "That number is already used by an account."
            ) from error
        return await _state(session, user_id, row, moment)


async def confirm(
    database: Database,
    user_id: uuid.UUID,
    entry: CodeIn,
    now: datetime | None = None,
) -> WhatsappState:
    """Check the code the person typed. Too many wrong tries burns the code."""
    moment = now or datetime.now(UTC)
    failure: ApiError | None = None
    async with AsyncSession(database.engine) as session, session.begin():
        row = await session.get(WhatsappContact, user_id, with_for_update=True)
        if row is None or row.status != "pending" or row.code_hash is None:
            raise _bad(409, "no_code", "Ask for a new code first.")
        if row.code_expires_at is None or row.code_expires_at <= moment:
            failure = _bad(
                410, "code_expired", "That code has expired. Ask for a new one."
            )
        elif row.attempts >= MAX_ATTEMPTS:
            failure = _bad(
                429, "too_many_tries", "Too many wrong tries. Ask for a new code."
            )
        elif not hmac.compare_digest(row.code_hash, _digest(user_id, entry.code)):
            row.attempts += 1
            failure = _bad(400, "wrong_code", "That code is not right.")
        else:
            row.status = "verified"
            row.code_hash = None
            row.code_expires_at = None
            row.attempts = 0
            row.verified_at = moment
            row.updated_at = moment
            return await _state(session, user_id, row, moment)
    # Raised after the commit, so a wrong try is still counted.
    raise failure or _bad(500, "internal_error", "Something went wrong.")


async def stop(
    database: Database, user_id: uuid.UUID, now: datetime | None = None
) -> WhatsappState:
    """Opt out. The number stays, so turning alerts back on is one tap."""
    moment = now or datetime.now(UTC)
    async with AsyncSession(database.engine) as session, session.begin():
        row = await session.get(WhatsappContact, user_id, with_for_update=True)
        if row is None:
            return await _state(session, user_id, None, moment)
        if row.status == "verified":
            row.status = "stopped"
            row.stopped_at = moment
            row.updated_at = moment
        return await _state(session, user_id, row, moment)


async def resume(
    database: Database, user_id: uuid.UUID, now: datetime | None = None
) -> WhatsappState:
    """Turn alerts back on for a number that was confirmed before."""
    moment = now or datetime.now(UTC)
    async with AsyncSession(database.engine) as session, session.begin():
        if await plan_of(session, user_id, moment) == "free":
            raise PlanRequiredError("WhatsApp alerts are part of the paid passes.")
        row = await session.get(WhatsappContact, user_id, with_for_update=True)
        if row is None or row.status != "stopped" or row.verified_at is None:
            raise _bad(409, "not_stopped", "There is nothing to turn back on.")
        row.status = "verified"
        row.stopped_at = None
        row.updated_at = moment
        return await _state(session, user_id, row, moment)


async def remove(database: Database, user_id: uuid.UUID) -> WhatsappState:
    """Forget the number altogether."""
    async with AsyncSession(database.engine) as session, session.begin():
        row = await session.get(WhatsappContact, user_id, with_for_update=True)
        if row is not None:
            await session.delete(row)
        return await _state(session, user_id, None)
