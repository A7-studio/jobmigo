"""Draft, edit and log messages to contacts. Every statement filters on the user id."""

import uuid
from datetime import date
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.config import Env
from engine.ai.provider import AiProvider
from engine.cv.service import not_found
from engine.db import Database
from engine.errors import ApiError
from engine.jobs import sequence
from engine.jobs.eval_evidence import load_facts
from engine.models import Contact, Job, Outreach
from engine.profile.service import _validated, latest_profile
from engine.research import outreach
from engine.research.models import (
    OutreachIn,
    OutreachOut,
    OutreachPatch,
    OutreachSummary,
    outreach_out,
)
from engine.research.service import _id, _job

MAX_PER_JOB = 20


async def draft(
    *,
    user_id: uuid.UUID,
    job_id: str,
    contact_id: str,
    body: dict[str, Any],
    database: Database,
    env: Env | None = None,
    provider: AiProvider | None = None,
) -> OutreachOut:
    """Write a draft for a contact the person has confirmed."""
    parsed = _validated(OutreachIn, body)
    async with AsyncSession(database.engine) as session:
        job = await _job(session, user_id, job_id)
        person = await session.scalar(
            select(Contact).where(
                Contact.id == _id(contact_id),
                Contact.job_id == job.id,
                Contact.user_id == user_id,
            )
        )
        if person is None:
            raise not_found()
        if not person.confirmed:
            raise ApiError(
                409,
                "contact_not_confirmed",
                "Confirm this person first. We only write to people you confirmed.",
            )
        count = await session.scalar(
            select(func.count()).select_from(Outreach).where(Outreach.job_id == job.id)
        )
        if (count or 0) >= MAX_PER_JOB:
            raise ApiError(
                422, "limit_reached", "That is as many drafts as one job holds."
            )
        profile = await latest_profile(session, user_id)
        facts = await load_facts(session, user_id, profile.id) if profile else []
        if profile is None or not facts:
            raise ApiError(
                409, "no_confirmed_profile", "Confirm some of your profile first."
            )
        step = None
        if parsed.kind == "follow_up":
            done = await session.scalar(
                select(func.count())
                .select_from(Outreach)
                .where(
                    Outreach.job_id == job.id,
                    Outreach.kind == "follow_up",
                    Outreach.status == "sent",
                )
            )
            step = min((done or 0) + 1, sequence.STEPS)
        task_input = outreach.DraftInput(
            kind=parsed.kind,
            step=step,
            referred_by=parsed.referred_by,
            channel=parsed.channel,
            title=job.title,
            company=job.company,
            description=job.description[: outreach.MAX_POSTING_CHARS],
            contact_name=person.name,
            contact_role=person.role,
            facts=[outreach.FactIn(label=f.label, text=f.text) for f in facts],
        )
        wanted_job, wanted_contact = job.id, person.id
        session.expunge_all()
    subject, text, check = await outreach.write_draft(
        task_input,
        facts,
        user_id=user_id,
        database=database,
        env=env,
        provider=provider,
    )
    async with AsyncSession(database.engine) as session:
        await _job(session, user_id, job_id)  # still theirs, still there
        row = Outreach(
            user_id=user_id,
            job_id=wanted_job,
            contact_id=wanted_contact,
            kind=parsed.kind,
            channel=parsed.channel,
            subject=subject,
            body=text,
            check=check,
        )
        session.add(row)
        await session.commit()
        await session.refresh(row)
        return outreach_out(row)


async def update(
    *,
    user_id: uuid.UUID,
    job_id: str,
    outreach_id: str,
    body: dict[str, Any],
    database: Database,
) -> OutreachOut:
    parsed = _validated(OutreachPatch, body)
    async with AsyncSession(database.engine) as session:
        job = await _job(session, user_id, job_id)
        row = (
            await session.execute(
                select(Outreach)
                .where(
                    Outreach.id == _id(outreach_id),
                    Outreach.job_id == job.id,
                    Outreach.user_id == user_id,
                )
                .with_for_update()
            )
        ).scalar_one_or_none()
        if row is None:
            raise not_found()
        sent = parsed.model_fields_set
        if ("body" in sent or "subject" in sent) and row.status == "sent":
            raise ApiError(
                422, "already_sent", "A message you have sent cannot be edited."
            )
        if "body" in sent and parsed.body is not None:
            profile = await latest_profile(session, user_id)
            facts = await load_facts(session, user_id, profile.id) if profile else []
            by_id = {str(f.id): f.label for f in facts}
            labels = [
                by_id[s["id"]]
                for s in (row.check or {}).get("sources", [])
                if s.get("id") in by_id
            ]
            row.body = parsed.body
            row.check = outreach.check(parsed.body, labels, facts)
            row.edited = True
        if "subject" in sent:
            row.subject = (parsed.subject or "")[: outreach.MAX_SUBJECT_CHARS] or None
        if (
            "status" in sent
            and parsed.status is not None
            and row.status != parsed.status
        ):
            row.status = parsed.status
            row.sent_at = func.now() if parsed.status == "sent" else None
            if parsed.status == "draft":
                row.replied_at = None
            else:
                await _schedule_next(session, job, row)
        if "replied" in sent:
            if parsed.replied and row.status != "sent":
                raise ApiError(
                    422, "not_sent", "Only a message you have sent can get a reply."
                )
            if not parsed.replied:
                row.replied_at = None
            elif row.replied_at is None:
                row.replied_at = func.now()
        await session.commit()
        await session.refresh(row)
        return outreach_out(row)


async def _schedule_next(session: AsyncSession, job: Job, row: Outreach) -> None:
    """Move the job's follow-up day to the next message of the sequence.

    The first introduction starts it; each follow-up sent moves it on; the final one
    clears the day. A job that has an answer, or is closed or won, is left alone.
    """
    if job.replied_at is not None or job.stage in ("closed", "offer"):
        return
    today = date.today()
    if row.kind == "intro":
        sent_before = await session.scalar(
            select(func.count())
            .select_from(Outreach)
            .where(
                Outreach.job_id == job.id,
                Outreach.status == "sent",
                Outreach.kind == "follow_up",
            )
        )
        if sent_before:
            return
        job.follow_up_on = sequence.next_due(0, today)
    elif row.kind == "follow_up":
        count = await session.scalar(
            select(func.count())
            .select_from(Outreach)
            .where(
                Outreach.job_id == job.id,
                Outreach.status == "sent",
                Outreach.kind == "follow_up",
                Outreach.id != row.id,
            )
        )
        job.follow_up_on = sequence.next_due((count or 0) + 1, today)
    else:
        return
    job.updated_at = func.now()


async def remove(
    *, user_id: uuid.UUID, job_id: str, outreach_id: str, database: Database
) -> None:
    async with AsyncSession(database.engine) as session:
        job = await _job(session, user_id, job_id)
        row = await session.scalar(
            select(Outreach).where(
                Outreach.id == _id(outreach_id),
                Outreach.job_id == job.id,
                Outreach.user_id == user_id,
            )
        )
        if row is None:
            raise not_found()
        await session.delete(row)
        await session.commit()


async def summary(*, user_id: uuid.UUID, database: Database) -> OutreachSummary:
    """How many messages this person has sent, and how many were answered."""
    async with AsyncSession(database.engine) as session:
        sent, replied = (
            await session.execute(
                select(func.count(), func.count(Outreach.replied_at)).where(
                    Outreach.user_id == user_id, Outreach.status == "sent"
                )
            )
        ).one()
    return OutreachSummary(sent=sent, replied=replied)
