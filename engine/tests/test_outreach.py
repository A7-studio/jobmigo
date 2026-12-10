"""Drafting messages to confirmed contacts, and logging what was sent."""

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
from engine.main import create_app
from engine.research import outreach_service
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.profile_seed import seed_profile
from tests.test_ai_gateway import ENV as CHEAP_ENV
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add

ENV = {**CHEAP_ENV, "AI_STRONG_MODEL": "deepseek/model-b", "AI_STRONG_PRICE": "3,6"}


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    yield application
    await application.state.database.dispose()


class Writer:
    name = "writer"

    def __init__(
        self, body: str = "I build Flutter apps, and I saw your role."
    ) -> None:
        self.body = body
        self.requests: list[AiRequest] = []

    async def complete(self, request: AiRequest) -> AiResponse:
        self.requests.append(request)
        answer = {"subject": "Your Flutter role", "body": self.body, "sources": ["S1"]}
        return AiResponse(json.dumps(answer), 10, 5)


async def confirm_profile(url: str, user: uuid.UUID = USER_A) -> None:
    seeded = await seed_profile(url, user)
    connection = await asyncpg.connect(url)
    try:
        # Writing a message is part of a pass.
        await connection.execute(
            "insert into engine.entitlement (user_id, plan) values ($1, 'starter')",
            user,
        )
        await connection.execute(
            "update engine.skill set status = 'confirmed' where id = any($1)",
            seeded.skill_ids[:1],
        )
    finally:
        await connection.close()


async def setup(client: AsyncClient, confirmed: bool = True) -> tuple[str, str]:
    created = await add(client, USER_A)
    r = await client.post(
        f"/internal/jobs/{created['id']}/research/contacts",
        headers=auth(USER_A),
        json={"name": "Amina Otieno", "role": "Recruiter"},
    )
    person = r.json()
    if not confirmed:
        await client.patch(
            f"/internal/jobs/{created['id']}/research/contacts/{person['id']}",
            headers=auth(USER_A),
            json={"confirmed": False},
        )
    return str(created["id"]), str(person["id"])


async def write(app: FastAPI, jid: str, cid: str, stub: Writer, **body: Any) -> Any:
    return await outreach_service.draft(
        user_id=USER_A,
        job_id=jid,
        contact_id=cid,
        body={"kind": "intro", "channel": "email", **body},
        database=app.state.database,
        env=ENV,
        provider=stub,
    )


async def test_a_draft_cites_a_confirmed_fact_and_is_checked(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
    stub = Writer()
    out = await write(app, jid, cid, stub)
    assert out.status == "draft" and out.subject == "Your Flutter role"
    assert out.flags == [] and [s["label"] for s in out.sources] == ["S1"]
    assert str(out.contact_id) == cid
    # Only confirmed facts reach the model, and the posting is fenced.
    sent = stub.requests[0].user
    assert "S1: Flutter" in sent and "<posting>" in sent and "Dart" not in sent


async def test_a_number_the_facts_do_not_state_is_flagged_not_hidden(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
    out = await write(app, jid, cid, Writer("I have shipped 40 apps in Flutter."))
    assert "unsupported_number" in out.flags and "40" in out.numbers


async def test_only_a_confirmed_person_with_a_confirmed_profile_gets_a_draft(
    app: FastAPI, db_url: str
) -> None:
    async with http(app) as client:
        jid, cid = await setup(client, confirmed=False)
    stub = Writer()
    with pytest.raises(Exception, match="Confirm this person"):
        await write(app, jid, cid, stub)
    async with http(app) as client:
        await client.patch(
            f"/internal/jobs/{jid}/research/contacts/{cid}",
            headers=auth(USER_A),
            json={"confirmed": True},
        )
    with pytest.raises(Exception, match="Confirm some of your profile"):
        await write(app, jid, cid, stub)
    assert stub.requests == []  # nothing reached the model


async def test_editing_checks_again_and_sending_locks_the_wording(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
        out = await write(app, jid, cid, Writer())
        base = f"/internal/jobs/{jid}/outreach/{out.id}"
        edited = await client.patch(
            base, headers=auth(USER_A), json={"body": "I write Flutter apps. 7 years."}
        )
        assert edited.json()["edited"] is True
        assert "unsupported_number" in edited.json()["flags"]
        sent = await client.patch(base, headers=auth(USER_A), json={"status": "sent"})
        assert sent.json()["status"] == "sent" and sent.json()["sentAt"]
        locked = await client.patch(base, headers=auth(USER_A), json={"body": "x"})
        assert locked.status_code == 422 and locked.json()["code"] == "already_sent"
        back = await client.patch(base, headers=auth(USER_A), json={"status": "draft"})
        assert back.json()["sentAt"] is None
        for bad in ({}, {"status": "lost"}, {"body": ""}, {"surprise": 1}):
            r = await client.patch(base, headers=auth(USER_A), json=bad)
            assert r.status_code == 422, bad


async def test_the_log_shows_in_research_and_survives_removing_the_person(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
        out = await write(app, jid, cid, Writer())
        await client.delete(
            f"/internal/jobs/{jid}/research/contacts/{cid}", headers=auth(USER_A)
        )
        got = (
            await client.get(f"/internal/jobs/{jid}/research", headers=auth(USER_A))
        ).json()
        assert [o["id"] for o in got["outreach"]] == [str(out.id)]
        assert got["outreach"][0]["contactId"] is None
        gone = await client.delete(
            f"/internal/jobs/{jid}/outreach/{out.id}", headers=auth(USER_A)
        )
        assert gone.status_code == 204
        assert (
            await client.get(f"/internal/jobs/{jid}/research", headers=auth(USER_A))
        ).json()["outreach"] == []


async def test_nobody_else_can_draft_edit_or_remove(app: FastAPI, db_url: str) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
        out = await write(app, jid, cid, Writer())
        base = f"/internal/jobs/{jid}/outreach/{out.id}"
        assert (
            await client.patch(base, headers=auth(USER_B), json={"status": "sent"})
        ).status_code == 404
        assert (await client.delete(base, headers=auth(USER_B))).status_code == 404
        r = await client.post(
            f"/internal/jobs/{jid}/research/contacts/{cid}/draft",
            headers=auth(USER_B),
            json={"kind": "intro", "channel": "email"},
        )
        assert r.status_code == 404
        bad = await client.post(
            f"/internal/jobs/{jid}/research/contacts/{cid}/draft",
            headers=auth(USER_A),
            json={"kind": "spam", "channel": "email"},
        )
        assert bad.status_code == 422


def test_fact_labels_the_model_writes_into_the_message_are_moved_to_sources() -> None:
    from engine.research.outreach import DraftOutput

    out = DraftOutput.model_validate(
        {
            "subject": "Hello",
            "body": (
                "Hi Maria, I cut close from 9 days to 5 (E1, E2) and hold CPA "
                "Part II (D1). Best regards"
            ),
            "sources": ["E1"],
        }
    )
    assert out.body == (
        "Hi Maria, I cut close from 9 days to 5 and hold CPA Part II. Best regards"
    )
    assert out.sources == ["E1", "E2", "D1"]
    clean = DraftOutput.model_validate(
        {"body": "Hello, I like 3 things.", "sources": []}
    )
    assert clean.body == "Hello, I like 3 things."  # ordinary text is left alone


def test_a_null_subject_is_accepted() -> None:
    from engine.research.outreach import DraftOutput

    out = DraftOutput.model_validate({"subject": None, "body": "Hello", "sources": []})
    assert out.subject is None
    assert DraftOutput.model_validate({"body": "Hi"}).subject is None
    too_long = {"subject": "x" * 500, "body": "Hi"}
    try:
        DraftOutput.model_validate(too_long)
    except ValueError:
        return
    raise AssertionError("a very long subject should be refused")


async def test_only_a_sent_message_can_get_a_reply(app: FastAPI, db_url: str) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
        out = await write(app, jid, cid, Writer())
        base = f"/internal/jobs/{jid}/outreach/{out.id}"

        async def change(body: dict[str, Any]) -> Any:
            return await client.patch(base, headers=auth(USER_A), json=body)

        draft = await change({"replied": True})
        assert draft.status_code == 422 and draft.json()["code"] == "not_sent"
        await change({"status": "sent"})
        marked = (await change({"replied": True})).json()
        assert marked["repliedAt"]
        assert (await change({"replied": False})).json()["repliedAt"] is None
        await change({"replied": True})
        back = (await change({"status": "draft"})).json()
        assert back["repliedAt"] is None
        assert (await change({"replied": None})).status_code == 422


async def test_the_summary_counts_only_my_sent_messages(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:

        async def summary(user: uuid.UUID = USER_A) -> Any:
            r = await client.get("/internal/jobs/outreach-summary", headers=auth(user))
            return r.json()

        jid, cid = await setup(client)
        out = await write(app, jid, cid, Writer())
        assert await summary() == {"sent": 0, "replied": 0}  # a draft is not sent
        base = f"/internal/jobs/{jid}/outreach/{out.id}"
        await client.patch(base, headers=auth(USER_A), json={"status": "sent"})
        assert await summary() == {"sent": 1, "replied": 0}
        await client.patch(base, headers=auth(USER_A), json={"replied": True})
        assert await summary() == {"sent": 1, "replied": 1}
        assert await summary(USER_B) == {"sent": 0, "replied": 0}
