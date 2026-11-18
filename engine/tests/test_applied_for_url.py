"""Marking the job at an application page's address as applied."""

from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI

from engine.config import Settings
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add

URL = "/internal/jobs/applied-for-url"
PAGE = "https://job-boards.eu.greenhouse.io/acme/jobs/123"


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    yield application
    await application.state.database.dispose()


async def test_marks_a_saved_job_applied(app: FastAPI) -> None:
    async with http(app) as client:
        job = await add(client, url=PAGE)
        r = await client.post(
            URL, headers=auth(USER_A), json={"url": PAGE + "/?gh_src=x"}
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["matched"] is True and body["already"] is False
        assert body["jobId"] == job["id"]
        got = await client.get(f"/internal/jobs/{job['id']}", headers=auth(USER_A))
    assert got.json()["stage"] == "applied"
    assert got.json()["appliedAt"] is not None


async def test_never_moves_a_job_backwards(app: FastAPI) -> None:
    async with http(app) as client:
        job = await add(client, url=PAGE)
        await client.patch(
            f"/internal/jobs/{job['id']}",
            headers=auth(USER_A),
            json={"stage": "interviewing"},
        )
        r = await client.post(URL, headers=auth(USER_A), json={"url": PAGE})
        got = await client.get(f"/internal/jobs/{job['id']}", headers=auth(USER_A))
    assert r.json()["matched"] is True and r.json()["already"] is True
    assert got.json()["stage"] == "interviewing"


async def test_unknown_page_and_other_users_job_are_not_matched(app: FastAPI) -> None:
    async with http(app) as client:
        await add(client, url=PAGE)
        none = await client.post(
            URL, headers=auth(USER_A), json={"url": "https://x.example/jobs/9"}
        )
        other = await client.post(URL, headers=auth(USER_B), json={"url": PAGE})
    assert none.json()["matched"] is False
    assert other.json()["matched"] is False


async def test_rejects_extra_fields(app: FastAPI) -> None:
    async with http(app) as client:
        r = await client.post(
            URL, headers=auth(USER_A), json={"url": PAGE, "stage": "offer"}
        )
    assert r.status_code == 422
