"""Company boards found by site-limited searches, shared by everyone.

Twice a day at most, the target role of someone who uses Google Jobs is searched on one
board host. Only the board name is taken from the answer; its postings are read from the
board's own public feed during the daily search. Neither stored list holds a user id.
"""

import asyncio
import logging
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from functools import partial

from sqlalchemy import delete, func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.discovery import sources
from engine.models import (
    BoardSearch,
    DiscoverySetting,
    FoundBoard,
    SourceCall,
    Track,
)

log = logging.getLogger("engine")

# The key's allowance is counted for the whole engine under this id.
EVERYONE = uuid.UUID(int=0)
SOURCE = "serpapi_sites"
SEARCHES_PER_DAY = 2
SEARCHES_PER_MONTH = 60
# Everything the key may spend in a month, Google Jobs included.
KEY_PER_MONTH = 200
SEARCH_AGAIN_AFTER = timedelta(days=7)
KEEP = timedelta(days=30)
READ_PER_RUN = 15
READ_SECONDS = 60.0


def words_of(roles: Sequence[Sequence[str]]) -> list[str]:
    """The first target role of each track as search words, without repeats."""
    words = (sources.search_words(r[0]) for r in roles if r)
    return list(dict.fromkeys(w for w in words if w))


async def _wanted_words(session: AsyncSession) -> list[str]:
    """What to search for: only people who search daily and ticked Google Jobs."""
    rows = await session.scalars(
        select(Track.target_roles)
        .join(DiscoverySetting, DiscoverySetting.user_id == Track.user_id)
        .where(
            DiscoverySetting.enabled.is_(True),
            DiscoverySetting.sources.contains(["serpapi"]),
        )
    )
    return words_of(list(rows))


async def _claim(database: Database, now: datetime) -> tuple[str, str] | None:
    """Take the next search, counted before it is made so two callers cannot overrun."""
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month = now.strftime("%Y-%m")
    async with AsyncSession(database.engine) as session:
        # One claim at a time; the lock ends with the transaction.
        await session.execute(
            text("select pg_advisory_xact_lock(hashtext('jobmigo.board_search'))")
        )
        made_today = await session.scalar(
            select(func.count())
            .select_from(BoardSearch)
            .where(BoardSearch.searched_at >= today)
        )
        if (made_today or 0) >= SEARCHES_PER_DAY:
            return None
        used = {
            row.source: row.calls
            for row in await session.execute(
                select(SourceCall.source, SourceCall.calls).where(
                    SourceCall.user_id == EVERYONE,
                    SourceCall.month == month,
                    SourceCall.source.in_((SOURCE, "serpapi")),
                )
            )
        }
        if used.get(SOURCE, 0) >= SEARCHES_PER_MONTH:
            return None
        if sum(used.values()) >= KEY_PER_MONTH:
            return None
        last = {
            (row.words, row.kind): row.searched_at
            for row in await session.scalars(select(BoardSearch))
        }
        never = datetime.min.replace(tzinfo=UTC)
        due = [
            (words, kind)
            for words in await _wanted_words(session)
            for kind in sources.BOARD_HOSTS
            if last.get((words, kind), never) <= now - SEARCH_AGAIN_AFTER
        ]
        if not due:
            return None
        words, kind = min(due, key=lambda pair: (last.get(pair, never), pair))
        await session.execute(
            insert(BoardSearch)
            .values(words=words, kind=kind, searched_at=now)
            .on_conflict_do_update(
                index_elements=["words", "kind"], set_={"searched_at": now}
            )
        )
        await session.execute(
            insert(SourceCall)
            .values(user_id=EVERYONE, source=SOURCE, month=month, calls=1)
            .on_conflict_do_update(
                index_elements=["user_id", "source", "month"],
                set_={"calls": SourceCall.calls + 1},
            )
        )
        await session.commit()
        return words, kind


async def _refund(database: Database, now: datetime) -> None:
    async with AsyncSession(database.engine) as session:
        await session.execute(
            update(SourceCall)
            .where(
                SourceCall.user_id == EVERYONE,
                SourceCall.source == SOURCE,
                SourceCall.month == now.strftime("%Y-%m"),
                SourceCall.calls > 0,
            )
            .values(calls=SourceCall.calls - 1)
        )
        await session.commit()


async def _forget_old(database: Database, now: datetime) -> None:
    async with AsyncSession(database.engine) as session:
        await session.execute(
            delete(FoundBoard).where(FoundBoard.found_at < now - KEEP)
        )
        # A search of words still in use stays however old: without it the pair would
        # look never searched and take another pair's turn.
        await session.execute(
            delete(BoardSearch).where(
                BoardSearch.searched_at < now - KEEP,
                BoardSearch.words.not_in(await _wanted_words(session)),
            )
        )
        await session.commit()


async def find(
    database: Database,
    key: str | None,
    get: sources.Getter,
    now: datetime | None = None,
) -> int:
    """Make today's searches that are still due. Returns how many were answered."""
    now = now or datetime.now(UTC)
    await _forget_old(database, now)
    if not key:
        return 0
    done = 0
    while claimed := await _claim(database, now):
        words, kind = claimed
        answered: list[bool] = []
        try:
            boards = await sources.find_boards(
                get, key, words, kind, partial(answered.append, True)
            )
        except sources.FeedError as error:
            log.warning("board search %s", error)
            if not answered:
                await _refund(database, now)
            break  # try the rest on another tick, not against a failing service
        except BaseException:
            if not answered:
                await _refund(database, now)
            raise
        done += 1
        if boards:
            async with AsyncSession(database.engine) as session:
                await session.execute(
                    insert(FoundBoard)
                    .values(
                        [
                            {"board": board, "words": words, "found_at": now}
                            for board in boards
                        ]
                    )
                    .on_conflict_do_update(
                        index_elements=["board", "words"], set_={"found_at": now}
                    )
                )
                await session.commit()
    return done


async def read(
    database: Database,
    roles: Sequence[Sequence[str]],
    own: Sequence[str],
    get: sources.Getter,
) -> tuple[list[sources.Posting], list[str]]:
    """Postings of the newest boards found for these roles, besides the person's own."""
    words = words_of(roles)
    if not words:
        return [], []
    async with AsyncSession(database.engine) as session:
        boards = list(
            await session.scalars(
                select(FoundBoard.board)
                .where(
                    FoundBoard.words.in_(words),
                    FoundBoard.found_at >= datetime.now(UTC) - KEEP,
                    FoundBoard.board.not_in([entry.lower() for entry in own]),
                )
                .group_by(FoundBoard.board)
                .order_by(func.max(FoundBoard.found_at).desc(), FoundBoard.board)
                .limit(READ_PER_RUN)
            )
        )
    postings: list[sources.Posting] = []
    gone: list[str] = []
    failed = 0
    try:
        async with asyncio.timeout(READ_SECONDS):
            for entry in boards:
                parsed = sources.parse_board(entry)
                if parsed is None:
                    continue
                kind, token = parsed
                try:
                    postings.extend(await sources.BOARDS[kind](get, token))
                except sources.FeedError as error:
                    if error.status == 404:
                        gone.append(entry)
                    else:
                        failed += 1
                except Exception:  # one board's oddity must not stop the others
                    failed += 1
    except TimeoutError:
        log.warning("reading found boards reached its time limit")
    if gone:
        async with AsyncSession(database.engine) as session:
            await session.execute(delete(FoundBoard).where(FoundBoard.board.in_(gone)))
            await session.commit()
    if not failed:
        return postings, []
    noun = "board" if failed == 1 else "boards"
    return postings, [f"{failed} newly found company {noun} could not be read."]
