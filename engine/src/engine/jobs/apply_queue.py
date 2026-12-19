"""The apply queue: jobs that are ready to apply to, and the form each one leads to.

A job is ready when a CV has been made for it and the person has not applied or set it
aside. A job saved from a job board leads to a form at another address; once the person
confirms that form is for this job, its address is kept, so the CV, drafted answers and
"mark as applied" find the job from the form. Nothing here submits anything.
"""

import uuid
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Integer, case, func, select, update
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from engine.cv.service import not_found
from engine.db import Database
from engine.jobs.models import MAX_URL_CHARS, url_key
from engine.models import Job, KitVersion, Preparation
from engine.profile.service import _validated, invalid

LIMIT = 50


class QueueItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    job_id: uuid.UUID = Field(serialization_alias="jobId")
    title: str
    company: str
    location: str | None
    url: str
    band: str | None
    # The CV still has statements to fix, so it cannot be attached yet.
    fix_first: bool = Field(serialization_alias="fixFirst")


class ApplyLinkIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=1, max_length=MAX_URL_CHARS)


class ApplyLinkOut(BaseModel):
    linked: bool


async def apply_queue(*, user_id: uuid.UUID, database: Database) -> list[QueueItem]:
    newest_cv = (
        select(
            KitVersion.job_id,
            func.coalesce(
                KitVersion.fact_check["flagged"].astext.cast(Integer), 0
            ).label("flagged"),
        )
        .ext(distinct_on(KitVersion.job_id))
        .where(KitVersion.user_id == user_id, KitVersion.doc_type == "cv")
        .order_by(
            KitVersion.job_id,
            KitVersion.created_at.desc(),
            KitVersion.version.desc(),
        )
        .subquery()
    )
    best_first = case(
        {"strong": 0, "good": 1, "stretch": 2, "poor": 3},
        value=Preparation.band,
        else_=2,
    )
    async with AsyncSession(database.engine) as session:
        rows = (
            await session.execute(
                select(Job, Preparation.band, newest_cv.c.flagged)
                .join(newest_cv, newest_cv.c.job_id == Job.id)
                .outerjoin(Preparation, Preparation.job_id == Job.id)
                .where(
                    Job.user_id == user_id,
                    Job.kind == "job",
                    Job.status == "saved",
                    Job.stage.in_(("saved", "preparing")),
                    Job.source_url.is_not(None),
                    func.coalesce(Preparation.status, "ready") != "running",
                )
                .order_by(
                    Job.priority.asc().nulls_last(),
                    best_first,
                    Job.created_at.desc(),
                    Job.id,
                )
                .limit(LIMIT)
            )
        ).all()
        return [
            QueueItem(
                job_id=job.id,
                title=job.title,
                company=job.company,
                location=job.location,
                url=job.source_url,
                band=band,
                fix_first=flagged > 0,
            )
            for job, band, flagged in rows
        ]


async def link_form(
    *,
    user_id: uuid.UUID,
    job_id: str,
    body: dict[str, object],
    database: Database,
) -> ApplyLinkOut:
    """Keep the form's address on the job. A form belongs to one of a person's jobs."""
    try:
        wanted = uuid.UUID(job_id)
    except ValueError:
        raise not_found() from None
    parsed = _validated(ApplyLinkIn, body)
    try:
        key = url_key(parsed.url)
    except ValueError:
        raise invalid() from None
    if key is None or not urlsplit(key).hostname:
        raise invalid()
    async with AsyncSession(database.engine) as session, session.begin():
        # One change at a time per person: moving a form between jobs is two writes.
        await session.execute(
            select(func.pg_advisory_xact_lock(func.hashtext(f"apply:{user_id}")))
        )
        job = await session.scalar(
            select(Job).where(Job.id == wanted, Job.user_id == user_id)
        )
        if job is None:
            raise not_found()
        await session.execute(
            update(Job)
            .where(Job.user_id == user_id, Job.apply_url_key == key, Job.id != wanted)
            .values(apply_url_key=None)
        )
        job.apply_url_key = key
    return ApplyLinkOut(linked=True)
