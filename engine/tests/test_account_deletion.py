"""Deleting an account stops that person's background work."""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI

from engine.ai import gateway
from engine.ai.provider import AiRequest, AiResponse
from engine.config import Settings
from engine.main import create_app
from engine.models import Base
from tests.conftest import TOKEN
from tests.db import fetch, upgrade
from tests.test_ai_gateway import reply
from tests.test_cv_parse import GOOD
from tests.test_cv_parse_service import add_cv
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_evaluating import ENV, Smart, add_job, add_track, confirmed_profile


class Held:
    """A model that holds every reply until the test releases it."""

    name = "held"

    def __init__(self, answer: Smart | None = None) -> None:
        self.answer = answer
        self.calls = 0
        self.called = asyncio.Event()
        self.release = asyncio.Event()

    async def complete(self, request: AiRequest) -> AiResponse:
        self.calls += 1
        self.called.set()
        await self.release.wait()
        if self.answer:
            return await self.answer.complete(request)
        return reply(json.dumps(GOOD))


class Store:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error

    async def delete(self, key: str) -> None:
        if self.error:
            raise self.error


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    application.state.object_store = Store()
    application.state.ai_env = ENV
    yield application
    await application.state.parse_jobs.shutdown()
    await application.state.prepare_jobs.shutdown()
    await application.state.database.dispose()


@pytest.fixture
def model(app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> Held:
    """The held model for preparation, which reads the process environment."""
    held = Held(Smart())
    for name, value in ENV.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(gateway, "create_provider", lambda *_: held)
    return held


async def rows_of(url: str, user: uuid.UUID) -> dict[str, int]:
    found: dict[str, int] = {}
    for table in Base.metadata.sorted_tables:
        if "user_id" not in table.c:
            continue
        # The table name comes from our own models.
        query = f"select count(*) as n from engine.{table.name} where user_id = $1"  # noqa: S608
        count = (await fetch(url, query, user))[0]["n"]
        if count:
            found[table.name] = int(str(count))
    return found


async def finish(*tasks: "asyncio.Task[None]") -> None:
    await asyncio.wait_for(asyncio.gather(*tasks, return_exceptions=True), 5)


async def start_parse(app: FastAPI, url: str, user: uuid.UUID) -> str:
    cv = await add_cv(url, user)
    async with http(app) as client:
        r = await client.post(f"/internal/cv/{cv}/parse", headers=auth(user))
    assert r.status_code == 202, r.text
    return cv


async def start_preparation(app: FastAPI, url: str, user: uuid.UUID) -> str:
    await confirmed_profile(url, user)
    await add_track(url, user)
    job = await add_job(url, user)
    async with http(app) as client:
        r = await client.post(
            f"/internal/jobs/{job}/prepare", headers=auth(user), json={}
        )
    assert r.status_code == 200, r.text
    return job


async def delete(app: FastAPI, user: uuid.UUID = USER_A) -> int:
    async with http(app) as client:
        r = await asyncio.wait_for(
            client.delete("/internal/account", headers=auth(user)), 5
        )
    return r.status_code


async def test_deleting_an_account_stops_a_running_parse(
    app: FastAPI, db_url: str
) -> None:
    held = app.state.ai_provider = Held()
    await start_parse(app, db_url, USER_A)
    tasks = list(app.state.parse_jobs._tasks)
    await asyncio.wait_for(held.called.wait(), 5)

    assert await delete(app) == 204
    held.release.set()
    await finish(*tasks)

    assert held.calls == 1
    assert await rows_of(db_url, USER_A) == {}


async def test_deleting_an_account_stops_a_running_preparation(
    app: FastAPI, db_url: str, model: Held
) -> None:
    await start_preparation(app, db_url, USER_A)
    tasks = list(app.state.prepare_jobs._tasks)
    await asyncio.wait_for(model.called.wait(), 5)

    assert await delete(app) == 204
    model.release.set()
    await finish(*tasks)

    assert model.calls == 1
    assert await rows_of(db_url, USER_A) == {}


async def test_another_persons_work_carries_on(
    app: FastAPI, db_url: str, model: Held
) -> None:
    held = app.state.ai_provider = Held()
    theirs = await start_parse(app, db_url, USER_B)
    await start_preparation(app, db_url, USER_B)
    tasks = [*app.state.parse_jobs._tasks, *app.state.prepare_jobs._tasks]
    await asyncio.wait_for(held.called.wait(), 5)
    await asyncio.wait_for(model.called.wait(), 5)

    assert await delete(app, USER_A) == 204
    assert not any(task.done() for task in tasks)
    held.release.set()
    model.release.set()
    await finish(*tasks)

    status = "select parse_status from engine.cv_file where id = $1"
    assert (await fetch(db_url, status, uuid.UUID(theirs)))[0]["parse_status"] == (
        "parsed"
    )
    prepared = "select status from engine.preparation where user_id = $1"
    assert (await fetch(db_url, prepared, USER_B))[0]["status"] == "needs_decision"


async def test_a_failed_deletion_leaves_nothing_stuck_as_running(
    app: FastAPI, db_url: str, model: Held
) -> None:
    held = app.state.ai_provider = Held()
    await start_parse(app, db_url, USER_A)
    await start_preparation(app, db_url, USER_A)
    await asyncio.wait_for(held.called.wait(), 5)
    await asyncio.wait_for(model.called.wait(), 5)
    app.state.object_store = Store(RuntimeError("storage is down"))

    assert await delete(app) == 500

    parse = await fetch(
        db_url,
        "select parse_status, parse_error from engine.cv_file "
        "where user_id = $1 and parse_status <> 'parsed'",
        USER_A,
    )
    assert [dict(r) for r in parse] == [
        {"parse_status": "failed", "parse_error": "interrupted"}
    ]
    prepared = await fetch(
        db_url,
        "select status, code from engine.preparation where user_id = $1",
        USER_A,
    )
    assert [dict(r) for r in prepared] == [{"status": "failed", "code": "interrupted"}]
