"""Briefs and contacts for one saved job. Every statement filters on the user id."""

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from engine import quota
from engine.ai.config import Env
from engine.ai.provider import AiProvider
from engine.cv.service import not_found
from engine.db import Database
from engine.discovery import sources
from engine.discovery.service import EVERYONE, _month
from engine.errors import ApiError
from engine.jobs.models import url_key
from engine.models import CompanyBrief, Contact, Job, Outreach, SourceCall
from engine.profile.service import _validated
from engine.research import brief as brief_task
from engine.research import hunter
from engine.research.models import (
    MAX_CONTACTS,
    BriefOut,
    ContactIn,
    ContactOut,
    ContactPatch,
    HunterOut,
    ResearchOut,
    contact_out,
    outreach_out,
)


def _id(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError:
        raise not_found() from None


async def _job(session: AsyncSession, user_id: uuid.UUID, job_id: str) -> Job:
    job = await session.scalar(
        select(Job).where(Job.id == _id(job_id), Job.user_id == user_id)
    )
    if job is None:
        raise not_found()
    return job


async def _used(session: AsyncSession, who: uuid.UUID) -> int:
    used = await session.scalar(
        select(SourceCall.calls).where(
            SourceCall.user_id == who,
            SourceCall.source == "hunter",
            SourceCall.month == _month(),
        )
    )
    return used or 0


async def get_research(
    *,
    user_id: uuid.UUID,
    job_id: str,
    database: Database,
    hunter_key: str | None = None,
) -> ResearchOut:
    async with AsyncSession(database.engine) as session:
        job = await _job(session, user_id, job_id)
        stored = await session.scalar(
            select(CompanyBrief).where(
                CompanyBrief.job_id == job.id, CompanyBrief.user_id == user_id
            )
        )
        rows = (
            (
                await session.execute(
                    select(Contact)
                    .where(Contact.job_id == job.id, Contact.user_id == user_id)
                    .order_by(Contact.created_at, Contact.id)
                )
            )
            .scalars()
            .all()
        )
        sent = (
            (
                await session.execute(
                    select(Outreach)
                    .where(Outreach.job_id == job.id, Outreach.user_id == user_id)
                    .order_by(Outreach.created_at.desc(), Outreach.id)
                )
            )
            .scalars()
            .all()
        )
        return ResearchOut(
            brief=BriefOut.model_validate(stored.brief) if stored else None,
            contacts=[contact_out(r) for r in rows],
            outreach=[outreach_out(r) for r in sent],
            hunter=HunterOut(
                available=bool(hunter_key),
                used=await _used(session, EVERYONE),
                limit=hunter.HUNTER_MONTHLY_LIMIT,
            ),
        )


async def make_brief(
    *,
    user_id: uuid.UUID,
    job_id: str,
    database: Database,
    env: Env | None = None,
    provider: AiProvider | None = None,
) -> BriefOut:
    """Write (or rewrite) the brief from the job's own posting."""
    async with AsyncSession(database.engine) as session:
        job = await _job(session, user_id, job_id)
        posting = brief_task.BriefInput(
            title=job.title,
            company=job.company,
            location=job.location,
            description=job.description[: brief_task.MAX_POSTING_CHARS],
        )
        wanted = job.id
    written = await brief_task.write_brief(
        posting, user_id=user_id, database=database, env=env, provider=provider
    )
    async with AsyncSession(database.engine) as session:
        await _job(session, user_id, job_id)  # still theirs, still there
        await session.execute(
            insert(CompanyBrief)
            .values(
                user_id=user_id,
                job_id=wanted,
                brief=written,
                prompt_version=brief_task.PROMPT_VERSION,
            )
            .on_conflict_do_update(
                index_elements=[CompanyBrief.job_id],
                set_={
                    "brief": written,
                    "prompt_version": brief_task.PROMPT_VERSION,
                    "created_at": func.now(),
                },
            )
        )
        await session.commit()
    return BriefOut.model_validate(written)


async def _count(session: AsyncSession, job_id: uuid.UUID) -> int:
    return (
        await session.scalar(
            select(func.count()).select_from(Contact).where(Contact.job_id == job_id)
        )
        or 0
    )


def _exists() -> ApiError:
    return ApiError(409, "already_exists", "You already have someone with that name.")


async def add_contact(
    *, user_id: uuid.UUID, job_id: str, body: dict[str, Any], database: Database
) -> ContactOut:
    parsed = _validated(ContactIn, body)
    async with AsyncSession(database.engine) as session:
        job = await _job(session, user_id, job_id)
        await session.execute(
            select(func.pg_advisory_xact_lock(func.hashtext(f"contact:{job.id}")))
        )
        if await _count(session, job.id) >= MAX_CONTACTS:
            raise ApiError(
                422, "limit_reached", "That is as many people as one job holds."
            )
        row = Contact(
            user_id=user_id,
            job_id=job.id,
            name=parsed.name,
            role=parsed.role,
            email=parsed.email,
            link=parsed.link,
            source="manual",
            note=parsed.note,
            # You typed them in yourself, so they are yours to confirm already.
            confirmed=True,
        )
        session.add(row)
        try:
            await session.commit()
        except IntegrityError:
            raise _exists() from None
        await session.refresh(row)
        return contact_out(row)


async def _owned_contact(
    session: AsyncSession, user_id: uuid.UUID, job_id: str, contact_id: str
) -> Contact:
    job = await _job(session, user_id, job_id)
    row = (
        await session.execute(
            select(Contact)
            .where(
                Contact.id == _id(contact_id),
                Contact.job_id == job.id,
                Contact.user_id == user_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise not_found()
    return row


async def update_contact(
    *,
    user_id: uuid.UUID,
    job_id: str,
    contact_id: str,
    body: dict[str, Any],
    database: Database,
) -> ContactOut:
    parsed = _validated(ContactPatch, body)
    async with AsyncSession(database.engine) as session:
        row = await _owned_contact(session, user_id, job_id, contact_id)
        sent = parsed.model_fields_set
        if "name" in sent and parsed.name is not None:
            row.name = parsed.name
        for field in ("role", "email", "link"):
            if field in sent:
                setattr(row, field, getattr(parsed, field))
                if field == "email":
                    # A typed address is no longer Hunter's with Hunter's confidence.
                    row.email_confidence = None
        if "note" in sent and parsed.note is not None:
            row.note = parsed.note
        if "confirmed" in sent and parsed.confirmed is not None:
            row.confirmed = parsed.confirmed
        try:
            await session.commit()
        except IntegrityError:
            raise _exists() from None
        await session.refresh(row)
        return contact_out(row)


async def delete_contact(
    *, user_id: uuid.UUID, job_id: str, contact_id: str, database: Database
) -> None:
    async with AsyncSession(database.engine) as session:
        row = await _owned_contact(session, user_id, job_id, contact_id)
        await session.delete(row)
        await session.commit()


async def find_contacts(
    *,
    user_id: uuid.UUID,
    job_id: str,
    database: Database,
    hunter_key: str | None,
    get: sources.Getter | None = None,
) -> list[ContactOut]:
    """Ask Hunter for hiring contacts at the job's company. They come unconfirmed."""
    if not hunter_key:
        raise ApiError(
            409, "hunter_not_configured", "Contact lookup is not switched on."
        )
    async with AsyncSession(database.engine) as session:
        job = await _job(session, user_id, job_id)
        company, wanted = job.company, job.id
        mine = await _used(session, user_id)
        used = max(mine, await _used(session, EVERYONE))
        share = hunter.PER_PERSON.get(
            await quota.plan_of(session, user_id), hunter.PER_PERSON["free"]
        )
        if used >= hunter.HUNTER_MONTHLY_LIMIT or mine >= share:
            raise ApiError(
                429, "limit_reached", "This month's contact lookups are used."
            )
    inner = get or sources.http_get

    async def counted(url: str) -> Any:
        data = await inner(url)
        # Only a lookup Hunter answered uses a credit.
        async with AsyncSession(database.engine) as session:
            for who in (user_id, EVERYONE):
                await session.execute(
                    insert(SourceCall)
                    .values(user_id=who, source="hunter", month=_month(), calls=1)
                    .on_conflict_do_update(
                        index_elements=["user_id", "source", "month"],
                        set_={"calls": SourceCall.calls + 1},
                    )
                )
            await session.commit()
        return data

    try:
        found = await hunter.search(counted, hunter_key, company)
    except sources.FeedError:
        raise ApiError(
            502, "lookup_failed", "We could not look up contacts just now."
        ) from None
    out: list[ContactOut] = []
    async with AsyncSession(database.engine) as session:
        await session.execute(
            select(func.pg_advisory_xact_lock(func.hashtext(f"contact:{wanted}")))
        )
        room = MAX_CONTACTS - await _count(session, wanted)
        for person in found:
            if room <= 0:
                break
            link = None
            if person.source_url:
                try:
                    url_key(person.source_url)
                    link = person.source_url
                except ValueError:
                    link = None
            row = Contact(
                user_id=user_id,
                job_id=wanted,
                name=person.name,
                role=person.role,
                email=person.email,
                email_confidence=person.confidence,
                source="hunter",
                source_url=link,
                confirmed=False,
            )
            try:
                async with session.begin_nested():
                    session.add(row)
                    await session.flush()
            except IntegrityError:  # someone of that name is already listed
                continue
            room -= 1
            out.append(contact_out(row))
        await session.commit()
    return out
