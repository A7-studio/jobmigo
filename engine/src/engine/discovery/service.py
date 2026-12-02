"""Run the automated search, and read and decide what it found.

A run reads the feeds the person chose, scores every posting against each of their
tracks with plain rules, drops what they already have or dismissed, and stores the
rest as matches. Nothing is saved as a job until the person keeps it. Every statement
filters on the user id.
"""

import asyncio
import html
import logging
import re
import uuid
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from engine.cv.parse import _clean
from engine.cv.service import not_found
from engine.db import Database
from engine.discovery import found, places, sources
from engine.discovery.matching import (
    MIN_DESCRIPTION,
    TrackQuery,
    best_verdict,
    search_terms,
)
from engine.discovery.models import (
    DEFAULTS,
    MatchOut,
    MatchPatch,
    OverviewOut,
    PaidSourceOut,
    RunOut,
    SettingsIn,
    SettingsOut,
    match_out,
    run_out,
    settings_out,
)
from engine.errors import ApiError
from engine.jobs import posting_guard
from engine.jobs import service as jobs_service
from engine.jobs.models import dedupe_key, url_key
from engine.models import (
    DiscoveryMatch,
    DiscoveryRun,
    DiscoverySetting,
    Job,
    Skill,
    SourceCall,
    Track,
)
from engine.profile.service import _validated, invalid

log = logging.getLogger("engine")

# Google Jobs' share: with the 60 for finding boards, 200 of the 250 a free plan gives.
SERPAPI_MONTHLY_LIMIT = 140
# The key and its plan belong to the whole engine, so the allowance is counted for
# everyone together under this id, as well as for each person.
EVERYONE = found.EVERYONE
SERPAPI_SEARCHES_PER_RUN = 5
MAX_NEW_PER_RUN = 50
MAX_FILTERED_PER_RUN = 100
FORGET_NEW_AFTER = timedelta(days=30)
FORGET_SKIPPED_AFTER = timedelta(days=90)
_running: set[uuid.UUID] = set()
_TAGS = re.compile(r"<[^>]+>")


def _plain(markup: str) -> str:
    """Rough visible text of a posting, for scoring only. Stored text is cleaned."""
    return re.sub(r"\s+", " ", html.unescape(_TAGS.sub(" ", markup[:60_000]))).strip()


async def get_settings(*, user_id: uuid.UUID, database: Database) -> SettingsOut:
    async with AsyncSession(database.engine) as session:
        row = await session.get(DiscoverySetting, user_id)
        return settings_out(row)


async def put_settings(
    *, user_id: uuid.UUID, body: dict[str, Any], database: Database
) -> SettingsOut:
    parsed = _validated(SettingsIn, body)
    values = {
        "enabled": parsed.enabled,
        "run_hour": parsed.run_hour,
        "timezone": parsed.timezone,
        "sources": list(parsed.sources),
        "boards": list(parsed.boards),
        "extra_terms": list(parsed.extra_terms),
        "max_age_days": parsed.max_age_days,
    }
    async with AsyncSession(database.engine) as session:
        await session.execute(
            insert(DiscoverySetting)
            .values(user_id=user_id, **values)
            .on_conflict_do_update(
                index_elements=[DiscoverySetting.user_id],
                set_={**values, "updated_at": func.now()},
            )
        )
        await session.commit()
        return settings_out(await session.get(DiscoverySetting, user_id))


async def _queries(session: AsyncSession, user_id: uuid.UUID) -> list[TrackQuery]:
    skills = list(
        (
            await session.execute(
                select(Skill.name)
                .where(
                    Skill.user_id == user_id, Skill.status.in_(("confirmed", "edited"))
                )
                .order_by(Skill.position, Skill.id)
                .limit(40)
            )
        ).scalars()
    )
    tracks = (
        (
            await session.execute(
                select(Track).where(Track.user_id == user_id).order_by(Track.name)
            )
        )
        .scalars()
        .all()
    )
    return [
        TrackQuery(
            track_id=str(t.id),
            name=t.name,
            kind=t.kind,
            roles=list(t.target_roles),
            skills=skills,
            work_modes=list(t.work_modes),
            locations=list(t.locations),
            eligibility=t.eligibility,
            do_not_apply=list(t.do_not_apply),
        )
        for t in tracks
    ]


async def _known(
    session: AsyncSession, user_id: uuid.UUID
) -> tuple[set[str], set[str]]:
    """The name keys and address keys of every job and match already held."""
    jobs = (
        await session.execute(
            select(Job.dedupe_key, Job.url_key).where(Job.user_id == user_id)
        )
    ).all()
    matches = (
        await session.execute(
            select(DiscoveryMatch.dedupe_key).where(DiscoveryMatch.user_id == user_id)
        )
    ).scalars()
    keys = {j[0] for j in jobs} | set(matches)
    urls = {j[1] for j in jobs if j[1]}
    return keys, urls


def _tidy(text: str | None, limit: int) -> str:
    """Untrusted text as one clean line: no control or invisible characters, capped."""
    return str(_clean(text or ""))[:limit].strip()


async def run_discovery(
    *,
    user_id: uuid.UUID,
    trigger: str,
    database: Database,
    get: sources.Getter | None = None,
    serpapi_key: str | None = None,
    reliefweb_appname: str | None = None,
) -> RunOut:
    """One search for one person. Only one runs at a time per person."""
    if user_id in _running:
        raise ApiError(409, "already_running", "A search is already running.")
    _running.add(user_id)
    try:
        return await _run(
            user_id,
            trigger,
            database,
            get or sources.http_get,
            serpapi_key,
            reliefweb_appname,
        )
    finally:
        _running.discard(user_id)


async def _run(
    user_id: uuid.UUID,
    trigger: str,
    database: Database,
    get: sources.Getter,
    serpapi_key: str | None,
    reliefweb_appname: str | None = None,
) -> RunOut:
    async with AsyncSession(database.engine) as session:
        row = await session.get(DiscoverySetting, user_id)
        setting = settings_out(row)
        queries = await _queries(session, user_id)
        run = DiscoveryRun(user_id=user_id, trigger=trigger)
        session.add(run)
        await session.commit()
        await session.refresh(run)
        run_id = run.id
    problems: list[str] = []
    fetched = 0
    stored = {"new": 0, "filtered": 0}
    status = "done"
    try:
        if not queries:
            problems.append("Add a track first, so the search knows what to look for.")
        else:
            fetched, stored, found = await _search(
                user_id,
                run_id,
                setting,
                queries,
                database,
                get,
                serpapi_key,
                reliefweb_appname,
            )
            problems.extend(found)
    except Exception:
        log.exception("discovery run failed")
        status = "failed"
        problems.append("The search stopped because of an error. Nothing was lost.")
    if problems:
        # For whoever runs the engine. It holds no key, address or posting text.
        log.warning("discovery run had problems: %s", " | ".join(problems[:10]))
    async with AsyncSession(database.engine) as session:
        await session.execute(
            update(DiscoveryRun)
            .where(DiscoveryRun.id == run_id)
            .values(
                status=status,
                finished_at=func.now(),
                fetched=fetched,
                added=stored["new"],
                filtered=stored["filtered"],
                problems=problems[:10],
            )
        )
        await session.commit()
        done = await session.get(DiscoveryRun, run_id)
        if done is None:
            raise not_found()
        return run_out(done)


async def _search(
    user_id: uuid.UUID,
    run_id: uuid.UUID,
    setting: SettingsOut,
    queries: Sequence[TrackQuery],
    database: Database,
    get: sources.Getter,
    serpapi_key: str | None,
    reliefweb_appname: str | None = None,
) -> tuple[int, dict[str, int], list[str]]:
    terms = search_terms(queries, setting.extra_terms)
    postings, problems = await sources.collect(
        setting.sources, setting.boards, terms, get
    )
    if "serpapi" in setting.sources:
        more, notes = await _google_jobs(user_id, queries, serpapi_key, database, get)
        postings.extend(more)
        problems.extend(notes)
    if "serpapi" in setting.sources and serpapi_key:
        more, notes = await found.read(
            database, [q.roles for q in queries], setting.boards, get
        )
        postings.extend(more)
        problems.extend(notes)
    if "reliefweb" in setting.sources:
        more, notes = await _reliefweb(queries, reliefweb_appname, get)
        postings.extend(more)
        problems.extend(notes)
    oldest = datetime.now(UTC) - timedelta(days=setting.max_age_days)
    async with AsyncSession(database.engine) as session:
        keys, urls = await _known(session, user_id)
    scored: list[tuple[sources.Posting, str, Any]] = []
    seen = set(keys)
    for posting in postings:
        if not (posting.company and posting.title and posting.url):
            continue
        # Without a date nothing shows a posting is recent: some are many months old.
        if posting.posted_at is None or posting.posted_at < oldest:
            continue
        try:
            address = url_key(posting.url)
        except ValueError:
            continue
        # The same cleaning a saved job gets, before the key is made, so keeping a match
        # finds the job it made.
        posting = replace(
            posting,
            company=_tidy(posting.company, 120),
            title=_tidy(posting.title, 200),
            location=_tidy(posting.location, 120) or None,
            salary=_tidy(posting.salary, 80) or None,
        )
        if not (posting.company and posting.title):
            continue
        key = dedupe_key(posting.company, posting.title)
        if key in seen or (address and address in urls):
            continue
        text = _plain(posting.html)
        if len(text) < MIN_DESCRIPTION:
            continue
        verdict = best_verdict(posting, text, queries, setting.extra_terms)
        if verdict is None:
            continue
        seen.add(key)
        scored.append((posting, key, verdict))
    scored.sort(key=lambda s: s[2].score, reverse=True)
    chosen: list[tuple[sources.Posting, str, Any]] = []
    room = {"new": MAX_NEW_PER_RUN, "filtered": MAX_FILTERED_PER_RUN}
    for item in scored:
        kind = "filtered" if item[2].removed else "new"
        if room[kind] > 0:
            room[kind] -= 1
            chosen.append(item)
    rows: list[DiscoveryMatch] = []
    for posting, key, verdict in chosen:
        # The stored text goes through the same cleaner as a pasted posting.
        text, _ = await asyncio.to_thread(
            posting_guard.clean_posting,
            posting.html,
            "html" if posting.markup else "text",
        )
        if len(text) < MIN_DESCRIPTION:
            continue
        rows.append(
            DiscoveryMatch(
                user_id=user_id,
                track_id=uuid.UUID(verdict.track_id),
                run_id=run_id,
                source=posting.source,
                dedupe_key=key,
                company=posting.company,
                title=posting.title,
                location=posting.location,
                url=posting.url[:2000],
                description=text[:30_000],
                salary=posting.salary,
                posted_at=posting.posted_at,
                state="filtered" if verdict.removed else "new",
                score=verdict.score,
                reasons=verdict.reasons,
                filter_reason=verdict.removed,
            )
        )
    stored = {"new": 0, "filtered": 0}
    async with AsyncSession(database.engine) as session:
        for row in rows:
            try:
                async with session.begin_nested():
                    session.add(row)
                    await session.flush()
            except IntegrityError:  # another run or an add found it first
                continue
            stored["new" if row.state == "new" else "filtered"] += 1
        now = datetime.now(UTC)
        await session.execute(
            delete(DiscoveryMatch).where(
                DiscoveryMatch.user_id == user_id,
                (
                    # Undated ones are no longer taken; clear those found before.
                    DiscoveryMatch.state.in_(("new", "filtered"))
                    & DiscoveryMatch.posted_at.is_(None)
                )
                | (
                    DiscoveryMatch.state.in_(("new", "filtered"))
                    & (DiscoveryMatch.found_at < now - FORGET_NEW_AFTER)
                )
                | (
                    (DiscoveryMatch.state == "skipped")
                    & (DiscoveryMatch.found_at < now - FORGET_SKIPPED_AFTER)
                ),
            )
        )
        await session.commit()
    return len(postings), stored, problems


def _month() -> str:
    return datetime.now(UTC).strftime("%Y-%m")


async def _used(session: AsyncSession, user_id: uuid.UUID) -> int:
    """Searches used this month by one person, or by everyone (the sentinel id)."""
    used = await session.scalar(
        select(SourceCall.calls).where(
            SourceCall.user_id == user_id,
            SourceCall.source == "serpapi",
            SourceCall.month == _month(),
        )
    )
    return used or 0


async def _reliefweb(
    queries: Sequence[TrackQuery], appname: str | None, get: sources.Getter
) -> tuple[list[sources.Posting], list[str]]:
    """ReliefWeb jobs in the person's own countries (Kenya when none is named)."""
    if not appname:
        return [], ["ReliefWeb needs an approved name in .env, so it was skipped."]
    named = [
        c for q in queries for loc in q.locations for c in places.countries_in(loc)
    ]
    countries = list(dict.fromkeys(named))[:3] or ["Kenya"]
    try:
        return await sources.reliefweb(get, appname, countries), []
    except sources.FeedError as error:
        return [], [f"ReliefWeb {error}."]


async def _google_jobs(
    user_id: uuid.UUID,
    queries: Sequence[TrackQuery],
    key: str | None,
    database: Database,
    get: sources.Getter,
) -> tuple[list[sources.Posting], list[str]]:
    """Google Jobs by SerpApi: one search per track, within the monthly limit."""
    if not key:
        return [], ["Google Jobs needs a SerpApi key in .env, so it was skipped."]
    place = next((loc for q in queries for loc in q.locations), "Kenya")
    searches: list[tuple[str, str]] = []
    for q in queries:
        words = (q.roles[0] if q.roles else q.name).strip()
        if words and (words, place) not in searches:
            searches.append((words, place))
    async with AsyncSession(database.engine) as session:
        room = SERPAPI_MONTHLY_LIMIT - max(
            await _used(session, user_id), await _used(session, EVERYONE)
        )
        searches = searches[: max(0, min(room, SERPAPI_SEARCHES_PER_RUN))]
        if not searches:
            return [], ["Google Jobs was skipped: this month's search limit is used."]

    async def count() -> None:
        async with AsyncSession(database.engine) as session:
            for who in (user_id, EVERYONE):
                await session.execute(
                    insert(SourceCall)
                    .values(user_id=who, source="serpapi", month=_month(), calls=1)
                    .on_conflict_do_update(
                        index_elements=["user_id", "source", "month"],
                        set_={"calls": SourceCall.calls + 1},
                    )
                )
            await session.commit()

    try:
        return await sources.serpapi(get, key, searches, count), []
    except sources.FeedError as error:
        return [], [f"Google Jobs {error}."]


async def overview(
    *, user_id: uuid.UUID, database: Database, serpapi_key: str | None = None
) -> OverviewOut:
    async with AsyncSession(database.engine) as session:
        row = await session.get(DiscoverySetting, user_id)
        last = (
            await session.execute(
                select(DiscoveryRun)
                .where(DiscoveryRun.user_id == user_id)
                .order_by(DiscoveryRun.started_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        counted = (
            await session.execute(
                select(DiscoveryMatch.state, func.count())
                .where(DiscoveryMatch.user_id == user_id)
                .group_by(DiscoveryMatch.state)
            )
        ).all()
        counts = {"new": 0, "filtered": 0, "kept": 0, "skipped": 0}
        counts.update({state: n for state, n in counted})
        return OverviewOut(
            serpapi=PaidSourceOut(
                available=bool(serpapi_key),
                used=await _used(session, user_id),
                limit=SERPAPI_MONTHLY_LIMIT,
            ),
            settings=settings_out(row),
            last_run=run_out(last) if last else None,
            running=user_id in _running,
            counts=counts,
        )


async def list_matches(
    *, user_id: uuid.UUID, state: str | None, database: Database
) -> list[MatchOut]:
    wanted = state or "new"
    if wanted not in ("new", "kept", "skipped", "filtered"):
        raise invalid()
    async with AsyncSession(database.engine) as session:
        rows = (
            (
                await session.execute(
                    select(DiscoveryMatch)
                    .where(
                        DiscoveryMatch.user_id == user_id,
                        DiscoveryMatch.state == wanted,
                    )
                    .order_by(
                        DiscoveryMatch.found_at.desc(),
                        DiscoveryMatch.score.desc(),
                        DiscoveryMatch.id,
                    )
                    .limit(300)
                )
            )
            .scalars()
            .all()
        )
        return [match_out(r) for r in rows]


def _id(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError:
        raise not_found() from None


async def decide(
    *,
    user_id: uuid.UUID,
    match_id: str,
    body: dict[str, Any],
    database: Database,
) -> MatchOut:
    """Keep a match (it becomes a saved job), skip it, or put a skipped one back."""
    wanted = _id(match_id)
    parsed = _validated(MatchPatch, body)
    async with AsyncSession(database.engine) as session:
        row = (
            await session.execute(
                select(DiscoveryMatch)
                .where(DiscoveryMatch.id == wanted, DiscoveryMatch.user_id == user_id)
                .with_for_update()
            )
        ).scalar_one_or_none()
        if row is None:
            raise not_found()
        if row.state == "kept" and parsed.state != "kept":
            raise ApiError(409, "already_kept", "That job is already in your jobs.")
        if parsed.state == "kept" and row.state != "kept":
            track = await session.get(Track, row.track_id)
            row.job_id = await _save_as_job(
                user_id, row, track.kind if track else "job", database
            )
        row.state = parsed.state
        await session.commit()
        await session.refresh(row)
        return match_out(row)


async def _save_as_job(
    user_id: uuid.UUID, row: DiscoveryMatch, kind: str, database: Database
) -> uuid.UUID:
    body = {
        "company": row.company,
        "title": row.title,
        "text": row.description,
        "location": row.location,
        "url": row.url,
        "kind": kind,
    }
    try:
        job = await jobs_service.create_job(
            user_id=user_id, body=body, database=database
        )
        return job.id
    except ApiError as error:
        if error.code != "already_exists":
            raise
    # The person already has this job: link to it instead of failing.
    async with AsyncSession(database.engine) as session:
        found = await session.scalar(
            select(Job.id).where(
                Job.user_id == user_id, Job.dedupe_key == row.dedupe_key
            )
        )
        if found is None:
            raise ApiError(409, "already_exists", "You already saved that job.")
        return found


async def sweep_interrupted(database: Database) -> None:
    """A restart loses a run in progress: mark it failed, not running."""
    async with AsyncSession(database.engine) as session:
        await session.execute(
            update(DiscoveryRun)
            .where(DiscoveryRun.status == "running")
            .values(
                status="failed",
                finished_at=func.now(),
                problems=["The engine restarted during this search."],
            )
        )
        await session.commit()


__all__ = ["DEFAULTS"]
