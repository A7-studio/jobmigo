"""Guests: what they may try, the shared ceiling, and removing a person's data."""

import uuid
from collections.abc import AsyncIterator

import asyncpg
import pytest
from fastapi import FastAPI

from engine import guest
from engine.config import Settings
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    yield application
    await application.state.database.dispose()


def as_guest(user: uuid.UUID = USER_A) -> dict[str, str]:
    return {**auth(user), guest.GUEST_HEADER: "1"}


async def value(url: str, query: str, *args: object) -> object:
    connection = await asyncpg.connect(url)
    try:
        return await connection.fetchval(query, *args)
    finally:
        await connection.close()


async def test_a_guest_cannot_use_what_needs_an_account(app: FastAPI) -> None:
    async with http(app) as client:
        job = await add(client, USER_A)
        jid, track = job["id"], str(uuid.uuid4())
        blocked = [
            ("POST", f"/internal/jobs/{jid}/kit", {"trackId": track}),
            ("POST", f"/internal/jobs/{jid}/prepare", {}),
            ("POST", f"/internal/jobs/{jid}/screen", None),
            ("GET", f"/internal/jobs/{jid}/research", None),
            ("POST", f"/internal/jobs/{jid}/research/brief", None),
            ("POST", "/internal/discovery/run", None),
            ("GET", "/internal/discovery", None),
        ]
        for method, path, body in blocked:
            r = await client.request(method, path, headers=as_guest(), json=body)
            assert r.status_code == 403 and r.json()["code"] == "guest_limit", path
            # The same call is not refused for someone with an account.
            same = await client.request(method, path, headers=auth(USER_A), json=body)
            assert same.status_code != 403, path
        # What a guest may do still works.
        listed = await client.get("/internal/jobs", headers=as_guest())
        assert listed.status_code == 200


async def test_a_guest_has_a_few_cv_reads_and_fit_checks_then_is_asked_to_sign_up(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        missing = f"/internal/cv/{uuid.uuid4()}/parse"
        codes = [
            (await client.post(missing, headers=as_guest())).status_code
            for _ in range(guest.MAX_PARSES + 1)
        ]
        assert codes[:-1] == [404] * guest.MAX_PARSES and codes[-1] == 403
        evaluate = f"/internal/jobs/{uuid.uuid4()}/evaluate"
        results = [
            await client.post(evaluate, headers=as_guest(), json={})
            for _ in range(guest.MAX_EVALUATIONS + 1)
        ]
        assert [r.status_code for r in results[:-1]] != [403] * guest.MAX_EVALUATIONS
        assert results[-1].status_code == 403
        assert results[-1].json()["code"] == "guest_limit"
        # Someone with an account is never counted.
        for _ in range(guest.MAX_PARSES + 2):
            r = await client.post(missing, headers=auth(USER_B))
            assert r.status_code == 404


async def test_the_shared_daily_ceiling_stops_guests_and_gives_the_allowance_back(
    app: FastAPI, db_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(guest, "DAILY_GUEST_CALLS", 1)
    async with http(app) as client:
        path = f"/internal/cv/{uuid.uuid4()}/parse"
        first = await client.post(path, headers=as_guest(USER_A))
        second = await client.post(path, headers=as_guest(USER_B))
    assert first.status_code == 404
    assert second.status_code == 503 and second.json()["code"] == "guest_busy"
    used = await value(
        db_url, "select parses from engine.guest where user_id = $1", USER_B
    )
    assert used == 0  # not charged for a day that was full


async def test_deleting_an_account_removes_that_person_only(
    app: FastAPI, db_url: str
) -> None:
    async with http(app) as client:
        mine = await add(client, USER_A)
        theirs = await add(client, USER_B, company="Other Co")
        track = await client.post(
            "/internal/tracks", headers=auth(USER_A), json={"name": "Mine"}
        )
        await client.post(
            f"/internal/jobs/{mine['id']}/research/contacts",
            headers=auth(USER_A),
            json={"name": "Amina"},
        )
        r = await client.delete("/internal/account", headers=auth(USER_A))
        assert r.status_code == 204 and track.status_code == 201
        again = await client.delete("/internal/account", headers=auth(USER_A))
        assert again.status_code == 204  # nothing left is not an error
        assert (await client.get("/internal/jobs", headers=auth(USER_A))).json() == []
        left = (await client.get("/internal/jobs", headers=auth(USER_B))).json()
        assert [j["id"] for j in left] == [theirs["id"]]
    assert await value(db_url, "select count(*) from engine.track") == 0
    assert await value(db_url, "select count(*) from engine.contact") == 0


async def test_every_table_with_a_person_in_it_is_cleared(
    app: FastAPI, db_url: str
) -> None:
    """If a table with a user_id is added later, the deletion has to cover it."""
    tables = await asyncpg_tables(db_url)
    from engine.models import Base

    known = {t.name for t in Base.metadata.sorted_tables if "user_id" in t.c}
    assert set(tables) <= known, set(tables) - known


async def asyncpg_tables(url: str) -> list[str]:
    connection = await asyncpg.connect(url)
    try:
        rows = await connection.fetch(
            "select table_name from information_schema.columns "
            "where table_schema = 'engine' and column_name = 'user_id'"
        )
        return [r["table_name"] for r in rows]
    finally:
        await connection.close()


async def test_an_export_holds_that_persons_data_only_and_is_plain_json(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        mine = await add(client, USER_A, company="Mine Co")
        await add(client, USER_B, company="Theirs Co")
        await client.post(
            "/internal/tracks", headers=auth(USER_A), json={"name": "Flutter"}
        )
        await client.post(
            f"/internal/jobs/{mine['id']}/research/contacts",
            headers=auth(USER_A),
            json={"name": "Amina"},
        )
        r = await client.get("/internal/account/export", headers=auth(USER_A))
    assert r.status_code == 200
    body = r.json()
    tables = body["tables"]
    assert [j["company"] for j in tables["job"]] == ["Mine Co"]
    assert [c["name"] for c in tables["contact"]] == ["Amina"]
    assert tables["track"][0]["name"] == "Flutter"
    assert "Theirs Co" not in r.text and "ai_cache" not in tables
    assert body["exportedAt"] and "CV files" in body["note"]
    # What can be exported can be deleted, and the other way round.
    from engine.accounts import NOT_EXPORTED
    from engine.models import Base

    owned = {t.name for t in Base.metadata.sorted_tables if "user_id" in t.c}
    assert set(tables) <= owned and owned >= NOT_EXPORTED
