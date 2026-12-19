"""The CV for the job a person has open on an application form.

The browser extension sends the address of the form's page. If the person saved that
job, this finds its newest CV and builds a PDF from it, exactly as the download button
does: a paid pass is needed, and a CV with statements still flagged is refused. A job
the person did not save is simply "not matched", never an error. Nothing here logs the
address or any text.
"""

import uuid
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.jobs import kitting
from engine.jobs.models import MAX_URL_CHARS, url_key
from engine.models import Job, KitVersion
from engine.profile.service import _validated


class ResumeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=1, max_length=MAX_URL_CHARS)
    name: str = Field(min_length=1, max_length=80)
    contact: str = Field(default="", max_length=200)


class ResumeOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    matched: bool
    job_id: uuid.UUID | None = Field(default=None, serialization_alias="jobId")
    company: str | None = None
    title: str | None = None
    # A saved job can exist without a CV made for it yet.
    has_cv: bool = Field(default=False, serialization_alias="hasCv")
    file: kitting.ExportOut | None = None


async def _find_job(session: AsyncSession, user_id: uuid.UUID, key: str) -> Job | None:
    """The saved job at this address; a page may add query parameters of its own.

    A form the person confirmed for a job wins, and only its exact address counts: some
    forms tell jobs apart by a query parameter alone.
    """
    confirmed = await session.scalar(
        select(Job).where(Job.user_id == user_id, Job.apply_url_key == key)
    )
    if confirmed is not None:
        return confirmed
    path_only = key.split("?", 1)[0]
    return await session.scalar(
        select(Job)
        .where(
            Job.user_id == user_id,
            or_(Job.url_key == key, Job.url_key == path_only),
        )
        .order_by(Job.created_at.desc())
        .limit(1)
    ) or await session.scalar(
        select(Job)
        .where(Job.user_id == user_id, Job.url_key.like(f"{path_only}?%"))
        .order_by(Job.created_at.desc())
        .limit(1)
    )


async def resume_for_url(
    *, user_id: uuid.UUID, body: dict[str, object], database: Database
) -> ResumeOut:
    wanted = _validated(ResumeIn, body)
    try:
        key = url_key(wanted.url)
    except ValueError:
        return ResumeOut(matched=False)
    if key is None or not urlsplit(key).hostname:
        return ResumeOut(matched=False)
    async with AsyncSession(database.engine) as session:
        job = await _find_job(session, user_id, key)
        if job is None:
            return ResumeOut(matched=False)
        kit = await session.scalar(
            select(KitVersion)
            .where(
                KitVersion.user_id == user_id,
                KitVersion.job_id == job.id,
                KitVersion.doc_type == "cv",
            )
            .order_by(KitVersion.created_at.desc(), KitVersion.version.desc())
            .limit(1)
        )
        found = (job.id, job.company, job.title, kit.id if kit else None)
    job_id, company, title, kit_id = found
    if kit_id is None:
        return ResumeOut(matched=True, job_id=job_id, company=company, title=title)
    file = await kitting.export_kit(
        user_id=user_id,
        job_id=str(job_id),
        kit_id=str(kit_id),
        body={"format": "pdf", "name": wanted.name, "contact": wanted.contact},
        database=database,
    )
    return ResumeOut(
        matched=True,
        job_id=job_id,
        company=company,
        title=title,
        has_cv=True,
        file=file,
    )
