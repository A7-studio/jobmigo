"""Priority, the follow-up sequence, reply outcomes, targets and first channels."""

import uuid
from collections.abc import AsyncIterator
from datetime import date
from typing import Any

import asyncpg
import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from engine.config import Settings
from engine.jobs import sequence
from engine.main import create_app
from engine.research import outreach
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add
from tests.test_outreach import Writer, confirm_profile, setup, write


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    yield application
    await application.state.database.dispose()


async def patch(client: AsyncClient, job: dict[str, Any], body: dict[str, Any]) -> Any:
    return await client.patch(
        f"/internal/jobs/{job['id']}", headers=auth(USER_A), json=body
    )


def _day(value: date | None) -> str:
    assert value is not None
    return value.isoformat()


def test_each_message_of_the_sequence_has_its_gap() -> None:
    monday = date(2026, 12, 7)
    assert sequence.next_due(0, monday) == date(2026, 12, 9)
    assert sequence.next_due(1, monday) == date(2026, 12, 10)
    assert sequence.next_due(2, monday) == date(2026, 12, 14)  # Saturday, so Monday
    assert sequence.next_due(3, monday) is None


def test_a_weekend_day_moves_to_monday() -> None:
    thursday = date(2026, 12, 10)
    assert sequence.next_due(0, thursday) == date(2026, 12, 14)  # Saturday
    friday = date(2026, 12, 11)
    assert sequence.next_due(0, friday) == date(2026, 12, 14)  # Sunday


async def test_priority_is_set_and_cleared_and_must_be_one_to_three(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        job = await add(client)
        assert job["priority"] is None
        for wanted in (1, 2, 3):
            assert (await patch(client, job, {"priority": wanted})).json()[
                "priority"
            ] == wanted
        assert (await patch(client, job, {"priority": None})).json()["priority"] is None
        for bad in (0, 4, "1", 1.5):
            r = await patch(client, job, {"priority": bad})
            assert r.status_code == 422, bad


async def test_not_hiring_now_and_referred_count_as_an_answer(app: FastAPI) -> None:
    async with http(app) as client:
        job = await add(client)
        await patch(client, job, {"stage": "applied"})
        out = (await patch(client, job, {"outcome": "not_now"})).json()
        assert out["outcome"] == "not_now" and out["repliedAt"]
        assert out["stage"] == "applied"
        other = await add(client, USER_A, title="Second role")
        out = (await patch(client, other, {"outcome": "referred"})).json()
        assert out["outcome"] == "referred" and out["repliedAt"]


async def test_the_intro_starts_the_sequence_and_each_follow_up_moves_it(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    connection = await asyncpg.connect(db_url)
    try:  # four messages are more than the starter plan writes
        await connection.execute(
            "update engine.entitlement set plan = 'pro' where user_id = $1", USER_A
        )
    finally:
        await connection.close()
    today = date.today()
    async with http(app) as client:
        jid, cid = await setup(client)

        async def send(kind: str) -> None:
            out = await write(app, jid, cid, Writer(), kind=kind)
            await client.patch(
                f"/internal/jobs/{jid}/outreach/{out.id}",
                headers=auth(USER_A),
                json={"status": "sent"},
            )

        async def job() -> Any:
            return (
                await client.get(f"/internal/jobs/{jid}", headers=auth(USER_A))
            ).json()

        await send("intro")
        state = await job()
        assert state["followUpOn"] == _day(sequence.next_due(0, today))
        assert state["followUpsSent"] == 0
        await send("follow_up")
        state = await job()
        assert state["followUpOn"] == _day(sequence.next_due(1, today))
        assert state["followUpsSent"] == 1
        await send("follow_up")
        state = await job()
        assert state["followUpOn"] == _day(sequence.next_due(2, today))
        await send("follow_up")
        state = await job()
        assert state["followUpOn"] is None and state["followUpsSent"] == 3


async def test_a_reply_or_a_closed_job_is_left_alone(app: FastAPI, db_url: str) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
        await client.patch(
            f"/internal/jobs/{jid}", headers=auth(USER_A), json={"replied": True}
        )
        out = await write(app, jid, cid, Writer())
        await client.patch(
            f"/internal/jobs/{jid}/outreach/{out.id}",
            headers=auth(USER_A),
            json={"status": "sent"},
        )
        state = (await client.get(f"/internal/jobs/{jid}", headers=auth(USER_A))).json()
        assert state["followUpOn"] is None


async def test_a_check_back_and_a_feedback_draft_use_their_own_words(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
    stub = Writer()
    await write(app, jid, cid, stub, kind="check_back")
    assert "check back" in stub.requests[-1].user
    await write(app, jid, cid, stub, kind="feedback")
    assert "two options" in stub.requests[-1].user or "offering two" in (
        stub.requests[-1].user
    )


async def test_the_follow_up_step_and_the_referrer_reach_the_prompt(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)
    stub = Writer()
    await write(app, jid, cid, stub, kind="follow_up")
    assert outreach.STEP_WORDS[1] in stub.requests[-1].user
    await write(app, jid, cid, stub, referredBy="Duncan Oyoda")
    assert "Duncan Oyoda suggested" in stub.requests[-1].user


async def test_targets_have_defaults_save_and_stay_private(app: FastAPI) -> None:
    async with http(app) as client:

        async def read(user: uuid.UUID = USER_A) -> Any:
            return (
                await client.get("/internal/jobs/targets", headers=auth(user))
            ).json()

        assert await read() == {
            "foundPerWeek": 15,
            "sentPerWeekday": 3,
            "goalTotal": 100,
        }
        new = {"foundPerWeek": 20, "sentPerWeekday": 4, "goalTotal": 120}
        saved = await client.put(
            "/internal/jobs/targets", headers=auth(USER_A), json=new
        )
        assert saved.json() == new
        again = {**new, "goalTotal": 80}
        await client.put("/internal/jobs/targets", headers=auth(USER_A), json=again)
        assert await read() == again
        assert (await read(USER_B))["goalTotal"] == 100
        for bad in (
            {**new, "foundPerWeek": 0},
            {**new, "sentPerWeekday": 51},
            {**new, "goalTotal": 1001},
            {"foundPerWeek": 5},
            {**new, "extra": 1},
        ):
            r = await client.put(
                "/internal/jobs/targets", headers=auth(USER_A), json=bad
            )
            assert r.status_code == 422, bad


async def test_sent_messages_list_only_what_i_sent_in_order(
    app: FastAPI, db_url: str
) -> None:
    await confirm_profile(db_url)
    async with http(app) as client:
        jid, cid = await setup(client)

        async def listed(user: uuid.UUID = USER_A) -> Any:
            r = await client.get("/internal/jobs/sent-messages", headers=auth(user))
            return r.json()

        draft = await write(app, jid, cid, Writer(), channel="linkedin")
        assert await listed() == []  # a draft is not sent
        base = f"/internal/jobs/{jid}/outreach"
        await client.patch(
            f"{base}/{draft.id}", headers=auth(USER_A), json={"status": "sent"}
        )
        later = await write(app, jid, cid, Writer(), channel="email")
        await client.patch(
            f"{base}/{later.id}", headers=auth(USER_A), json={"status": "sent"}
        )
        rows = await listed()
        assert [(r["jobId"], r["channel"], r["kind"]) for r in rows] == [
            (jid, "linkedin", "intro"),
            (jid, "email", "intro"),
        ]
        assert all(r["sentAt"] for r in rows)
        assert await listed(USER_B) == []
