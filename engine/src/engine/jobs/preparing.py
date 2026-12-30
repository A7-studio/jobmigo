"""Get a job ready in the background: the fit check, then the CV and letter.

The person never has to find the right button. Keeping a job, or opening one that has
not been looked at, starts this. It runs the fit check first. A strong or good fit goes
straight on to write the CV and letter. A stretch or weak fit stops and asks, because
writing a whole application for a job the person may not want costs time and money.
Nothing is ever sent or submitted for the person.
"""

import asyncio
import logging
import uuid
from collections.abc import Sequence
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Integer, func, select, update
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from engine.cv.service import not_found
from engine.db import Database
from engine.errors import ApiError
from engine.jobs import evaluating, kitting
from engine.models import Job, KitVersion, Preparation, Track
from engine.profile.service import _validated

log = logging.getLogger("engine")

# At most this many preparations call the model at once, across everyone.
MAX_AT_ONCE = 3
ASK_FIRST = ("stretch", "poor")
# One person cannot fill the queue and make everyone else wait.
MAX_RUNNING_PER_PERSON = 4


class PrepareIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=False)

    track_id: uuid.UUID | None = Field(default=None, alias="trackId")
    # The person has seen a stretch or weak verdict and wants the documents anyway.
    anyway: bool = False


class PreparationOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    job_id: uuid.UUID = Field(serialization_alias="jobId")
    track_id: uuid.UUID = Field(serialization_alias="trackId")
    status: Literal["running", "ready", "needs_decision", "needs_profile", "failed"]
    step: Literal["fit", "kit", "done"]
    band: str | None
    code: str | None


class PreparationItem(PreparationOut):
    title: str
    company: str
    # Statements the person must fix before the documents can be downloaded.
    to_fix: int = Field(default=0, serialization_alias="toFix")
    updated_at: str = Field(serialization_alias="updatedAt")


def _out(row: Preparation) -> PreparationOut:
    return PreparationOut(
        job_id=row.job_id,
        track_id=row.track_id,
        status=row.status,
        step=row.step,
        band=row.band,
        code=row.code,
    )


class PrepareJobs:
    """The running preparations, kept so they are not garbage collected."""

    def __init__(self, database: Database) -> None:
        self._database = database
        self._tasks: dict[asyncio.Task[None], uuid.UUID] = {}
        self._gate = asyncio.Semaphore(MAX_AT_ONCE)

    def start(
        self, user_id: uuid.UUID, job_id: uuid.UUID, track_id: uuid.UUID, anyway: bool
    ) -> None:
        task = asyncio.create_task(self._run(user_id, job_id, track_id, anyway))
        self._tasks[task] = user_id
        task.add_done_callback(lambda done: self._tasks.pop(done, None))

    async def _run(
        self, user_id: uuid.UUID, job_id: uuid.UUID, track_id: uuid.UUID, anyway: bool
    ) -> None:
        async with self._gate:
            try:
                await run_preparation(
                    user_id=user_id,
                    job_id=job_id,
                    track_id=track_id,
                    anyway=anyway,
                    database=self._database,
                )
            except Exception:
                log.exception("preparation failed")
                await _set(
                    self._database,
                    user_id,
                    job_id,
                    status="failed",
                    code="unexpected",
                )

    async def cancel(self, user_id: uuid.UUID) -> None:
        """Stop this person's preparations and wait: they send and write no more."""
        await _stop([task for task, owner in self._tasks.items() if owner == user_id])
        # Should whatever follows fail, the page offers a retry.
        await sweep_interrupted(self._database, user_id)

    async def shutdown(self) -> None:
        await _stop(list(self._tasks))


async def _stop(tasks: Sequence[asyncio.Task[None]]) -> None:
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


async def _set(
    database: Database, user_id: uuid.UUID, job_id: uuid.UUID, **values: Any
) -> None:
    async with AsyncSession(database.engine) as session:
        await session.execute(
            update(Preparation)
            .where(Preparation.job_id == job_id, Preparation.user_id == user_id)
            .values(**values, updated_at=func.now())
        )
        await session.commit()


async def run_preparation(
    *,
    user_id: uuid.UUID,
    job_id: uuid.UUID,
    track_id: uuid.UUID,
    anyway: bool,
    database: Database,
) -> None:
    """Fit check, then (when it is a fit, or the person said so) the documents."""
    try:
        verdict = await evaluating.evaluate_job(
            user_id=user_id,
            job_id=str(job_id),
            body={"trackId": str(track_id)},
            database=database,
        )
    except ApiError as error:
        if error.code == "no_confirmed_profile":
            await _set(
                database, user_id, job_id, status="needs_profile", code=error.code
            )
        else:
            await _set(database, user_id, job_id, status="failed", code=error.code)
        return
    if verdict.band in ASK_FIRST and not anyway:
        await _set(
            database,
            user_id,
            job_id,
            status="needs_decision",
            band=verdict.band,
            code=None,
        )
        return
    await _set(database, user_id, job_id, step="kit", band=verdict.band)
    try:
        await kitting.generate_kit(
            user_id=user_id,
            job_id=str(job_id),
            body={"trackId": str(track_id)},
            database=database,
        )
    except ApiError as error:
        await _set(database, user_id, job_id, status="failed", code=error.code)
        return
    await _set(database, user_id, job_id, status="ready", step="done", code=None)


async def start_preparation(
    *,
    user_id: uuid.UUID,
    job_id: str,
    body: dict[str, Any],
    database: Database,
    jobs: PrepareJobs,
) -> PreparationOut:
    """Start getting a job ready. Safe to call again: a running one is left alone."""
    try:
        wanted = uuid.UUID(job_id)
    except ValueError:
        raise not_found() from None
    parsed: PrepareIn = _validated(PrepareIn, body)
    async with AsyncSession(database.engine) as session:
        job = await session.scalar(
            select(Job).where(Job.id == wanted, Job.user_id == user_id)
        )
        if job is None:
            raise not_found()
        if parsed.track_id is not None:
            track = await session.scalar(
                select(Track).where(
                    Track.id == parsed.track_id, Track.user_id == user_id
                )
            )
            if track is None:
                raise not_found()
        else:
            track = await session.scalar(
                select(Track)
                .where(Track.user_id == user_id, Track.kind == job.kind)
                .order_by(Track.name)
                .limit(1)
            )
            if track is None:
                raise ApiError(
                    409, "no_track", "Say what you are looking for, then try again."
                )
        if track.kind != job.kind:
            raise ApiError(
                422, "wrong_type", "That track is for a different type of work."
            )
        track_id = track.id
        # Two starts at once must not both create the row.
        await session.execute(
            select(func.pg_advisory_xact_lock(func.hashtext(f"prepare:{wanted}")))
        )
        row = await session.scalar(
            select(Preparation).where(Preparation.job_id == wanted).with_for_update()
        )
        if row is not None and row.status == "running":
            return _out(row)
        if (
            row is not None
            and row.status == "ready"
            and row.track_id == track_id
            and not parsed.anyway
        ):
            return _out(row)
        running = await session.scalar(
            select(func.count())
            .select_from(Preparation)
            .where(Preparation.user_id == user_id, Preparation.status == "running")
        )
        if (running or 0) >= MAX_RUNNING_PER_PERSON:
            raise ApiError(
                429,
                "too_many_running",
                "Wait for the jobs you started to finish getting ready.",
            )
        if row is None:
            row = Preparation(user_id=user_id, job_id=wanted, track_id=track_id)
            session.add(row)
        row.track_id = track_id
        row.status = "running"
        row.step = "fit"
        row.code = None
        row.updated_at = func.now()
        await session.commit()
        await session.refresh(row)
        out = _out(row)
    jobs.start(user_id, wanted, track_id, parsed.anyway)
    return out


async def get_preparation(
    *, user_id: uuid.UUID, job_id: str, database: Database
) -> PreparationOut | None:
    try:
        wanted = uuid.UUID(job_id)
    except ValueError:
        raise not_found() from None
    async with AsyncSession(database.engine) as session:
        row = await session.scalar(
            select(Preparation).where(
                Preparation.job_id == wanted, Preparation.user_id == user_id
            )
        )
        return _out(row) if row else None


async def recent_preparations(
    *, user_id: uuid.UUID, database: Database
) -> list[PreparationItem]:
    """The person's latest preparations, for the notifications and the home list."""
    newest = (
        select(
            KitVersion.job_id,
            KitVersion.track_id,
            func.coalesce(
                KitVersion.fact_check["flagged"].astext.cast(Integer), 0
            ).label("flagged"),
        )
        .ext(distinct_on(KitVersion.job_id, KitVersion.track_id, KitVersion.doc_type))
        # The answers are not downloaded with the CV and letter.
        .where(KitVersion.user_id == user_id, KitVersion.doc_type != "answers")
        .order_by(
            KitVersion.job_id,
            KitVersion.track_id,
            KitVersion.doc_type,
            KitVersion.version.desc(),
        )
        .subquery()
    )
    to_fix = (
        select(func.coalesce(func.sum(newest.c.flagged), 0))
        .where(
            newest.c.job_id == Preparation.job_id,
            newest.c.track_id == Preparation.track_id,
        )
        .scalar_subquery()
    )
    async with AsyncSession(database.engine) as session:
        rows = (
            await session.execute(
                select(Preparation, Job.title, Job.company, to_fix)
                .join(Job, Job.id == Preparation.job_id)
                .where(Preparation.user_id == user_id, Job.user_id == user_id)
                .order_by(Preparation.updated_at.desc())
                .limit(20)
            )
        ).all()
        return [
            PreparationItem(
                **_out(p).model_dump(),
                title=title,
                company=company,
                to_fix=flagged,
                updated_at=p.updated_at.isoformat(),
            )
            for p, title, company, flagged in rows
        ]


async def sweep_interrupted(
    database: Database, user_id: uuid.UUID | None = None
) -> None:
    """Stopped work (a restart, or one person's): say so, to offer a retry."""
    statement = update(Preparation).where(Preparation.status == "running")
    if user_id is not None:
        statement = statement.where(Preparation.user_id == user_id)
    async with AsyncSession(database.engine) as session:
        await session.execute(
            statement.values(status="failed", code="interrupted", updated_at=func.now())
        )
        await session.commit()
