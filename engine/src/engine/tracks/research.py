"""Title research for one track: the picked postings, the background run, the result.

A person marks up to 25 saved jobs "I could do this job" and starts the research.
Each posting is read once (cached by the gateway), the items are grouped and counted,
and each top problem is matched against the person's facts: a confirmed fact makes it
covered, only an unconfirmed one makes it unconfirmed, and nothing makes it a gap.
Every statement filters on the user id. Nothing here logs a posting, a fact or a
result.
"""

import asyncio
import hashlib
import logging
import uuid
from collections.abc import Sequence
from dataclasses import replace
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from engine import quota
from engine.ai.config import Env
from engine.ai.errors import AiOutputInvalidError, PlanRequiredError
from engine.ai.gateway import run_task
from engine.ai.provider import AiProvider
from engine.cv.service import not_found
from engine.db import Database
from engine.errors import ApiError
from engine.jobs import eval_evidence
from engine.jobs.eval_evidence import Fact
from engine.models import (
    FACT_STATUSES,
    Job,
    Profile,
    TitlePick,
    TitleResearch,
    Track,
)
from engine.profile.service import latest_profile
from engine.tracks import research_ai
from engine.tracks.research_ai import Counted, Item

log = logging.getLogger("engine")

MAX_PICKS = 25
# At most this many research runs call the model at once, across everyone. One person's
# limit stays below it, so one person cannot hold every place.
MAX_AT_ONCE = 2
MAX_RUNNING_PER_PERSON = 1


class _Judged(eval_evidence.EvidenceOutput):
    """The verdicts must be there, so a reply of another shape is not cached as gaps."""

    judgements: list[eval_evidence.Judgement]


EVIDENCE_TASK = replace(
    eval_evidence.EVIDENCE_TASK,
    name="title-evidence",
    workflow="research",
    output_model=_Judged,
)

Coverage = Literal["covered", "unconfirmed", "gap"]


class _Out(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class SourceOut(_Out):
    job_id: uuid.UUID
    title: str | None = None
    company: str | None = None
    quote: str


class FactOut(_Out):
    kind: str
    id: uuid.UUID
    # Not stored: read from the profile each time, so a deleted fact is gone here too.
    text: str = ""


class ProblemOut(_Out):
    text: str
    count: int
    sources: list[SourceOut]
    coverage: Coverage
    facts: list[FactOut]


class SkillOut(_Out):
    text: str
    count: int
    sources: list[SourceOut]


class ResultOut(_Out):
    analysed: int
    picked: int
    problems: list[ProblemOut]
    skills: list[SkillOut]


class PickOut(_Out):
    job_id: uuid.UUID
    title: str
    company: str


class ResearchOut(_Out):
    track_id: uuid.UUID
    limit: int = MAX_PICKS
    picks: list[PickOut]
    status: Literal["none", "running", "ready", "failed"]
    code: str | None = None
    out_of_date: bool = False
    result: ResultOut | None = Field(default=None)


def _id(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError:
        raise not_found() from None


async def _owned_track(
    session: AsyncSession, user_id: uuid.UUID, track_id: str
) -> Track:
    track = await session.scalar(
        select(Track).where(Track.id == _id(track_id), Track.user_id == user_id)
    )
    if track is None:
        raise not_found()
    return track


async def _lock(session: AsyncSession, name: str) -> None:
    """Hold this name until the transaction ends, so such changes happen in turn."""
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtext(name))))


async def _picked(
    session: AsyncSession, user_id: uuid.UUID, track_id: uuid.UUID
) -> list[Job]:
    rows = await session.execute(
        select(Job)
        .join(TitlePick, TitlePick.job_id == Job.id)
        .join(Track, Track.id == TitlePick.track_id)
        .where(
            TitlePick.track_id == track_id,
            TitlePick.user_id == user_id,
            Job.user_id == user_id,
            Job.kind == Track.kind,
        )
        .order_by(TitlePick.created_at, TitlePick.id)
    )
    return list(rows.scalars())


def _input_key(jobs: Sequence[Job], profile: Profile | None) -> str:
    """Changes when the picked postings, their text or the profile change."""
    parts = sorted(
        f"{job.id}:{hashlib.sha256(job.description.encode()).hexdigest()}"
        for job in jobs
    )
    parts.append(f"{profile.id}:{profile.version}" if profile else "none")
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


def _unread(stored: dict[str, Any] | None) -> bool:
    """Whether some picked posting could not be read, so another try may add it."""
    return stored is not None and stored["analysed"] < stored["picked"]


async def add_pick(
    *, user_id: uuid.UUID, track_id: str, job_id: str, database: Database
) -> ResearchOut:
    wanted = _id(job_id)
    async with AsyncSession(database.engine) as session:
        track = await _owned_track(session, user_id, track_id)
        await _lock(session, f"research:{track.id}")
        job = await session.scalar(
            select(Job).where(Job.id == wanted, Job.user_id == user_id)
        )
        if job is None:
            raise not_found()
        if job.kind != track.kind:
            raise ApiError(422, "wrong_type", "That job is a different type of work.")
        picked = await _picked(session, user_id, track.id)
        if all(p.id != wanted for p in picked):
            if len(picked) >= MAX_PICKS:
                raise ApiError(
                    409,
                    "too_many_picks",
                    f"You can mark {MAX_PICKS} jobs. Remove one to add another.",
                )
            session.add(TitlePick(user_id=user_id, track_id=track.id, job_id=wanted))
        await session.commit()
    return await get_research(user_id=user_id, track_id=track_id, database=database)


async def remove_pick(
    *, user_id: uuid.UUID, track_id: str, job_id: str, database: Database
) -> ResearchOut:
    wanted = _id(job_id)
    async with AsyncSession(database.engine) as session:
        track = await _owned_track(session, user_id, track_id)
        await session.execute(
            delete(TitlePick).where(
                TitlePick.track_id == track.id,
                TitlePick.job_id == wanted,
                TitlePick.user_id == user_id,
            )
        )
        await session.commit()
    return await get_research(user_id=user_id, track_id=track_id, database=database)


async def _shown(
    session: AsyncSession,
    user_id: uuid.UUID,
    profile: Profile | None,
    stored: dict[str, Any],
) -> ResultOut:
    """The stored result, with today's job names and fact wording filled in."""
    out = ResultOut.model_validate(stored)
    sources = [s for p in out.problems for s in p.sources]
    sources += [s for skill in out.skills for s in skill.sources]
    found = await session.execute(
        select(Job.id, Job.title, Job.company).where(
            Job.user_id == user_id, Job.id.in_({s.job_id for s in sources})
        )
    )
    names = {job_id: (title, company) for job_id, title, company in found}
    for source in sources:
        source.title, source.company = names.get(source.job_id, (None, None))
    words: dict[uuid.UUID, str] = {}
    cited = {f.id for p in out.problems for f in p.facts}
    if profile is not None and cited:
        facts = await eval_evidence.load_facts(
            session, user_id, profile.id, statuses=FACT_STATUSES, only=cited
        )
        words = {fact.id: fact.text for fact in facts}
    for problem in out.problems:
        problem.facts = [
            f.model_copy(update={"text": words[f.id]})
            for f in problem.facts
            if f.id in words
        ]
        if not problem.facts:
            problem.coverage = "gap"  # nothing left to show for it
    return out


async def get_research(
    *, user_id: uuid.UUID, track_id: str, database: Database
) -> ResearchOut:
    async with AsyncSession(database.engine) as session:
        track = await _owned_track(session, user_id, track_id)
        picked = await _picked(session, user_id, track.id)
        row = await session.scalar(
            select(TitleResearch).where(
                TitleResearch.track_id == track.id, TitleResearch.user_id == user_id
            )
        )
        picks = [PickOut(job_id=j.id, title=j.title, company=j.company) for j in picked]
        if row is None:
            return ResearchOut(track_id=track.id, picks=picks, status="none")
        result, out_of_date = None, False
        if row.result is not None:
            profile = await latest_profile(session, user_id)
            result = await _shown(session, user_id, profile, row.result)
            out_of_date = row.input_key != _input_key(picked, profile)
        return ResearchOut(
            track_id=track.id,
            picks=picks,
            status=row.status,
            code=row.code,
            out_of_date=out_of_date,
            result=result,
        )


class ResearchJobs:
    """The running research, kept so the tasks are not garbage collected."""

    def __init__(self, database: Database) -> None:
        self._database = database
        self._tasks: dict[asyncio.Task[None], uuid.UUID] = {}
        self._gate = asyncio.Semaphore(MAX_AT_ONCE)

    def start(self, user_id: uuid.UUID, track_id: uuid.UUID) -> None:
        task = asyncio.create_task(self._run(user_id, track_id))
        self._tasks[task] = user_id
        task.add_done_callback(lambda done: self._tasks.pop(done, None))

    async def _run(self, user_id: uuid.UUID, track_id: uuid.UUID) -> None:
        async with self._gate:
            try:
                await run_research(
                    user_id=user_id, track_id=track_id, database=self._database
                )
            except ApiError as error:
                await _set(self._database, user_id, track_id, "failed", error.code)
            except Exception:
                log.exception("title research failed")
                await _set(self._database, user_id, track_id, "failed", "unexpected")

    async def cancel(self, user_id: uuid.UUID) -> None:
        """Stop this person's runs and wait: nothing is sent or written afterwards."""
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
    database: Database,
    user_id: uuid.UUID,
    track_id: uuid.UUID,
    status: str,
    code: str | None,
    **values: Any,
) -> None:
    async with AsyncSession(database.engine) as session:
        await session.execute(
            update(TitleResearch)
            .where(TitleResearch.track_id == track_id, TitleResearch.user_id == user_id)
            .values(status=status, code=code, updated_at=func.now(), **values)
        )
        await session.commit()


async def start_research(
    *, user_id: uuid.UUID, track_id: str, database: Database, jobs: ResearchJobs
) -> ResearchOut:
    """Start a run. Safe to call again: a running or up-to-date one is left alone."""
    async with AsyncSession(database.engine) as session:
        track = await _owned_track(session, user_id, track_id)
        wanted = track.id
        # Per person, not per track: the running count must not change under us.
        await _lock(session, f"research-start:{user_id}")
        picked = await _picked(session, user_id, wanted)
        if not picked:
            raise ApiError(
                409, "no_picks", "Mark at least one job you could do, then try again."
            )
        profile = await latest_profile(session, user_id)
        if profile is None:
            raise ApiError(409, "no_profile", "Add your CV first, then try again.")
        row = await session.scalar(
            select(TitleResearch).where(
                TitleResearch.track_id == wanted, TitleResearch.user_id == user_id
            )
        )
        wanted_key = _input_key(picked, profile)
        busy = row is not None and row.status == "running"
        current = (
            row is not None
            and row.status == "ready"
            and row.input_key == wanted_key
            and not _unread(row.result)
        )
        if not busy and not current:
            plan = await quota.plan_of(session, user_id)
            if quota.PLANS[plan]["research"] == 0:
                raise PlanRequiredError("Job study comes with the Pro pass.")
            running = await session.scalar(
                select(func.count())
                .select_from(TitleResearch)
                .where(
                    TitleResearch.user_id == user_id,
                    TitleResearch.status == "running",
                )
            )
            if (running or 0) >= MAX_RUNNING_PER_PERSON:
                raise ApiError(
                    429, "too_many_running", "Wait for your other research to finish."
                )
            if row is None:
                row = TitleResearch(user_id=user_id, track_id=wanted)
                session.add(row)
            row.status = "running"
            row.code = None
            row.updated_at = func.now()
            await session.commit()
            jobs.start(user_id, wanted)
    return await get_research(user_id=user_id, track_id=track_id, database=database)


async def run_research(
    *,
    user_id: uuid.UUID,
    track_id: uuid.UUID,
    database: Database,
    env: Env | None = None,
    provider: AiProvider | None = None,
) -> None:
    """Read, group, count and match, then store the result."""
    async with AsyncSession(database.engine) as session:
        picked = await _picked(session, user_id, track_id)
        profile = await latest_profile(session, user_id)
        if profile is None or not picked:
            raise ApiError(409, "nothing_to_read", "There is nothing to research.")
        key = _input_key(picked, profile)
        confirmed = await eval_evidence.load_facts(session, user_id, profile.id)
        unconfirmed = await eval_evidence.load_facts(
            session, user_id, profile.id, statuses=("extracted",)
        )
    model: dict[str, Any] = {
        "user_id": user_id,
        "database": database,
        "env": env,
        "provider": provider,
    }
    items: list[Item] = []
    analysed = 0
    for job in picked:
        posting = research_ai.posting_input(
            job.title, job.company, job.location, job.description
        )
        try:
            read = await run_task(research_ai.READ_TASK, posting.model_dump(), **model)
        except AiOutputInvalidError:
            continue  # one odd posting must not stop the rest
        analysed += 1
        items += research_ai.checked(job.id, posting, read.output)
    if analysed == 0:
        raise AiOutputInvalidError
    problems, skills = await _grouped(items, model)
    result = ResultOut(
        analysed=analysed,
        picked=len(picked),
        problems=await _matched(problems, confirmed, unconfirmed, model),
        skills=[
            SkillOut(text=s.text, count=s.count, sources=_sources(s)) for s in skills
        ],
    )
    await _set(
        database,
        user_id,
        track_id,
        "ready",
        None,
        input_key=key,
        result=result.model_dump(
            mode="json",
            by_alias=True,
            exclude={"problems": {"__all__": {"facts": {"__all__": {"text"}}}}},
        ),
    )


async def _grouped(
    items: Sequence[Item], model: dict[str, Any]
) -> tuple[list[Counted], list[Counted]]:
    problems = research_ai.distinct([i for i in items if i.kind == "problem"])
    skills = research_ai.distinct([i for i in items if i.kind == "skill"])
    groups = research_ai.GroupOutput(problem_groups=[], skill_groups=[])
    if len(problems) > 1 or len(skills) > 1:
        task_input = research_ai.GroupInput(
            problems=research_ai.entries(problems),
            skills=research_ai.entries(skills),
        )
        grouped = await run_task(
            research_ai.GROUP_TASK, task_input.model_dump(), **model
        )
        groups = grouped.output
    return (
        research_ai.count(problems, groups.problem_groups, research_ai.TOP_PROBLEMS),
        research_ai.count(skills, groups.skill_groups, research_ai.TOP_SKILLS),
    )


def _sources(counted: Counted) -> list[SourceOut]:
    return [SourceOut(job_id=i.job_id, quote=i.quote) for i in counted.sources]


async def _cited(
    problems: Sequence[str], facts: Sequence[Fact], model: dict[str, Any]
) -> list[list[Fact]]:
    """For each problem, the facts that show it (none when nothing does)."""
    if not problems or not facts:
        return [[] for _ in problems]
    task_input = eval_evidence.EvidenceInput(
        requirements=[
            eval_evidence.RequirementIn(index=i, need=need, importance="important")
            for i, need in enumerate(problems, start=1)
        ],
        facts=[eval_evidence.FactIn(label=f.label, text=f.text) for f in facts],
    )
    answered = await run_task(EVIDENCE_TASK, task_input.model_dump(), **model)
    verdicts = eval_evidence.verify(answered.output, len(problems), facts)
    return [v.evidence for v in verdicts]


async def _matched(
    problems: Sequence[Counted],
    confirmed: Sequence[Fact],
    unconfirmed: Sequence[Fact],
    model: dict[str, Any],
) -> list[ProblemOut]:
    first = await _cited([p.text for p in problems], confirmed, model)
    left = [p.text for p, facts in zip(problems, first, strict=True) if not facts]
    second = dict(zip(left, await _cited(left, unconfirmed, model), strict=True))
    out: list[ProblemOut] = []
    for problem, facts in zip(problems, first, strict=True):
        coverage: Coverage = "covered"
        if not facts:
            facts = second.get(problem.text, [])
            coverage = "unconfirmed" if facts else "gap"
        out.append(
            ProblemOut(
                text=problem.text,
                count=problem.count,
                sources=_sources(problem),
                coverage=coverage,
                facts=[FactOut(kind=f.kind, id=f.id) for f in facts],
            )
        )
    return out


async def sweep_interrupted(
    database: Database, user_id: uuid.UUID | None = None
) -> None:
    """Stopped work (a restart, or one person's runs): say so, to offer a retry."""
    statement = update(TitleResearch).where(TitleResearch.status == "running")
    if user_id is not None:
        statement = statement.where(TitleResearch.user_id == user_id)
    async with AsyncSession(database.engine) as session:
        await session.execute(
            statement.values(status="failed", code="interrupted", updated_at=func.now())
        )
        await session.commit()
