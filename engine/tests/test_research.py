"""Company briefs and hiring contacts for a saved job."""

import json
import uuid
from collections.abc import AsyncIterator
from typing import Any

import asyncpg
import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from engine.ai.provider import AiRequest, AiResponse
from engine.config import Settings
from engine.discovery import sources
from engine.discovery.service import EVERYONE, _month
from engine.main import create_app
from engine.research import service
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.test_ai_gateway import ENV
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add

KEY = "hk-test-key-98765"
POSTING = (
    "We are a payments company building wallets for small shops. "
    "Our team of eight works in Flutter and NestJS from Nairobi."
)


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(
            engine_token=TOKEN,
            database_url=db_url,
            discovery_scheduler=False,
            hunter_api_key=KEY,
        )
    )
    yield application
    await application.state.database.dispose()


class Briefer:
    name = "briefer"

    def __init__(self) -> None:
        self.calls = 0

    async def complete(self, request: AiRequest) -> AiResponse:
        self.calls += 1
        answer = {
            "summary": "A payments company building wallets for small shops.",
            "points": [
                {
                    "text": "Builds wallets for small shops",
                    "quote": "building wallets for small shops",
                },
                {"text": "A team of eight", "quote": "Our team of eight works"},
                {"text": "Made up fact", "quote": "backed by a famous investor"},
            ],
            "questions": [
                "How is the team of eight split?",
                "how is the team of eight split?",
            ],
        }
        return AiResponse(json.dumps(answer), 10, 5)


async def job(
    client: AsyncClient, user: uuid.UUID = USER_A, **over: Any
) -> dict[str, Any]:
    return await add(client, user, text=POSTING, **over)


async def test_a_brief_keeps_only_points_the_posting_really_says(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        created = await job(client)
    stub = Briefer()
    brief = await service.make_brief(
        user_id=USER_A,
        job_id=created["id"],
        database=app.state.database,
        env=ENV,
        provider=stub,
    )
    assert [p["text"] for p in brief.points] == [
        "Builds wallets for small shops",
        "A team of eight",
    ]
    assert brief.questions == ["How is the team of eight split?"]
    async with http(app) as client:
        got = (
            await client.get(
                f"/internal/jobs/{created['id']}/research", headers=auth(USER_A)
            )
        ).json()
    assert got["brief"]["summary"].startswith("A payments company")
    assert got["hunter"] == {"available": True, "used": 0, "limit": 40}


async def test_nobody_else_can_read_or_make_a_brief(app: FastAPI) -> None:
    async with http(app) as client:
        created = await job(client)
        other = await client.get(
            f"/internal/jobs/{created['id']}/research", headers=auth(USER_B)
        )
    assert other.status_code == 404
    with pytest.raises(Exception, match="Not found"):
        await service.make_brief(
            user_id=USER_B,
            job_id=created["id"],
            database=app.state.database,
            env=ENV,
            provider=Briefer(),
        )


def contact(**over: Any) -> dict[str, Any]:
    return {"name": "Amina Otieno", "role": "Recruiter", **over}


async def post(
    client: AsyncClient, jid: str, body: dict[str, Any], user: uuid.UUID = USER_A
) -> Any:
    return await client.post(
        f"/internal/jobs/{jid}/research/contacts", headers=auth(user), json=body
    )


async def test_a_person_you_add_is_yours_to_use_and_can_be_changed_and_removed(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        j = await job(client)
        made = await post(
            client,
            j["id"],
            contact(email="Amina@Acme.COM", link="https://linkedin.com/in/amina"),
        )
        assert made.status_code == 201
        person = made.json()
        assert person["email"] == "amina@acme.com" and person["confirmed"] is True
        assert person["source"] == "manual" and person["emailConfidence"] is None
        base = f"/internal/jobs/{j['id']}/research/contacts/{person['id']}"
        off = await client.patch(
            base, headers=auth(USER_A), json={"confirmed": False, "email": None}
        )
        assert off.json()["confirmed"] is False and off.json()["email"] is None
        noted = await client.patch(
            base, headers=auth(USER_A), json={"note": "Met at a meetup"}
        )
        assert noted.json()["note"] == "Met at a meetup"
        gone = await client.delete(base, headers=auth(USER_A))
        assert gone.status_code == 204
        again = await client.delete(base, headers=auth(USER_A))
        assert again.status_code == 404


async def test_bad_people_are_refused_and_nothing_is_stored(app: FastAPI) -> None:
    async with http(app) as client:
        j = await job(client)
        for bad in (
            {"name": ""},
            {"name": "A", "email": "not an email"},
            {"name": "A", "link": "javascript:alert(1)"},
            {"name": "A", "link": "https://user:pw@x.example/"},
            {"name": "A", "surprise": 1},
            {"name": "x" * 81},
        ):
            r = await post(client, j["id"], bad)
            assert r.status_code == 422, bad
        first = await post(client, j["id"], contact())
        dup = await post(client, j["id"], contact(name="amina otieno"))
        assert first.status_code == 201 and dup.status_code == 409
        empty = await client.patch(
            f"/internal/jobs/{j['id']}/research/contacts/{first.json()['id']}",
            headers=auth(USER_A),
            json={},
        )
        assert empty.status_code == 422
        for i in range(9):
            assert (await post(client, j["id"], {"name": f"P{i}"})).status_code == 201
        full = await post(client, j["id"], {"name": "One too many"})
        assert full.status_code == 422 and full.json()["code"] == "limit_reached"


async def test_other_people_cannot_touch_my_contacts(app: FastAPI) -> None:
    async with http(app) as client:
        j = await job(client)
        mine = (await post(client, j["id"], contact())).json()
        base = f"/internal/jobs/{j['id']}/research/contacts/{mine['id']}"
        assert (
            await post(client, j["id"], contact(name="Z"), USER_B)
        ).status_code == 404
        patched = await client.patch(base, headers=auth(USER_B), json={"note": "x"})
        deleted = await client.delete(base, headers=auth(USER_B))
        assert patched.status_code == 404 and deleted.status_code == 404
        bad = await client.get(
            "/internal/jobs/not-an-id/research", headers=auth(USER_A)
        )
        assert bad.status_code == 404


def hunter_answer(*emails: dict[str, Any]) -> Any:
    async def getter(url: str) -> Any:
        assert "api.hunter.io" in url and "company=" in url
        return {"data": {"emails": list(emails)}}

    return getter


def person(first: str, last: str, confidence: int, **over: Any) -> dict[str, Any]:
    return {
        "value": f"{first}.{last}@acme.com",
        "type": "personal",
        "confidence": confidence,
        "first_name": first,
        "last_name": last,
        "position": "Talent Partner",
        "sources": [{"uri": f"https://acme.com/team/{first}"}],
        **over,
    }


async def test_hunter_finds_people_but_only_confident_named_ones_and_unconfirmed(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        j = await job(client)
    found = await service.find_contacts(
        user_id=USER_A,
        job_id=j["id"],
        database=app.state.database,
        hunter_key=KEY,
        get=hunter_answer(
            person("Wanjiru", "Kamau", 92),
            person("Low", "Confidence", 20),
            {**person("Gen", "Eric", 90), "type": "generic"},
            {**person("Bad", "Mail", 90), "value": "not-an-email"},
            {**person("", "", 90)},
            person("Wanjiru", "Kamau", 80),  # the same name again
        ),
    )
    assert [p.name for p in found] == ["Wanjiru Kamau"]
    only = found[0]
    assert only.confirmed is False and only.email_confidence == 92
    assert (
        only.source == "hunter" and only.source_url == "https://acme.com/team/Wanjiru"
    )
    mine = await asyncpg_value(
        app,
        "select calls from engine.source_call where user_id = $1 and source = 'hunter'",
        USER_A,
    )
    everyone = await asyncpg_value(
        app,
        "select calls from engine.source_call where user_id = $1 and source = 'hunter'",
        EVERYONE,
    )
    assert mine == everyone == 1


async def asyncpg_value(app: FastAPI, query: str, *args: Any) -> Any:
    connection = await asyncpg.connect(app.state.settings.database_url)
    try:
        return await connection.fetchval(query, *args)
    finally:
        await connection.close()


async def test_hunter_needs_a_key_stops_at_the_limit_and_never_shows_the_key(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        j = await job(client)
    with pytest.raises(Exception, match="not switched on"):
        await service.find_contacts(
            user_id=USER_A, job_id=j["id"], database=app.state.database, hunter_key=None
        )

    async def refused(url: str) -> Any:
        raise sources.FeedError("answered with status 401")

    with pytest.raises(Exception) as caught:
        await service.find_contacts(
            user_id=USER_A,
            job_id=j["id"],
            database=app.state.database,
            hunter_key=KEY,
            get=refused,
        )
    assert KEY not in str(caught.value) and "401" not in str(caught.value)
    assert await asyncpg_value(app, "select count(*) from engine.source_call") == 0
    connection = await asyncpg.connect(app.state.settings.database_url)
    try:
        await connection.execute(
            "insert into engine.source_call (user_id, source, month, calls) "
            "values ($1, 'hunter', $2, 40)",
            EVERYONE,
            _month(),
        )
    finally:
        await connection.close()
    seen: list[str] = []

    async def spy(url: str) -> Any:
        seen.append(url)
        return {"data": {"emails": []}}

    with pytest.raises(Exception, match="lookups are used"):
        await service.find_contacts(
            user_id=USER_A,
            job_id=j["id"],
            database=app.state.database,
            hunter_key=KEY,
            get=spy,
        )
    assert seen == []


async def test_the_find_route_uses_hunter_only_when_the_engine_has_a_key(
    db_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    await upgrade(db_url)
    keyless = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    try:
        async with http(keyless) as client:
            j = await job(client)
            r = await client.post(
                f"/internal/jobs/{j['id']}/research/find", headers=auth(USER_A)
            )
            over = (
                await client.get(
                    f"/internal/jobs/{j['id']}/research", headers=auth(USER_A)
                )
            ).json()
        assert r.status_code == 409 and r.json()["code"] == "hunter_not_configured"
        assert over["hunter"]["available"] is False
    finally:
        await keyless.state.database.dispose()


def test_the_hunter_key_is_not_in_the_settings_text() -> None:
    settings = Settings(
        engine_token=TOKEN, database_url="postgresql://x", hunter_api_key=KEY
    )
    assert KEY not in repr(settings)
