"""The job post must be there before its CV can be downloaded."""

import uuid
from collections.abc import AsyncIterator, Iterator
from typing import Any

import pytest
from fastapi import FastAPI

from engine.config import Settings
from engine.errors import ApiError
from engine.jobs import fetch, post_check, service
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.test_cv_routes import USER_B, auth, http

URL = "https://jobs.example/kito/roles/123"
TITLE = "Payroll Officer (Nairobi)"


@pytest.fixture(autouse=True)
def fresh() -> Iterator[None]:
    service._recent.clear()
    post_check._kept.clear()
    yield
    service._recent.clear()
    post_check._kept.clear()


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    yield application
    await application.state.database.dispose()


def page(
    text: str, *, final: str = URL, title: str = "", markup: str = ""
) -> fetch.Page:
    return fetch.Page(text, title, final, False, markup)


@pytest.mark.parametrize(
    ("found", "says"),
    [
        (page("Kito. Payroll officer. Run payroll for 40 staff."), "open"),
        (page("Apply", title="Payroll Officer | Kito"), "open"),
        (page("", markup='{"@type": "JobPosting"}'), "open"),
        (page("Payroll Officer. Once this position has been filled we write."), "open"),
        (page("Payroll Officer. This job is no longer available."), "gone"),
        (page("Payroll Officer. We are no longer accepting applications."), "gone"),
        (page("The role you\u2019re looking for has been filled."), "gone"),
        (page("Job not found"), "gone"),
        # Sent to the list of all jobs, which may name the same title.
        (page("Payroll Officer", final="https://jobs.example/kito"), "unsure"),
        (page("Payroll Officer", final="https://jobs.example/"), "unsure"),
        # An empty shell that a browser fills in, or a page about something else.
        (page("Enable JavaScript"), "unsure"),
        (page("Welcome to our careers site"), "unsure"),
    ],
)
def test_what_a_page_says_about_the_job(found: fetch.Page, says: str) -> None:
    assert post_check.read_page(found, url=URL, title=TITLE) == says


async def test_a_missing_page_is_gone_and_a_closed_door_is_unsure() -> None:
    async def missing(_: str) -> fetch.Page:
        raise fetch.PageGoneError(422, "not_a_page", "x")

    async def forbidden(_: str) -> fetch.Page:
        raise ApiError(422, "robots_disallowed", "x")

    user = uuid.uuid4()
    assert await post_check.look(user, "https://a.example/1", TITLE, missing) == "gone"
    assert (
        await post_check.look(user, "https://a.example/2", TITLE, forbidden) == "unsure"
    )


async def test_an_answer_is_kept_for_a_while(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = 0
    clock = 1000.0

    async def reader(_: str) -> fetch.Page:
        nonlocal calls
        calls += 1
        return page("Payroll Officer") if calls > 1 else page("Job not found")

    monkeypatch.setattr("engine.jobs.post_check.time.monotonic", lambda: clock)
    user = uuid.uuid4()
    assert await post_check.look(user, URL, TITLE, reader) == "gone"
    clock += 5
    assert await post_check.look(user, URL, TITLE, reader) == "gone"
    clock += 30
    assert await post_check.look(user, URL, TITLE, reader) == "open"
    clock += 60
    assert await post_check.look(user, URL, TITLE, reader) == "open"
    assert calls == 2


async def _job(client: Any, url: str | None) -> str:
    body = {"company": "Kito", "title": "Payroll Officer", "text": "Run payroll. " * 9}
    made = await client.post(
        "/internal/jobs", headers=auth(), json={**body, **({"url": url} if url else {})}
    )
    assert made.status_code == 201, made.text
    return str(made.json()["id"])


async def test_no_download_when_the_post_is_gone(
    app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    says = page("Job not found")

    async def reader(_: str) -> fetch.Page:
        return says

    monkeypatch.setattr(fetch, "fetch_page", reader)
    async with http(app) as client:
        job = await _job(client, URL)
        file = f"/internal/jobs/{job}/kits/{uuid.uuid4()}/export"
        wanted = {"format": "pdf", "name": "Amina"}

        async def ask(**more: object) -> str:
            r = await client.post(file, headers=auth(), json={**wanted, **more})
            return str(r.json()["code"])

        r = await client.get(f"/internal/jobs/{job}/post", headers=auth())
        assert r.json() == {"status": "gone", "url": URL}
        assert await ask() == "post_gone"
        # The person's word does not bring back a post that says it is gone.
        assert await ask(postSeen=True) == "post_gone"

        post_check._kept.clear()
        says = page("Enable JavaScript")
        assert await ask() == "post_unsure"
        assert await ask(postSeen="yes") == "post_unsure"
        # Past the check, the made-up document is simply not found.
        assert await ask(postSeen=True) == "not_found"

        post_check._kept.clear()
        says = page("Payroll Officer")
        assert await ask() == "not_found"

        # Once applied, the CV that was sent can be saved again.
        post_check._kept.clear()
        says = page("Job not found")
        await client.patch(
            f"/internal/jobs/{job}", headers=auth(), json={"stage": "applied"}
        )
        assert await ask() == "not_found"


async def test_a_job_without_a_link_has_nothing_to_check(app: FastAPI) -> None:
    async with http(app) as client:
        job = await _job(client, None)
        r = await client.get(f"/internal/jobs/{job}/post", headers=auth())
        assert r.json() == {"status": "none", "url": None}
        other = await client.get(f"/internal/jobs/{job}/post", headers=auth(USER_B))
        assert other.status_code == 404
