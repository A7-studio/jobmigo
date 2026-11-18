"""Mark the saved job at an application page's address as applied.

The browser extension offers this after the person has submitted a form themselves.
A job they did not save is "not matched", never an error. Nothing here logs the address.
"""

import uuid
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.jobs.models import MAX_URL_CHARS, url_key
from engine.jobs.resume_for_url import _find_job
from engine.profile.service import _validated


class AppliedIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=1, max_length=MAX_URL_CHARS)


class AppliedOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    matched: bool
    job_id: uuid.UUID | None = Field(default=None, serialization_alias="jobId")
    company: str | None = None
    title: str | None = None
    # True when the job was already past "saved/preparing" and nothing changed.
    already: bool = False


async def applied_for_url(
    *, user_id: uuid.UUID, body: dict[str, object], database: Database
) -> AppliedOut:
    wanted = _validated(AppliedIn, body)
    try:
        key = url_key(wanted.url)
    except ValueError:
        return AppliedOut(matched=False)
    if key is None or not urlsplit(key).hostname:
        return AppliedOut(matched=False)
    async with AsyncSession(database.engine) as session:
        job = await _find_job(session, user_id, key)
        if job is None:
            return AppliedOut(matched=False)
        # Never move a job backwards: interviewing, offer and closed stay as they are.
        found = (job.id, job.company, job.title)
        already = job.stage not in ("saved", "preparing")
        if not already:
            job.stage = "applied"
            job.stage_changed_at = func.now()
            if job.applied_at is None:
                job.applied_at = func.now()
            job.updated_at = func.now()
            await session.commit()
        job_id, company, title = found
        return AppliedOut(
            matched=True,
            job_id=job_id,
            company=company,
            title=title,
            already=already,
        )
