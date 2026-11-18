"""Application details: the contact facts and standard answers forms ask for.

These are typed by the person and never guessed. Text is cleaned and bounded like the
rest of the profile; links must be http(s). Nothing here is logged.
"""

import re
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    ValidationError,
)
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.models import ApplicationDetails
from engine.profile.service import invalid

PHONE = re.compile(r"^\+?[0-9 ()\-]{7,20}$")
URL = re.compile(r"^https?://[^\s]{3,200}$", re.IGNORECASE)


def _clean(value: object) -> object:
    """Trim; an empty string means 'not given'."""
    if isinstance(value, str):
        value = " ".join(value.split())
        return value or None
    return value


def _check(pattern: re.Pattern[str]) -> BeforeValidator:
    def run(value: object) -> object:
        value = _clean(value)
        if value is not None and not (isinstance(value, str) and pattern.match(value)):
            raise ValueError("invalid")
        return value

    return BeforeValidator(run)


def _text(limit: int) -> BeforeValidator:
    def run(value: object) -> object:
        value = _clean(value)
        if value is not None and not (isinstance(value, str) and len(value) <= limit):
            raise ValueError("too long")
        return value

    return BeforeValidator(run)


Short = Annotated[str | None, _text(120)]
Long = Annotated[str | None, _text(600)]
Phone = Annotated[str | None, _check(PHONE)]
Link = Annotated[str | None, _check(URL)]


class DetailsIn(BaseModel):
    """Every field is optional: a form asks only for what it needs."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    phone: Phone = None
    city: Short = None
    country: Short = None
    linkedin_url: Link = Field(default=None, alias="linkedinUrl")
    website_url: Link = Field(default=None, alias="websiteUrl")
    github_url: Link = Field(default=None, alias="githubUrl")
    # Standard answers, each the person's own choice.
    authorized_to_work: Long = Field(default=None, alias="authorizedToWork")
    needs_sponsorship: Literal["yes", "no"] | None = Field(
        default=None, alias="needsSponsorship"
    )
    willing_to_relocate: Literal["yes", "no"] | None = Field(
        default=None, alias="willingToRelocate"
    )
    notice_period: Short = Field(default=None, alias="noticePeriod")
    salary_expectation: Short = Field(default=None, alias="salaryExpectation")
    how_heard: Short = Field(default=None, alias="howHeard")


class DetailsOut(DetailsIn):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")


def to_stored(details: DetailsIn) -> dict[str, str]:
    """Only the fields the person gave, under their camelCase names."""
    return details.model_dump(by_alias=True, exclude_none=True)


async def read_details(session: AsyncSession, user_id: object) -> DetailsOut:
    row = await session.get(ApplicationDetails, user_id)
    if row is None:
        return DetailsOut()
    try:
        return DetailsOut.model_validate(row.data)
    except ValidationError:
        return DetailsOut()


async def get_details(*, user_id: object, database: Database) -> DetailsOut:
    async with AsyncSession(database.engine) as session:
        return await read_details(session, user_id)


async def put_details(
    *, user_id: object, body: dict[str, object], database: Database
) -> DetailsOut:
    """Replace the person's details with exactly what they sent."""
    try:
        details = DetailsIn.model_validate(body)
    except ValidationError:
        raise invalid() from None
    stored = to_stored(details)
    async with AsyncSession(database.engine) as session:
        statement = insert(ApplicationDetails).values(user_id=user_id, data=stored)
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=[ApplicationDetails.user_id],
                set_={"data": stored, "updated_at": func.now()},
            )
        )
        await session.commit()
        return await read_details(session, user_id)
