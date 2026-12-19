"""The apply queue: what is ready, and finding a job from the form it led to."""

import uuid
from collections.abc import AsyncIterator
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import text

from engine.config import Settings
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.profile_seed import seed_profile
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add
from tests.test_kit_routes import add_track, run, save_sourced_cv

BOARD = "https://jobicy.com/jobs/{}"
FORM = "https://boards.greenhouse.io/embed/job_app?for=acme&token={}"


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    yield application
    await application.state.database.dispose()


async def ready(
    client: AsyncClient, db_url: str, seeded: Any, track: str, n: int
) -> dict[str, Any]:
    job = await add(client, url=BOARD.format(n), title=f"Engineer {n}")
    await save_sourced_cv(db_url, USER_A, job["id"], track, seeded)
    return job


async def queue(client: AsyncClient, user: uuid.UUID = USER_A) -> Any:
    r = await client.get("/internal/jobs/apply-queue", headers=auth(user))
    assert r.status_code == 200, r.text
    return r.json()


async def link(
    client: AsyncClient, job: dict[str, Any], url: str, user: uuid.UUID = USER_A
) -> Any:
    return await client.put(
        f"/internal/jobs/{job['id']}/apply-link", headers=auth(user), json={"url": url}
    )


async def applied(client: AsyncClient, url: str, user: uuid.UUID = USER_A) -> Any:
    r = await client.post(
        "/internal/jobs/applied-for-url", headers=auth(user), json={"url": url}
    )
    return r.json()


async def test_only_jobs_with_a_cv_and_not_applied_to_best_first(
    app: FastAPI, db_url: str
) -> None:
    seeded = await seed_profile(db_url, USER_A)
    track = await add_track(db_url, USER_A)
    async with http(app) as client:
        jobs = [await ready(client, db_url, seeded, track, n) for n in range(5)]
        await add(client, url=BOARD.format(99), title="No CV yet")
        ids = [uuid.UUID(j["id"]) for j in jobs]
        for job, band, status in [
            (ids[0], "good", "ready"),
            (ids[1], "strong", "ready"),
            (ids[2], "strong", "running"),
        ]:
            await run(
                db_url,
                "insert into engine.preparation (user_id, job_id, track_id, status,"
                " band) values ($1, $2, $3, $4, $5)",
                USER_A,
                job,
                uuid.UUID(track),
                status,
                band,
            )
        await run(
            db_url, "update engine.job set stage = 'applied' where id = $1", ids[3]
        )
        await run(
            db_url, "update engine.job set status = 'dismissed' where id = $1", ids[4]
        )
        assert [i["title"] for i in await queue(client)] == ["Engineer 1", "Engineer 0"]
        # A top pick goes before a better fit.
        await run(db_url, "update engine.job set priority = 1 where id = $1", ids[0])
        items = await queue(client)
        assert [i["title"] for i in items] == ["Engineer 0", "Engineer 1"]
        assert items[0]["url"] == BOARD.format(0)
        assert items[0]["fixFirst"] is False
        assert await queue(client, USER_B) == []


async def test_a_cv_with_flagged_statements_says_fix_first(
    app: FastAPI, db_url: str
) -> None:
    seeded = await seed_profile(db_url, USER_A)
    track = await add_track(db_url, USER_A)
    async with http(app) as client:
        await ready(client, db_url, seeded, track, 1)
        await run(
            db_url,
            "update engine.kit_version set fact_check ="
            " jsonb_set(fact_check, '{flagged}', '2')",
        )
        assert [i["fixFirst"] for i in await queue(client)] == [True]


async def test_a_confirmed_form_leads_back_to_the_job(
    app: FastAPI, db_url: str
) -> None:
    async with http(app) as client:
        one = await add(client, url=BOARD.format(1), title="One")
        two = await add(client, url=BOARD.format(2), title="Two")
        assert (await applied(client, FORM.format(1)))["matched"] is False
        assert (await link(client, one, FORM.format(1))).json() == {"linked": True}
        assert (await link(client, two, FORM.format(2))).status_code == 200
        # The two forms differ only by a parameter, and are still told apart.
        assert (await applied(client, FORM.format(2)))["title"] == "Two"
        assert (await applied(client, FORM.format(3)))["matched"] is False
        # Another person's form at the same address is not this person's job.
        assert (await applied(client, FORM.format(1), USER_B))["matched"] is False
        # Confirming again, or for another job, moves the form.
        assert (await link(client, one, FORM.format(1))).status_code == 200
        assert (await link(client, two, FORM.format(1))).status_code == 200
        assert (await applied(client, FORM.format(1)))["title"] == "Two"


async def test_a_form_cannot_be_linked_to_someone_elses_job_or_a_bad_address(
    app: FastAPI, db_url: str
) -> None:
    async with http(app) as client:
        job = await add(client, url=BOARD.format(1))
        assert (await link(client, job, FORM.format(1), USER_B)).status_code == 404
        assert (await link(client, {"id": "nope"}, FORM.format(1))).status_code == 404
        for bad in ("javascript:alert(1)", "not a url", "https://u:p@x.com/"):
            assert (await link(client, job, bad)).status_code == 422
    async with app.state.database.engine.connect() as c:
        kept = await c.scalar(text("select count(apply_url_key) from engine.job"))
    assert kept == 0


async def test_filling_one_queue_job_twice_counts_once(
    app: FastAPI, db_url: str
) -> None:
    async def fill(user: uuid.UUID, body: dict[str, Any]) -> Any:
        return await client.post(
            "/internal/autofill/fills",
            headers=auth(user),
            json={"host": "jobs.lever.co", **body},
        )

    async with http(app) as client:
        job = await add(client, url=BOARD.format(1))
        for _ in range(2):
            assert (await fill(USER_A, {"jobId": job["id"]})).json()["used"] == 1
        assert (await fill(USER_A, {})).json()["used"] == 2
        assert (await fill(USER_B, {"jobId": job["id"]})).status_code == 404
