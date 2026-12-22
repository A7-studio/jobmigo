"""Companies for the shared job catalogue, and the public job board each one uses.

Run on the server: `python -m engine.catalogue.companies [--limit N]`.

1. Reads the open list of remote-friendly companies (remoteintech/remote-jobs on GitHub,
   ISC licence): name, website, careers page, region and remote policy.
2. Adds the company boards Jobmigo's searches already found (`found_board`).
3. For each company not checked in the last 30 days, reads its careers page through the
   same guarded reader as a pasted job link (public addresses only, robots.txt obeyed),
   looks for a link to a Greenhouse, Lever, Ashby or Workable board, and keeps the board
   only once its public job list answers. Board names are never guessed from a company's
   name, since a guess can be another company's board.

Nothing here holds a user id, and nothing reads LinkedIn or Indeed.
"""

import argparse
import asyncio
import re
import sys
from collections import Counter
from collections.abc import Awaitable, Callable, Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit

import httpx
from sqlalchemy import delete, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from engine.db import Database
from engine.discovery import sources
from engine.errors import ApiError
from engine.jobs.fetch import Page, fetch_page
from engine.models import CatalogueCompany, FoundBoard

LIST_TREE = (
    "https://api.github.com/repos/remoteintech/remote-jobs/git/trees/main?recursive=1"
)
LIST_RAW = "https://raw.githubusercontent.com/remoteintech/remote-jobs/main/"
LIST_DIR = "src/companies/"
MAX_FILE_BYTES = 256 * 1024
MAX_COMPANIES = 5000
RECHECK_DAYS = 30
AT_ONCE = 6

Getter = Callable[[str], Awaitable[Any]]
TextGetter = Callable[[str], Awaitable[str]]
PageReader = Callable[[str], Awaitable[Page]]

_SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,99}")
_FIELD = re.compile(r"^([a-z_]+):\s*(.*)$")
_FIELDS = ("title", "slug", "website", "careers_url", "region", "remote_policy")

# A board link on a careers page: the system and the company's name on it. Only these
# hosts, whose public job lists Jobmigo can read, count.
_NAME = r"([A-Za-z0-9][A-Za-z0-9_-]{0,59})"
_BOARD_LINKS = (
    (
        "greenhouse",
        re.compile(
            r"(?:boards|job-boards)\.greenhouse\.io/"
            r"(?:embed/job_board(?:/js)?\?(?:[^\"'\s<>]*&(?:amp;)?)?for=)?" + _NAME
        ),
    ),
    # Pages that load their jobs themselves name the board's API address instead.
    ("greenhouse", re.compile(r"boards-api\.greenhouse\.io/v1/boards/" + _NAME)),
    ("lever", re.compile(r"jobs\.lever\.co/" + _NAME)),
    ("lever", re.compile(r"api\.lever\.co/v0/postings/" + _NAME)),
    ("ashby", re.compile(r"jobs\.ashbyhq\.com/" + _NAME)),
    ("ashby", re.compile(r"api\.ashbyhq\.com/posting-api/job-board/" + _NAME)),
    ("workable", re.compile(r"apply\.workable\.com/" + _NAME)),
)
_NOT_TOKENS = {"embed", "api", "j", "jobs", "v1", "careers", "static", "assets"}


@dataclass(frozen=True)
class ListedCompany:
    slug: str
    name: str
    website: str | None
    careers_url: str | None
    region: str | None
    remote_policy: str | None


def _link(value: str | None) -> str | None:
    """A plain http(s) address, or None."""
    if not value:
        return None
    try:
        parts = urlsplit(value)
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    return value[:2000]


def parse_company(text: str) -> ListedCompany | None:
    """The fields Jobmigo uses from one company file; None without front matter."""
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return None
    found: dict[str, str] = {}
    for line in lines[1:]:
        if line.strip() == "---":
            break
        match = _FIELD.match(line)
        if match and match.group(1) in _FIELDS:
            found[match.group(1)] = match.group(2).strip().strip("\"'").strip()
    slug = found.get("slug", "").lower()
    name = found.get("title", "")[:200]
    if not _SLUG.fullmatch(slug) or not name:
        return None
    return ListedCompany(
        slug=slug,
        name=name,
        website=_link(found.get("website")),
        careers_url=_link(found.get("careers_url")),
        region=found.get("region", "")[:60] or None,
        remote_policy=found.get("remote_policy", "")[:60] or None,
    )


def boards_in_page(markup: str) -> list[str]:
    """Board names linked from a page, most-linked first, written "lever:acme"."""
    counts: Counter[str] = Counter()
    for kind, pattern in _BOARD_LINKS:
        for match in pattern.finditer(markup):
            token = match.group(1).lower()
            if token not in _NOT_TOKENS:
                counts[f"{kind}:{token}"] += 1
    return [board for board, _ in counts.most_common()]


async def open_jobs(board: str, get: Getter) -> int:
    """How many jobs a board's public list holds. A `FeedError` means no such board."""
    kind, _, token = board.partition(":")
    if kind == "workable":
        data = await get(f"https://apply.workable.com/api/v1/widget/accounts/{token}")
        jobs = data.get("jobs") if isinstance(data, dict) else None
        if not isinstance(jobs, list):
            raise sources.FeedError("answered badly")
        return len(jobs)
    if sources.parse_board(board) is None:
        raise sources.FeedError("is not a board we can read")
    return len(await sources.BOARDS[kind](get, token))


async def fetch_text(url: str) -> str:
    """One small text file from the fixed list host, with a timeout and a size cap."""
    try:
        async with (
            asyncio.timeout(sources.TOTAL_SECONDS),
            httpx.AsyncClient(
                timeout=sources.TIMEOUT_SECONDS,
                headers={"User-Agent": sources.USER_AGENT},
                follow_redirects=False,
            ) as client,
            client.stream("GET", url) as response,
        ):
            if response.status_code != 200:
                raise sources.FeedError(f"answered with status {response.status_code}")
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > MAX_FILE_BYTES:
                    raise sources.FeedError("sent more than the size limit")
        return bytes(body).decode("utf-8", errors="replace")
    except sources.FeedError:
        raise
    except TimeoutError:
        raise sources.FeedError("took too long to answer") from None
    except httpx.HTTPError:
        raise sources.FeedError("could not be reached") from None


async def read_list(get: Getter, get_text: TextGetter) -> list[ListedCompany]:
    """Every company in the open list. Files that cannot be read are left out."""
    tree = await get(LIST_TREE)
    entries = tree.get("tree") if isinstance(tree, dict) else None
    if not isinstance(entries, list):
        raise sources.FeedError("answered badly")
    paths = [
        str(e["path"])
        for e in entries
        if isinstance(e, dict)
        and e.get("type") == "blob"
        and str(e.get("path", "")).startswith(LIST_DIR)
        and str(e.get("path", "")).endswith(".md")
    ][:MAX_COMPANIES]
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(path: str) -> ListedCompany | None:
        async with gate:
            try:
                return parse_company(await get_text(LIST_RAW + path))
            except sources.FeedError:
                return None

    found = await asyncio.gather(*(one(p) for p in paths))
    return list({c.slug: c for c in found if c is not None}.values())


def found_board(slug: str) -> str | None:
    """The board a found company stands for, from its slug "found-lever-acme"."""
    if not slug.startswith("found-"):
        return None
    kind, _, token = slug.removeprefix("found-").partition("-")
    parsed = sources.parse_board(f"{kind}:{token}")
    return f"{parsed[0]}:{parsed[1]}" if parsed else None


@dataclass(frozen=True)
class Checked:
    board: str | None
    open_jobs: int | None
    problem: str | None


async def check(
    careers_url: str | None,
    website: str | None,
    known_board: str | None,
    get: Getter,
    read_page: PageReader,
) -> Checked:
    """The board a company uses and its open jobs, or why none was found."""
    candidates: list[str] = []
    if known_board:
        candidates.append(known_board)
    else:
        page_url = careers_url or website
        if not page_url:
            return Checked(None, None, "No careers page or website listed.")
        candidates.extend(boards_in_page(page_url))
        try:
            page = await read_page(page_url)
        except ApiError as error:
            if not candidates:
                return Checked(None, None, f"Careers page: {error.message}")
        else:
            candidates.extend(boards_in_page(f"{page.final_url}\n{page.markup}"))
    tried = list(dict.fromkeys(candidates))[:3]
    if not tried:
        return Checked(
            None, None, "No Greenhouse, Lever, Ashby or Workable board linked."
        )
    for board in tried:
        try:
            return Checked(board, await open_jobs(board, get), None)
        except sources.FeedError:
            continue
    return Checked(None, None, f"Board {tried[0]} did not answer.")


async def _read_page(url: str) -> Page:
    return await fetch_page(url)


async def run(
    database: Database,
    *,
    limit: int | None = None,
    recheck_days: int = RECHECK_DAYS,
    get: Getter = sources.http_get,
    get_text: TextGetter = fetch_text,
    read_page: PageReader = _read_page,
    now: datetime | None = None,
) -> dict[str, int]:
    """Refresh the list, add found boards, and check the companies that are due."""
    at = now or datetime.now(UTC)
    listed = await read_list(get, get_text)
    async with AsyncSession(database.engine) as session:
        for company in listed:
            values = {
                "slug": company.slug,
                "name": company.name,
                "website": company.website,
                "careers_url": company.careers_url,
                "region": company.region,
                "remote_policy": company.remote_policy,
                "source": "remoteintech",
            }
            statement = insert(CatalogueCompany).values(**values)
            await session.execute(
                statement.on_conflict_do_update(
                    index_elements=["slug"],
                    set_={k: v for k, v in values.items() if k != "slug"}
                    | {"updated_at": at},
                )
            )
        known = set(
            (
                await session.scalars(
                    select(CatalogueCompany.board).where(
                        CatalogueCompany.board.is_not(None)
                    )
                )
            ).all()
        )
        found = (await session.scalars(select(FoundBoard.board).distinct())).all()
        added = 0
        for board in found:
            parsed = sources.parse_board(board)
            if parsed is None or board in known:
                continue
            kind, token = parsed
            await session.execute(
                insert(CatalogueCompany)
                .values(
                    slug=f"found-{kind}-{token}",
                    name=token,
                    source="found",
                    board=f"{kind}:{token}",
                )
                .on_conflict_do_nothing(index_elements=["slug"])
            )
            added += 1
        await session.commit()

        due_query = (
            select(CatalogueCompany)
            .where(
                or_(
                    CatalogueCompany.checked_at.is_(None),
                    CatalogueCompany.checked_at < at - timedelta(days=recheck_days),
                )
            )
            .order_by(CatalogueCompany.checked_at.nulls_first(), CatalogueCompany.slug)
        )
        if limit is not None:
            due_query = due_query.limit(limit)
        due = (await session.scalars(due_query)).all()
        work = [(c.slug, c.careers_url, c.website, found_board(c.slug)) for c in due]

    results = await _check_all(work, get, read_page)
    with_board = 0
    async with AsyncSession(database.engine) as session:
        for slug, result in results:
            with_board += result.board is not None
            await session.execute(
                update(CatalogueCompany)
                .where(CatalogueCompany.slug == slug)
                .values(
                    board=result.board,
                    open_jobs=result.open_jobs,
                    problem=result.problem,
                    checked_at=at,
                    updated_at=at,
                )
            )
        # A found board that a listed company turned out to use is the same company.
        listed_boards = select(CatalogueCompany.board).where(
            CatalogueCompany.source == "remoteintech",
            CatalogueCompany.board.is_not(None),
        )
        await session.execute(
            delete(CatalogueCompany).where(
                CatalogueCompany.source == "found",
                CatalogueCompany.board.in_(listed_boards.scalar_subquery()),
            )
        )
        await session.commit()
    return {
        "listed": len(listed),
        "found_boards_added": added,
        "checked": len(results),
        "with_board": with_board,
    }


async def _check_all(
    work: Sequence[tuple[str, str | None, str | None, str | None]],
    get: Getter,
    read_page: PageReader,
) -> list[tuple[str, Checked]]:
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(
        item: tuple[str, str | None, str | None, str | None],
    ) -> tuple[str, Checked]:
        slug, careers_url, website, board = item
        async with gate:
            try:
                return slug, await check(careers_url, website, board, get, read_page)
            except Exception:  # one company's oddity must not stop the run
                return slug, Checked(None, None, "Could not be checked.")

    return list(await asyncio.gather(*(one(item) for item in work)))


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--limit", type=int, default=None, help="check at most N")
    parser.add_argument("--recheck-days", type=int, default=RECHECK_DAYS)
    args = parser.parse_args(list(argv) if argv is not None else None)

    from engine.config import load_settings

    database = Database(load_settings().database_url)

    async def go() -> dict[str, int]:
        try:
            return await run(database, limit=args.limit, recheck_days=args.recheck_days)
        finally:
            await database.dispose()

    summary = asyncio.run(go())
    print(" ".join(f"{k}={v}" for k, v in summary.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
