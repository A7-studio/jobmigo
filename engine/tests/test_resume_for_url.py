"""The CV for the job open on an application form, found by the page's address."""

import base64
from collections.abc import AsyncIterator
from typing import Any

import pytest
from fastapi import FastAPI

from engine.config import Settings
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.profile_seed import seed_profile
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add
from tests.test_kit_routes import add_track, run, save_sourced_cv

URL = "/internal/jobs/resume-for-url"
PAGE = "https://job-boards.eu.greenhouse.io/acme/jobs/123"


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    yield application
    await application.state.database.dispose()


async def pro(db_url: str, user: Any) -> None:
    await run(
        db_url,
        "insert into engine.entitlement (user_id, plan) values ($1, 'pro')"
        " on conflict (user_id) do update set plan = 'pro'",
        user,
    )


def ask(url: str = PAGE) -> dict[str, str]:
    return {"url": url, "name": "Sam Gichu", "contact": "sam@example.com"}


async def test_a_saved_job_with_a_cv_gives_a_pdf(app: FastAPI, db_url: str) -> None:
    await pro(db_url, USER_A)
    seeded = await seed_profile(db_url, USER_A)
    async with http(app) as client:
        job = await add(client, url=PAGE)
        track = await add_track(db_url, USER_A)
        await save_sourced_cv(db_url, USER_A, job["id"], track, seeded)
        # A page may add its own parameters, and a tracking tag changes nothing.
        r = await client.post(
            URL, headers=auth(USER_A), json=ask(PAGE + "/?gh_src=x&utm_source=y")
        )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["matched"] is True and body["hasCv"] is True
    assert body["jobId"] == job["id"]
    assert body["file"]["contentType"] == "application/pdf"
    assert base64.b64decode(body["file"]["data"]).startswith(b"%PDF")


async def test_a_saved_job_without_a_cv_is_matched_but_has_no_file(
    app: FastAPI, db_url: str
) -> None:
    async with http(app) as client:
        job = await add(client, url=PAGE)
        r = await client.post(URL, headers=auth(USER_A), json=ask())
    assert r.json() == {
        "matched": True,
        "jobId": job["id"],
        "company": job["company"],
        "title": job["title"],
        "hasCv": False,
        "file": None,
    }


async def test_unknown_foreign_and_unusable_addresses_are_not_matched(
    app: FastAPI, db_url: str
) -> None:
    async with http(app) as client:
        await add(client, url=PAGE)
        for who, url in [
            (USER_A, "https://job-boards.eu.greenhouse.io/other/jobs/9"),
            (USER_B, PAGE),
            (USER_A, "not a url"),
            (USER_A, "ftp://x.example.com/a"),
        ]:
            r = await client.post(URL, headers=auth(who), json=ask(url))
            assert r.status_code == 200
            assert r.json()["matched"] is False
            assert r.json()["file"] is None


async def test_a_free_plan_is_given_the_cv_it_made(app: FastAPI, db_url: str) -> None:
    seeded = await seed_profile(db_url, USER_A)
    async with http(app) as client:
        job = await add(client, url=PAGE)
        track = await add_track(db_url, USER_A)
        await save_sourced_cv(db_url, USER_A, job["id"], track, seeded)
        r = await client.post(URL, headers=auth(USER_A), json=ask())
    assert r.status_code == 200
    assert base64.b64decode(r.json()["file"]["data"]).startswith(b"%PDF")


async def test_bad_bodies_are_a_422(app: FastAPI) -> None:
    async with http(app) as client:
        for body in [{}, {"url": PAGE}, {**ask(), "extra": 1}, {**ask(), "name": ""}]:
            r = await client.post(URL, headers=auth(USER_A), json=body)
            assert r.status_code == 422
