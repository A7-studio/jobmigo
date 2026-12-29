"""Public job pages: only company-board jobs, plain text, groups with enough jobs."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from engine.catalogue import public
from engine.catalogue.jobs import job_key
from engine.config import Settings
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade

AT = datetime(2026, 12, 20, tzinfo=UTC)
AUTH = {"authorization": f"Bearer {TOKEN}"}


async def add(
    db_url: str,
    url: str,
    title: str,
    *,
    origin: str = "greenhouse:acme",
    remote: bool = True,
    location: str = "Remote",
    description: str = "<p>Build things.</p>",
    closed: bool = False,
    days_ago: int = 0,
) -> str:
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "insert into engine.catalogue_job (url, key, origin, source, company,"
            " title, location, remote, description, markup, posted_at, first_seen_at,"
            " last_seen_at, closed_at) values ($1, $2, $3, 'greenhouse', 'Acme Inc',"
            " $4, $5, $6, $7, true, $8, $8, $8, $9)",
            url,
            job_key(url),
            origin,
            title,
            location,
            remote,
            description,
            AT - timedelta(days=days_ago),
            AT if closed else None,
        )
    finally:
        await connection.close()
    return job_key(url)


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    yield application
    await application.state.database.dispose()


def client(app: FastAPI) -> AsyncClient:
    return AsyncClient(
        transport=ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://engine.test",
    )


def test_markup_becomes_plain_paragraphs() -> None:
    parts = public.paragraphs(
        "<h2>About</h2><p>We pay &amp; ship.<br>Daily.</p>"
        "<ul><li>Flutter</li><li>Dart</li></ul><script>x</script>",
        markup=True,
    )
    assert parts == [
        "About",
        "We pay & ship.",
        "Daily.",
        "\u2022 Flutter",
        "\u2022 Dart",
        "x",
    ]
    assert all("<" not in p for p in parts)


def test_a_summary_ends_at_a_sentence() -> None:
    first = "We build payments for Africa and beyond. " * 4
    text = public.summary_of([first + "x" * 400])
    assert text.endswith(".")
    assert len(text) <= public.SUMMARY_CHARS


def test_a_summary_leaves_out_bullet_points() -> None:
    parts = ["We build payments.", "\u2022 Dart", "Fully remote."]
    assert public.summary_of(parts) == "We build payments. Fully remote."
    assert public.summary_of(["\u2022 Dart"]) == "Dart"


def test_a_slug_reads_well_and_ends_with_the_key() -> None:
    assert (
        public.slug_of("Senior Flutter Engineer (Remote)", "Acme Inc", "0123456789ab")
        == "senior-flutter-engineer-remote-acme-inc-0123456789ab"
    )
    assert public.slug_of("\u00c9quipe", "", "0123456789ab") == "equipe-0123456789ab"


async def test_public_routes_need_the_token_but_no_user(app: FastAPI) -> None:
    async with client(app) as http:
        refused = await http.get("/catalogue/jobs")
        allowed = await http.get("/catalogue/jobs", headers=AUTH)
    assert refused.status_code == 401
    assert allowed.status_code == 200
    assert allowed.json() == {
        "total": 0,
        "page": 1,
        "perPage": public.PER_PAGE,
        "group": None,
        "jobs": [],
    }


async def test_only_open_jobs_from_company_boards_are_listed(
    app: FastAPI, db_url: str
) -> None:
    await add(db_url, "https://boards.greenhouse.io/acme/jobs/1", "Flutter Engineer")
    await add(db_url, "https://boards.greenhouse.io/acme/jobs/2", "Old", closed=True)
    await add(db_url, "https://remoteok.com/1", "Feed Job", origin="remoteok")
    async with client(app) as http:
        listed = (await http.get("/catalogue/jobs", headers=AUTH)).json()
    assert [j["title"] for j in listed["jobs"]] == ["Flutter Engineer"]
    job = listed["jobs"][0]
    assert job["slug"].startswith("flutter-engineer-acme-inc-")
    assert job["summary"] == "Build things."


async def test_a_job_page_shows_a_closed_job_and_hides_feed_jobs(
    app: FastAPI, db_url: str
) -> None:
    gone = await add(
        db_url, "https://boards.greenhouse.io/acme/jobs/2", "Old", closed=True
    )
    feed = await add(db_url, "https://remoteok.com/1", "Feed Job", origin="remoteok")
    async with client(app) as http:
        closed = await http.get(f"/catalogue/jobs/{gone}", headers=AUTH)
        hidden = await http.get(f"/catalogue/jobs/{feed}", headers=AUTH)
        bad = await http.get("/catalogue/jobs/not-a-key", headers=AUTH)
    assert closed.status_code == 200
    assert closed.json()["closedAt"] is not None
    assert closed.json()["url"] == "https://boards.greenhouse.io/acme/jobs/2"
    assert closed.json()["description"] == ["Build things."]
    assert hidden.status_code == 404
    assert bad.status_code == 404


async def test_a_group_needs_enough_jobs(app: FastAPI, db_url: str) -> None:
    for n in range(public.MIN_GROUP):
        await add(
            db_url,
            f"https://boards.greenhouse.io/acme/jobs/{n}",
            f"Senior Flutter Engineer {n}",
            days_ago=n,
        )
    await add(db_url, "https://boards.greenhouse.io/acme/jobs/99", "Sales Lead")
    await add(
        db_url,
        "https://boards.greenhouse.io/acme/jobs/50",
        "Mobile Developer",
        remote=False,
        location="Nairobi, Kenya",
    )
    async with client(app) as http:
        groups = (await http.get("/catalogue/groups", headers=AUTH)).json()
        mobile = await http.get(
            "/catalogue/jobs?group=remote-mobile-developer-jobs", headers=AUTH
        )
        sales = await http.get("/catalogue/jobs?group=remote-sales-jobs", headers=AUTH)
        unknown = await http.get("/catalogue/jobs?group=nope", headers=AUTH)
        sitemap = (await http.get("/catalogue/sitemap", headers=AUTH)).json()
        key = job_key("https://boards.greenhouse.io/acme/jobs/0")
        page = (await http.get(f"/catalogue/jobs/{key}", headers=AUTH)).json()
    slugs = {g["slug"] for g in groups}
    assert "remote-mobile-developer-jobs" in slugs
    assert "remote-software-engineer-jobs" in slugs
    assert "remote-sales-jobs" not in slugs  # one job is not enough
    body = mobile.json()
    assert body["total"] == public.MIN_GROUP  # the Nairobi job is not remote
    assert body["group"]["count"] == public.MIN_GROUP
    assert body["jobs"][0]["title"] == "Senior Flutter Engineer 0"  # newest first
    assert sales.status_code == 404
    assert unknown.status_code == 404
    assert "remote-mobile-developer-jobs" in sitemap["groups"]
    assert len(sitemap["jobs"]) == public.MIN_GROUP + 2
    assert {g["slug"] for g in page["groups"]} >= {"remote-mobile-developer-jobs"}
    assert len(page["similar"]) == public.MIN_GROUP - 1
