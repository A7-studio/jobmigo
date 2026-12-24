"""Public job pages: the catalogue as anyone may read it, with no account.

Only jobs read from a company's own board (Greenhouse, Lever, Ashby, Workable) are
public: the company published them to be seen. Jobs from third-party feeds stay
private, used for personal matching only, until each feed's terms allow showing them.

The web server calls these routes with its token and no user id. Nothing here reads
or returns anything that belongs to a person.
"""

import html
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.auth import require_web
from engine.db import Database
from engine.errors import ApiError
from engine.models import CatalogueJob

PER_PAGE = 30
MAX_PAGE = 200
# A group page is shown, and listed, only with at least this many open jobs.
MIN_GROUP = 5
SIMILAR = 6
SUMMARY_CHARS = 300
DESCRIPTION_CHARS = 20_000
SITEMAP_MAX = 45_000
KEY = re.compile(r"^[0-9a-f]{12}$")


@dataclass(frozen=True)
class Group:
    """Jobs people search for together, such as remote frontend jobs."""

    slug: str
    title: str
    blurb: str
    words: tuple[str, ...] = ()  # any of these as whole words in the title
    remote: bool | None = True
    place: str | None = None  # in the location, for a place group


GROUPS: tuple[Group, ...] = (
    Group(
        "remote-software-engineer-jobs",
        "Remote software engineer jobs",
        "Remote software engineering and developer jobs from companies' own job pages.",
        ("engineer", "engineering", "developer", "programmer"),
    ),
    Group(
        "remote-frontend-developer-jobs",
        "Remote frontend developer jobs",
        "Remote frontend jobs: React, Vue, Angular and web UI work.",
        ("frontend", "front-end", "front end", "react", "vue", "angular", "web"),
    ),
    Group(
        "remote-backend-developer-jobs",
        "Remote backend developer jobs",
        "Remote backend jobs: Node.js, Python, Go, Java, Ruby, PHP and APIs.",
        (
            "backend",
            "back-end",
            "back end",
            "node",
            "nodejs",
            "python",
            "golang",
            "java",
            "ruby",
            "php",
            "django",
            "api",
        ),
    ),
    Group(
        "remote-full-stack-developer-jobs",
        "Remote full-stack developer jobs",
        "Remote full-stack jobs across frontend and backend.",
        ("full stack", "full-stack", "fullstack"),
    ),
    Group(
        "remote-mobile-developer-jobs",
        "Remote mobile developer jobs",
        "Remote mobile jobs: Flutter, React Native, iOS and Android.",
        ("mobile", "flutter", "ios", "android", "react native"),
    ),
    Group(
        "remote-devops-jobs",
        "Remote DevOps and cloud jobs",
        "Remote DevOps, SRE, platform and cloud infrastructure jobs.",
        (
            "devops",
            "sre",
            "site reliability",
            "platform",
            "infrastructure",
            "cloud",
        ),
    ),
    Group(
        "remote-data-jobs",
        "Remote data and AI jobs",
        "Remote data science, analytics, machine learning and AI jobs.",
        (
            "data",
            "analytics",
            "analyst",
            "machine learning",
            "ml",
            "ai",
            "scientist",
        ),
    ),
    Group(
        "remote-design-jobs",
        "Remote design jobs",
        "Remote product, UX, UI and brand design jobs.",
        ("designer", "design", "ux", "ui"),
    ),
    Group(
        "remote-product-manager-jobs",
        "Remote product manager jobs",
        "Remote product management jobs.",
        ("product manager", "product owner", "product lead"),
    ),
    Group(
        "remote-customer-support-jobs",
        "Remote customer support jobs",
        "Remote customer support, success and service jobs.",
        (
            "support",
            "customer success",
            "customer service",
            "customer experience",
        ),
    ),
    Group(
        "remote-marketing-jobs",
        "Remote marketing jobs",
        "Remote marketing, growth, content and SEO jobs.",
        ("marketing", "growth", "content", "seo", "brand"),
    ),
    Group(
        "remote-sales-jobs",
        "Remote sales jobs",
        "Remote sales, account executive and business development jobs.",
        (
            "sales",
            "account executive",
            "business development",
            "sdr",
            "bdr",
        ),
    ),
    Group(
        "jobs-in-nairobi",
        "Jobs in Nairobi",
        "Jobs based in Nairobi, Kenya, from the companies' own job pages.",
        remote=None,
        place="nairobi",
    ),
    Group(
        "jobs-in-kenya",
        "Jobs in Kenya",
        "Jobs based in Kenya, from the companies' own job pages.",
        remote=None,
        place="kenya",
    ),
)
BY_SLUG = {g.slug: g for g in GROUPS}


class _Out(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class GroupOut(_Out):
    slug: str
    title: str
    blurb: str
    count: int


class JobCard(_Out):
    key: str
    slug: str
    title: str
    company: str
    location: str | None
    remote: bool
    salary: str | None
    posted_at: datetime | None
    summary: str


class JobPage(JobCard):
    url: str
    description: list[str]
    first_seen_at: datetime
    last_seen_at: datetime
    closed_at: datetime | None
    groups: list[GroupOut]
    similar: list[JobCard]


class JobList(_Out):
    total: int
    page: int
    per_page: int
    group: GroupOut | None
    jobs: list[JobCard]


class SitemapJob(_Out):
    slug: str
    last_seen_at: datetime


class Sitemap(_Out):
    groups: list[str]
    jobs: list[SitemapJob]


# --- text --------------------------------------------------------------------------

_BREAK = re.compile(r"<\s*(?:br|/p|/div|/li|/h[1-6]|/tr|/ul|/ol)\b[^>]*>", re.I)
_ITEM = re.compile(r"<\s*li\b[^>]*>", re.I)
_TAG = re.compile(r"<[^>]*>")
_SPACES = re.compile(r"[ \t\u00a0]+")


def paragraphs(description: str, markup: bool) -> list[str]:
    """A posting as plain paragraphs: no markup reaches a public page."""
    text = description[: DESCRIPTION_CHARS * 3]
    if markup:
        text = _ITEM.sub("\n\u2022 ", _BREAK.sub("\n", text))
        text = html.unescape(_TAG.sub(" ", text))
    out: list[str] = []
    total = 0
    for line in text.splitlines():
        line = _SPACES.sub(" ", line).strip()
        if not line or line == "\u2022":
            continue
        if total + len(line) > DESCRIPTION_CHARS:
            break
        out.append(line)
        total += len(line)
    return out


def summary_of(parts: list[str]) -> str:
    """The posting's opening, cut at a sentence end near `SUMMARY_CHARS`.

    Bullet points are left out: run into the text they read as broken sentences.
    """
    prose = [p for p in parts if not p.startswith("\u2022")] or parts
    text = " ".join(p.lstrip("\u2022 ") for p in prose)
    if len(text) <= SUMMARY_CHARS:
        return text
    cut = text[:SUMMARY_CHARS]
    end = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
    if end >= SUMMARY_CHARS // 3:
        return cut[: end + 1]
    return cut[: cut.rfind(" ")].rstrip(",;:") + "\u2026"


def slug_of(title: str, company: str, key: str) -> str:
    """An address people can read: title and company, then the job's key."""
    plain = unicodedata.normalize("NFKD", f"{title} {company}")
    words = re.sub(r"[^a-z0-9]+", "-", plain.encode("ascii", "ignore").decode().lower())
    return f"{words.strip('-')[:80].strip('-') or 'job'}-{key}"


# --- queries -----------------------------------------------------------------------


def _public() -> ColumnElement[bool]:
    """Jobs from a company's own board: their origin names it, as "greenhouse:acme"."""
    return CatalogueJob.origin.contains(":")


def _open() -> ColumnElement[bool]:
    return and_(_public(), CatalogueJob.closed_at.is_(None))


def _in_group(group: Group) -> ColumnElement[bool]:
    parts: list[ColumnElement[bool]] = []
    if group.words:
        alternatives = "|".join(re.escape(w).replace("\\ ", " ") for w in group.words)
        parts.append(CatalogueJob.title.op("~*")(rf"\m({alternatives})\M"))
    if group.remote is not None:
        parts.append(CatalogueJob.remote.is_(group.remote))
    if group.place:
        parts.append(CatalogueJob.location.ilike(f"%{group.place}%"))
    return and_(*parts)


def _card(job: CatalogueJob) -> JobCard:
    return JobCard(
        key=job.key,
        slug=slug_of(job.title, job.company, job.key),
        title=job.title,
        company=job.company,
        location=job.location,
        remote=job.remote,
        salary=job.salary,
        posted_at=job.posted_at,
        summary=summary_of(paragraphs(job.description, job.markup)),
    )


async def _counts(session: AsyncSession) -> list[GroupOut]:
    columns = [
        func.count().filter(_in_group(g)).label(g.slug.replace("-", "_"))
        for g in GROUPS
    ]
    row = (await session.execute(select(*columns).where(_open()))).one()
    return [
        GroupOut(slug=g.slug, title=g.title, blurb=g.blurb, count=int(n))
        for g, n in zip(GROUPS, row, strict=True)
        if int(n) >= MIN_GROUP
    ]


def _newest() -> tuple[Any, ...]:
    seen = func.coalesce(CatalogueJob.posted_at, CatalogueJob.first_seen_at)
    return (seen.desc(), CatalogueJob.key)


def _not_found() -> ApiError:
    return ApiError(404, "not_found", "Not found.")


async def list_groups(database: Database) -> list[GroupOut]:
    async with AsyncSession(database.engine) as session:
        return await _counts(session)


async def list_jobs(database: Database, group_slug: str | None, page: int) -> JobList:
    page = min(max(page, 1), MAX_PAGE)
    async with AsyncSession(database.engine) as session:
        where = _open()
        group_out: GroupOut | None = None
        if group_slug is not None:
            group = BY_SLUG.get(group_slug)
            found = {g.slug: g for g in await _counts(session)}
            if group is None or group_slug not in found:
                raise _not_found()
            group_out = found[group_slug]
            where = and_(where, _in_group(group))
        total = int(
            await session.scalar(
                select(func.count()).select_from(CatalogueJob).where(where)
            )
            or 0
        )
        rows = await session.scalars(
            select(CatalogueJob)
            .where(where)
            .order_by(*_newest())
            .limit(PER_PAGE)
            .offset((page - 1) * PER_PAGE)
        )
        return JobList(
            total=total,
            page=page,
            per_page=PER_PAGE,
            group=group_out,
            jobs=[_card(j) for j in rows],
        )


async def get_job(database: Database, key: str) -> JobPage:
    """One public job, open or closed. A closed one is kept a while to say so."""
    if not KEY.match(key):
        raise _not_found()
    async with AsyncSession(database.engine) as session:
        job = await session.scalar(
            select(CatalogueJob).where(CatalogueJob.key == key, _public())
        )
        if job is None:
            raise _not_found()
        counts = {g.slug: g for g in await _counts(session)}
        groups: list[GroupOut] = []
        for group in GROUPS:
            if group.slug not in counts:
                continue
            hit = await session.scalar(
                select(func.count())
                .select_from(CatalogueJob)
                .where(CatalogueJob.key == key, _in_group(group))
            )
            if hit:
                groups.append(counts[group.slug])
        similar: list[JobCard] = []
        if groups:
            near = await session.scalars(
                select(CatalogueJob)
                .where(
                    _open(),
                    CatalogueJob.key != key,
                    _in_group(BY_SLUG[groups[0].slug]),
                )
                .order_by(*_newest())
                .limit(SIMILAR)
            )
            similar = [_card(j) for j in near]
        parts = paragraphs(job.description, job.markup)
        card = _card(job)
        return JobPage(
            **card.model_dump(),
            url=job.url,
            description=parts,
            first_seen_at=job.first_seen_at,
            last_seen_at=job.last_seen_at,
            closed_at=job.closed_at,
            groups=groups,
            similar=similar,
        )


async def sitemap(database: Database) -> Sitemap:
    async with AsyncSession(database.engine) as session:
        groups = [g.slug for g in await _counts(session)]
        rows = await session.execute(
            select(
                CatalogueJob.key,
                CatalogueJob.title,
                CatalogueJob.company,
                CatalogueJob.last_seen_at,
            )
            .where(_open())
            .order_by(*_newest())
            .limit(SITEMAP_MAX)
        )
        return Sitemap(
            groups=groups,
            jobs=[
                SitemapJob(slug=slug_of(t, c, k), last_seen_at=seen)
                for k, t, c, seen in rows
            ],
        )


# --- routes ------------------------------------------------------------------------

router = APIRouter(prefix="/catalogue", dependencies=[Depends(require_web)])


def _database(request: Request) -> Database:
    database: Database = request.app.state.database
    return database


@router.get("/groups")
async def groups_route(request: Request) -> list[GroupOut]:
    return await list_groups(_database(request))


@router.get("/jobs")
async def jobs_route(
    request: Request,
    group: Annotated[str | None, Query(max_length=80)] = None,
    page: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 1,
) -> JobList:
    return await list_jobs(_database(request), group, page)


@router.get("/jobs/{key}")
async def job_route(request: Request, key: str) -> JobPage:
    return await get_job(_database(request), key)


@router.get("/sitemap")
async def sitemap_route(request: Request) -> Sitemap:
    return await sitemap(_database(request))
