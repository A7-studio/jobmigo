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

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from engine.cv.parse import _clean
from engine.cv.service import not_found
from engine.db import Database
from engine.discovery import found, places, sources, titles
from engine.discovery.matching import (
    MIN_DESCRIPTION,
    TrackQuery,
    Verdict,
    best_verdict,
    listing_page,
    search_terms,
)
from engine.discovery.models import (
    DEFAULTS,
    BrowseOut,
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
# Jobs that are on the person's patch but below the match bar: kept for browsing.
MAX_LISTED_PER_RUN = 600
LISTED_KEEP = 1500
LISTED_SNIPPET = 2000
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
        "open_to_relocating": parsed.open_to_relocating,
        "skipped_titles": list(parsed.skipped_titles),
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


async def _queries(
    session: AsyncSession,
    user_id: uuid.UUID,
    zone: str = "Africa/Nairobi",
    skipped: Sequence[str] = (),
) -> list[TrackQuery]:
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
            locations=places.default_locations(list(t.locations), zone),
            eligibility=t.eligibility,
            do_not_apply=list(t.do_not_apply),
            close=titles.kept(list(t.target_roles) or [t.name], skipped),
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
        queries = await _queries(
            session, user_id, setting.timezone, setting.skipped_titles
        )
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
            await rescore_open(user_id=user_id, database=database)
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
    countries = list(
        dict.fromkeys(
            c
            for q in queries
            for loc in q.locations
            for c in sorted(places.countries_in(loc))
        )
    )
    postings, problems = await sources.collect(
        setting.sources, setting.boards, terms, get, countries
    )
    if "serpapi" in setting.sources:
        more, notes = await _google_jobs(user_id, queries, serpapi_key, database, get)
        postings.extend(more)
        problems.extend(notes)
    if "serpapi" in setting.sources and serpapi_key:
        more, notes = await found.read(
            database,
            [q.roles for q in queries],
            setting.boards,
            get,
            found.country_of([loc for q in queries for loc in q.locations]),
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
    # On the person's patch (here, or remote and open to them) but below the match bar.
    below: list[tuple[sources.Posting, str, Any]] = []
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
        if not (posting.company and posting.title) or listing_page(posting.title):
            continue
        key = dedupe_key(posting.company, posting.title)
        if key in seen or (address and address in urls):
            continue
        text = _plain(posting.html)
        if len(text) < MIN_DESCRIPTION:
            continue
        verdict = best_verdict(posting, text, queries, setting.extra_terms)
        if verdict is None:
            near = places.reach(posting.location, queries[0].locations)
            if near <= places.REACH_OPEN:
                seen.add(key)
                below.append(
                    (posting, key, Verdict(queries[0].track_id, 0, [], None, near))
                )
            continue
        seen.add(key)
        scored.append((posting, key, verdict))
    # Where the person is comes first, then how well the job fits.
    scored.sort(key=lambda s: (s[2].reach, -s[2].score))
    chosen: list[tuple[sources.Posting, str, Any, str]] = []
    room = {"new": MAX_NEW_PER_RUN, "filtered": MAX_FILTERED_PER_RUN}
    for posting, key, verdict in scored:
        kind = "filtered" if verdict.removed else "new"
        if room[kind] > 0:
            room[kind] -= 1
            chosen.append((posting, key, verdict, kind))
        elif kind == "new":  # fits, but past the cap: still there to browse
            below.append((posting, key, verdict))
    epoch = datetime.min.replace(tzinfo=UTC)
    below.sort(key=lambda b: (b[2].reach, -(b[0].posted_at or epoch).timestamp()))
    chosen.extend((p, k, v, "listed") for p, k, v in below[:MAX_LISTED_PER_RUN])
    rows: list[DiscoveryMatch] = []
    for posting, key, verdict, state in chosen:
        # The stored text goes through the same cleaner as a pasted posting.
        text, _ = await asyncio.to_thread(
            posting_guard.clean_posting,
            posting.html,
            "html" if posting.markup else "text",
        )
        if len(text) < MIN_DESCRIPTION:
            continue
        if state == "listed":
            text = text[:LISTED_SNIPPET]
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
                state=state,
                score=verdict.score,
                reach=verdict.reach,
                reasons=verdict.reasons,
                parts=verdict.parts,
                filter_reason=verdict.removed,
            )
        )
    stored = {"new": 0, "filtered": 0, "listed": 0}
    async with AsyncSession(database.engine) as session:
        for row in rows:
            try:
                async with session.begin_nested():
                    session.add(row)
                    await session.flush()
            except IntegrityError:  # another run or an add found it first
                continue
            stored[row.state] += 1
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
                    DiscoveryMatch.state.in_(("new", "filtered", "listed"))
                    & (DiscoveryMatch.found_at < now - FORGET_NEW_AFTER)
                )
                | (
                    (DiscoveryMatch.state == "skipped")
                    & (DiscoveryMatch.found_at < now - FORGET_SKIPPED_AFTER)
                ),
            )
        )
        # Only the nearest, newest listed jobs are kept, within the person's allowance.
        excess = (
            select(DiscoveryMatch.id)
            .where(DiscoveryMatch.user_id == user_id, DiscoveryMatch.state == "listed")
            .order_by(
                DiscoveryMatch.reach,
                DiscoveryMatch.posted_at.desc().nulls_last(),
                DiscoveryMatch.id,
            )
            .offset(LISTED_KEEP)
        )
        await session.execute(
            delete(DiscoveryMatch).where(DiscoveryMatch.id.in_(excess))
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
        counting = [DiscoveryMatch.user_id == user_id]
        if await _hide_abroad(session, user_id):
            counting.append(
                or_(
                    DiscoveryMatch.state.not_in(("new", "listed")),
                    DiscoveryMatch.reach != places.REACH_AFRICA,
                )
            )
        counted = (
            await session.execute(
                select(DiscoveryMatch.state, func.count())
                .where(*counting)
                .group_by(DiscoveryMatch.state)
            )
        ).all()
        locations = list(
            await session.scalars(
                select(func.unnest(Track.locations)).where(Track.user_id == user_id)
            )
        )
        roles = [
            role
            for wanted, name in await session.execute(
                select(Track.target_roles, Track.name)
                .where(Track.user_id == user_id)
                .order_by(Track.name)
            )
            for role in (wanted or [name])
        ]
        zone = row.timezone if row else DEFAULTS.timezone
        country = found.country_of(places.default_locations(locations, zone))
        counts = {"new": 0, "filtered": 0, "kept": 0, "skipped": 0, "listed": 0}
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
            country=country,
            close_titles=titles.close_titles(roles),
        )


async def _hide_abroad(session: AsyncSession, user_id: uuid.UUID) -> bool:
    """True when jobs abroad that need a move stay out of sight: the default."""
    row = await session.get(DiscoverySetting, user_id)
    return not (row and row.open_to_relocating)


async def list_matches(
    *, user_id: uuid.UUID, state: str | None, database: Database
) -> list[MatchOut]:
    wanted = state or "new"
    if wanted not in ("new", "kept", "skipped", "filtered"):
        raise invalid()
    if wanted == "new":
        await _rescore_if_old(user_id, database)
    async with AsyncSession(database.engine) as session:
        conditions = [DiscoveryMatch.user_id == user_id, DiscoveryMatch.state == wanted]
        if wanted == "new" and await _hide_abroad(session, user_id):
            conditions.append(DiscoveryMatch.reach != places.REACH_AFRICA)
        rows = (
            (
                await session.execute(
                    select(DiscoveryMatch)
                    .where(*conditions)
                    .order_by(
                        DiscoveryMatch.reach,
                        DiscoveryMatch.score.desc(),
                        DiscoveryMatch.posted_at.desc().nulls_last(),
                        DiscoveryMatch.id,
                    )
                    .limit(300)
                )
            )
            .scalars()
            .all()
        )
        rows = [r for r in rows if not listing_page(r.title)]
        if wanted == "new":
            rows = spread_companies(rows)
        return [match_out(r) for r in rows]


# Said when a job held from an earlier search no longer fits any track.
NO_LONGER_FITS = "No longer one of the jobs you want"


async def rescore_open(*, user_id: uuid.UUID, database: Database) -> dict[str, int]:
    """Score the jobs still to decide, and the ones to browse, again with today's rules.

    A search skips jobs it already holds, so without this a job found before a rule
    changed keeps its old score and place. One that a rule now removes moves to the
    filtered list with the reason; kept, skipped and filtered jobs are left alone.
    """
    counts = {"rescored": 0, "filtered": 0}
    async with AsyncSession(database.engine) as session:
        setting = settings_out(await session.get(DiscoverySetting, user_id))
        queries = await _queries(
            session, user_id, setting.timezone, setting.skipped_titles
        )
        if not queries:
            return counts
        rows = (
            await session.scalars(
                select(DiscoveryMatch).where(
                    DiscoveryMatch.user_id == user_id,
                    DiscoveryMatch.state.in_(("new", "listed")),
                )
            )
        ).all()
        for row in rows:
            posting = sources.Posting(
                row.source,
                row.company,
                row.title,
                row.location,
                row.url,
                row.description,
                row.posted_at,
                row.salary,
                markup=False,
            )
            verdict = best_verdict(
                posting, row.description, queries, setting.extra_terms
            )
            counts["rescored"] += 1
            if row.state == "listed":
                # A job to browse stays one: only its score and reasons change.
                if verdict is None:
                    row.score, row.reasons, row.parts = 0, [], {}
                else:
                    row.track_id = uuid.UUID(verdict.track_id)
                    row.score, row.reasons = verdict.score, verdict.reasons
                    row.parts = verdict.parts
                continue
            if verdict is None:
                row.state, row.filter_reason = "filtered", NO_LONGER_FITS
                counts["filtered"] += 1
                continue
            row.track_id = uuid.UUID(verdict.track_id)
            row.score, row.reach = verdict.score, verdict.reach
            row.reasons, row.parts = verdict.reasons, verdict.parts
            if verdict.removed:
                row.state, row.filter_reason = "filtered", verdict.removed
                counts["filtered"] += 1
        await session.commit()
    return counts


async def _rescore_if_old(user_id: uuid.UUID, database: Database) -> None:
    """Once after an upgrade: jobs scored before scores had parts are scored again."""
    async with AsyncSession(database.engine) as session:
        old = await session.scalar(
            select(DiscoveryMatch.id)
            .where(
                DiscoveryMatch.user_id == user_id,
                DiscoveryMatch.state == "new",
                DiscoveryMatch.parts == {},
            )
            .limit(1)
        )
    if old is not None:
        await rescore_open(user_id=user_id, database=database)


PER_COMPANY = 2
_COMPANY_NOISE = re.compile(
    r"\b(?:inc|llc|ltd|limited|plc|gmbh|corp|corporation|co|company)\b|[^\w\s]", re.I
)


def _same(text: str) -> str:
    return " ".join(_COMPANY_NOISE.sub(" ", text.casefold()).split())


def spread_companies(
    rows: Sequence[DiscoveryMatch], per_company: int = PER_COMPANY
) -> list[DiscoveryMatch]:
    """The list to decide from: one row per job, and a few per company at most.

    Rows come best first, so the ones kept are the best. A job board that re-posts many
    roles would otherwise fill the page; the rest stay in All jobs. The same title from
    the same company found through two sources shows once.
    """
    seen: set[tuple[str, str]] = set()
    per: dict[str, int] = {}
    out: list[DiscoveryMatch] = []
    for row in rows:
        company = _same(row.company) or row.url
        job = (company, _same(row.title))
        if job in seen or per.get(company, 0) >= per_company:
            continue
        seen.add(job)
        per[company] = per.get(company, 0) + 1
        out.append(row)
    return out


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


FIT_BANDS = {"strong": (70, 100), "good": (50, 69), "possible": (1, 49)}
SORTS = ("foryou", "fit", "newest")
MAX_PAGE_SIZE = 100


def _when(row: DiscoveryMatch) -> float:
    return (row.posted_at or row.found_at).timestamp()


async def _hide_abroad_for(database: Database, user_id: uuid.UUID) -> bool:
    async with AsyncSession(database.engine) as session:
        return await _hide_abroad(session, user_id)


async def browse(
    *,
    user_id: uuid.UUID,
    database: Database,
    q: str = "",
    reach: int | None = None,
    source: str | None = None,
    days: int = 0,
    work_mode: str | None = None,
    level: str | None = None,
    job_type: str | None = None,
    fit: str | None = None,
    sort: str = "foryou",
    page: int = 1,
    size: int = 25,
    others: bool = False,
    place: str | None = None,
    paid: bool = False,
) -> BrowseOut:
    """Every job found and not yet decided on, filtered, ordered and paged.

    Jobs that fit none of the person's roles (a score of 0, kept only because they are
    nearby) are left out unless `others` asks for them; `others` in the answer says how
    many there are, so the page can offer them. When shown they always come last.

    The person's rows number in the low thousands at most, so the posting-text facts
    (work mode, level, type) are read from the first part of each text here, after the
    database has narrowed the rows by everything it can.
    """
    if (
        sort not in SORTS
        or (fit is not None and fit not in FIT_BANDS)
        or (reach is not None and not 0 <= reach <= 4)
        or not 0 <= days <= 60
        or not 1 <= size <= MAX_PAGE_SIZE
        or page < 1
        or len(q) > 120
    ):
        raise invalid()
    conditions = [
        DiscoveryMatch.user_id == user_id,
        DiscoveryMatch.state.in_(("new", "listed")),
    ]
    if reach is not None:
        conditions.append(DiscoveryMatch.reach == reach)
    elif await _hide_abroad_for(database, user_id):
        conditions.append(DiscoveryMatch.reach != places.REACH_AFRICA)
    if source:
        conditions.append(DiscoveryMatch.source == source)
    if days:
        conditions.append(
            func.coalesce(DiscoveryMatch.posted_at, DiscoveryMatch.found_at)
            >= datetime.now(UTC) - timedelta(days=days)
        )
    if fit:
        low, high = FIT_BANDS[fit]
        conditions.append(DiscoveryMatch.score.between(low, high))
    for word in q.split():
        like = (
            "%"
            + word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            + "%"
        )
        conditions.append(
            or_(
                DiscoveryMatch.title.ilike(like, escape="\\"),
                DiscoveryMatch.company.ilike(like, escape="\\"),
                DiscoveryMatch.location.ilike(like, escape="\\"),
            )
        )
    async with AsyncSession(database.engine) as session:
        rows = list(
            (await session.execute(select(DiscoveryMatch).where(*conditions)))
            .scalars()
            .all()
        )
    out: list[tuple[DiscoveryMatch, MatchOut]] = []
    unrelated = 0
    for row in rows:
        if listing_page(row.title):
            continue
        shown = match_out(row)
        if work_mode and shown.facts["workMode"] != work_mode:
            continue
        if level and shown.facts["level"] != level:
            continue
        if job_type and shown.facts["jobType"] != job_type:
            continue
        if place and shown.facts["place"] != place:
            continue
        if paid and not row.salary:
            continue
        if row.score <= 0:
            unrelated += 1
            if not others:
                continue
        out.append((row, shown))
    # A job that fits the person's roles always comes before one that does not.
    if sort == "foryou":
        out.sort(key=lambda p: (p[0].score <= 0, p[0].reach, -p[0].score, -_when(p[0])))
    elif sort == "fit":
        out.sort(key=lambda p: (-p[0].score, p[0].reach, -_when(p[0])))
    else:
        out.sort(key=lambda p: (p[0].score <= 0, -_when(p[0]), p[0].reach, -p[0].score))
    pages = max(1, -(-len(out) // size))
    at = min(page, pages)
    start = (at - 1) * size
    return BrowseOut(
        items=[m for _, m in out[start : start + size]],
        total=len(out),
        page=at,
        pages=pages,
        others=unrelated,
    )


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
