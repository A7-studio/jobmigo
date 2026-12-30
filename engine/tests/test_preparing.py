"""Getting a job ready in the background: fit check, then the CV and letter."""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from engine.config import Settings
from engine.errors import ApiError
from engine.jobs import evaluating, kitting, preparing
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.profile_seed import seed_profile
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add
from tests.test_kit_routes import run

CALLS: dict[str, int] = {"fit": 0, "kit": 0}
BAND = {"value": "strong"}
FAIL: dict[str, Exception | None] = {"fit": None, "kit": None}


async def fake_fit(**_: Any) -> Any:
    CALLS["fit"] += 1
    await asyncio.sleep(0.05)
    if FAIL["fit"]:
        raise FAIL["fit"]
    return SimpleNamespace(band=BAND["value"])


async def fake_kit(**_: Any) -> list[Any]:
    CALLS["kit"] += 1
    if FAIL["kit"]:
        raise FAIL["kit"]
    return []


@pytest.fixture(autouse=True)
def stubs(monkeypatch: pytest.MonkeyPatch) -> None:
    CALLS.update(fit=0, kit=0)
    BAND["value"] = "strong"
    FAIL.update(fit=None, kit=None)
    monkeypatch.setattr(evaluating, "evaluate_job", fake_fit)
    monkeypatch.setattr(kitting, "generate_kit", fake_kit)


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    yield application
    await application.state.database.dispose()


async def settle(app: FastAPI) -> None:
    await asyncio.gather(*list(app.state.prepare_jobs._tasks))


async def track(client: AsyncClient, user: uuid.UUID = USER_A, **over: Any) -> str:
    r = await client.post(
        "/internal/tracks", headers=auth(user), json={"name": "Mobile", **over}
    )
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


async def prepare(
    client: AsyncClient,
    job: dict[str, Any],
    body: dict[str, Any] | None = None,
    user: uuid.UUID = USER_A,
) -> Any:
    return await client.post(
        f"/internal/jobs/{job['id']}/prepare", headers=auth(user), json=body or {}
    )


async def status(client: AsyncClient, job: dict[str, Any]) -> Any:
    r = await client.get(
        f"/internal/jobs/{job['id']}/preparation", headers=auth(USER_A)
    )
    return r.json()


async def test_a_good_fit_goes_on_to_the_documents(app: FastAPI) -> None:
    async with http(app) as client:
        await track(client)
        job = await add(client)
        assert await status(client, job) is None
        first = await prepare(client, job)
        assert first.status_code == 200 and first.json()["status"] == "running"
        assert first.json()["step"] == "fit"
        await settle(app)
        done = await status(client, job)
    assert (done["status"], done["step"], done["band"]) == ("ready", "done", "strong")
    assert CALLS == {"fit": 1, "kit": 1}


async def test_a_stretch_stops_and_asks_then_goes_on_when_told(app: FastAPI) -> None:
    BAND["value"] = "stretch"
    async with http(app) as client:
        await track(client)
        job = await add(client)
        await prepare(client, job)
        await settle(app)
        asked = await status(client, job)
        assert asked["status"] == "needs_decision" and asked["band"] == "stretch"
        assert CALLS["kit"] == 0
        await prepare(client, job, {"anyway": True})
        await settle(app)
        done = await status(client, job)
    assert done["status"] == "ready" and CALLS["kit"] == 1


async def test_a_running_preparation_is_not_started_twice(app: FastAPI) -> None:
    async with http(app) as client:
        await track(client)
        job = await add(client)
        a, b = await asyncio.gather(prepare(client, job), prepare(client, job))
        await settle(app)
        again = await prepare(client, job)
        await settle(app)
    assert a.status_code == b.status_code == 200
    assert CALLS["fit"] == 1 and CALLS["kit"] == 1
    assert again.json()["status"] == "ready"  # a finished one is left alone


async def test_no_confirmed_profile_is_a_plain_status_not_a_failure(
    app: FastAPI,
) -> None:
    FAIL["fit"] = ApiError(409, "no_confirmed_profile", "Confirm some first.")
    async with http(app) as client:
        await track(client)
        job = await add(client)
        await prepare(client, job)
        await settle(app)
        result = await status(client, job)
    assert result["status"] == "needs_profile" and CALLS["kit"] == 0


async def test_a_failing_model_or_a_crash_is_a_failed_status_with_a_code(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        await track(client)
        job = await add(client)
        FAIL["fit"] = ApiError(503, "ai_unavailable", "x")
        await prepare(client, job)
        await settle(app)
        assert (await status(client, job))["code"] == "ai_unavailable"
        FAIL["fit"] = None
        FAIL["kit"] = ApiError(422, "needs_fixing", "x")
        await prepare(client, job)
        await settle(app)
        second = await status(client, job)
        assert (second["status"], second["code"]) == ("failed", "needs_fixing")
        FAIL["kit"] = RuntimeError("boom with secret text")
        await prepare(client, job)
        await settle(app)
        third = await status(client, job)
    assert (third["status"], third["code"]) == ("failed", "unexpected")
    assert "secret" not in str(third)


async def test_a_track_of_another_type_or_none_at_all_is_refused(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        job = await add(client)
        none = await prepare(client, job)
        assert none.status_code == 409 and none.json()["code"] == "no_track"
        gig = await track(client, name="Gigs", kind="gig")
        wrong = await prepare(client, job, {"trackId": gig})
        assert wrong.status_code == 422 and wrong.json()["code"] == "wrong_type"
    assert CALLS == {"fit": 0, "kit": 0}


async def test_it_picks_the_first_track_of_the_jobs_kind(app: FastAPI) -> None:
    async with http(app) as client:
        await track(client, name="Zed gigs", kind="gig")
        mine = await track(client, name="Alpha")
        job = await add(client)
        result = await prepare(client, job)
    assert result.json()["trackId"] == mine


async def test_other_people_cannot_prepare_or_see_a_job(app: FastAPI) -> None:
    async with http(app) as client:
        await track(client)
        job = await add(client)
        await prepare(client, job)
        await settle(app)
        poke = await prepare(client, job, user=USER_B)
        peek = await client.get(
            f"/internal/jobs/{job['id']}/preparation", headers=auth(USER_B)
        )
        listing = await client.get("/internal/jobs/preparations", headers=auth(USER_B))
        bad = await client.post(
            "/internal/jobs/not-an-id/prepare", headers=auth(USER_A), json={}
        )
    assert poke.status_code == 404 and peek.json() is None
    assert listing.json() == [] and bad.status_code == 404


async def test_the_recent_list_names_the_job_for_the_notifications(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        await track(client)
        job = await add(client)
        await prepare(client, job)
        await settle(app)
        listing = (
            await client.get("/internal/jobs/preparations", headers=auth(USER_A))
        ).json()
    assert listing[0]["title"] == job["title"] and listing[0]["status"] == "ready"


async def test_the_recent_list_counts_the_lines_to_fix_in_the_newest_versions(
    app: FastAPI, db_url: str
) -> None:
    seeded = await seed_profile(db_url, USER_A)

    async def version(job: str, doc: str, number: int, flagged: int) -> None:
        await run(
            db_url,
            "insert into engine.kit_version (user_id, job_id, track_id, profile_id,"
            " profile_version, doc_type, version, cache_key, content, fact_check)"
            " values ($1, $2, $3, $4, 1, $5, $6, 'k', '{}'::jsonb, $7::jsonb)",
            USER_A,
            uuid.UUID(job),
            uuid.UUID(track_id),
            seeded.profile_id,
            doc,
            number,
            json.dumps({"flagged": flagged}),
        )

    async with http(app) as client:
        track_id = await track(client)
        job = await add(client)
        await prepare(client, job)
        await settle(app)
        path = "/internal/jobs/preparations"
        before = (await client.get(path, headers=auth(USER_A))).json()
        await version(job["id"], "cv", 1, 5)
        await version(job["id"], "cv", 2, 1)
        await version(job["id"], "letter", 1, 2)
        await version(job["id"], "answers", 1, 4)
        after = (await client.get(path, headers=auth(USER_A))).json()
    assert before[0]["toFix"] == 0
    # The old CV and the answers are not what gets downloaded.
    assert after[0]["toFix"] == 3


async def test_a_bad_body_is_refused(app: FastAPI) -> None:
    async with http(app) as client:
        await track(client)
        job = await add(client)
        r = await prepare(client, job, {"surprise": 1})
    assert r.status_code == 422


async def test_a_restart_turns_running_into_a_retryable_failure(
    app: FastAPI,
) -> None:
    async with http(app) as client:
        await track(client)
        job = await add(client)
        await prepare(client, job)
        await preparing.sweep_interrupted(app.state.database)
        result = await status(client, job)
        await settle(app)
    assert result["status"] == "failed" and result["code"] == "interrupted"


async def test_keeping_a_discovered_job_starts_the_work(
    app: FastAPI, db_url: str
) -> None:
    from tests.test_discovery import fake_get, run, setup_person

    await setup_person(app, db_url)
    await run(app)
    async with http(app) as client:
        matches = (
            await client.get("/internal/discovery/matches", headers=auth(USER_A))
        ).json()
        kept = (
            await client.patch(
                f"/internal/discovery/matches/{matches[0]['id']}",
                headers=auth(USER_A),
                json={"state": "kept"},
            )
        ).json()
        await settle(app)
        result = (
            await client.get(
                f"/internal/jobs/{kept['jobId']}/preparation", headers=auth(USER_A)
            )
        ).json()
    assert fake_get is not None
    assert result["status"] == "ready" and CALLS["fit"] == 1


async def test_one_person_cannot_fill_the_queue(app: FastAPI, db_url: str) -> None:
    import asyncpg

    async with http(app) as client:
        mine = await track(client)
        jobs = [
            await add(client, company=f"Co {i}", title=f"Role {i}") for i in range(5)
        ]
        connection = await asyncpg.connect(db_url)
        try:
            for j in jobs[:4]:
                await connection.execute(
                    "insert into engine.preparation "
                    "(user_id, job_id, track_id, status) "
                    "values ($1, $2, $3, 'running')",
                    USER_A,
                    uuid.UUID(j["id"]),
                    uuid.UUID(mine),
                )
        finally:
            await connection.close()
        full = await prepare(client, jobs[4])
        assert full.status_code == 429 and full.json()["code"] == "too_many_running"
        # A job that is already running is just returned, not refused.
        again = await prepare(client, jobs[0])
        assert again.status_code == 200 and again.json()["status"] == "running"
    assert CALLS["fit"] == 0
