"""Automated discovery: feeds, matching, the run, and keep or skip."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import pytest
from fastapi import FastAPI

from engine.config import Settings
from engine.discovery import scheduler, service, sources
from engine.discovery.matching import (
    TrackQuery,
    best_verdict,
    score_for,
    search_terms,
)
from engine.discovery.sources import Posting
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.profile_seed import seed_profile
from tests.test_cv_routes import USER_A, USER_B, auth, http

LONG = "We build mobile apps with Flutter and Dart for banks. " * 4


def query(**over: Any) -> TrackQuery:
    base: dict[str, Any] = {
        "track_id": str(uuid.uuid4()),
        "name": "Flutter",
        "kind": "job",
        "roles": ["Senior Flutter Engineer"],
        "skills": ["Flutter", "Dart", "Firebase"],
        "work_modes": [],
        "locations": [],
        "eligibility": None,
        "do_not_apply": [],
    }
    base.update(over)
    return TrackQuery(**base)


def posting(title: str = "Flutter Engineer", **over: Any) -> Posting:
    base: dict[str, Any] = {
        "source": "remotive",
        "company": "Acme",
        "title": title,
        "location": "Worldwide",
        "url": f"https://example.com/{uuid.uuid4()}",
        "html": f"<p>{LONG}</p>",
        "posted_at": datetime.now(UTC),
    }
    base.update(over)
    return Posting(**base)


# --- matching -------------------------------------------------------------------


def test_a_title_that_matches_the_role_scores_well_with_reasons() -> None:
    p = posting("Senior Flutter Developer")
    v = score_for(p, LONG, query(), [])
    assert v is not None and v.score >= 60 and v.removed is None
    assert any("target role" in r for r in v.reasons)
    assert any("Flutter" in r for r in v.reasons)


def test_unrelated_work_is_dropped_without_a_trace() -> None:
    assert score_for(posting("Patient Care Specialist"), LONG, query(), []) is None
    # A skill word inside a longer word is not the skill.
    assert (
        score_for(posting("Gopher Wrangler"), "go go", query(skills=["Go"]), []) is None
    )


def test_an_entry_level_title_is_marked_and_scores_lower() -> None:
    senior = score_for(posting("Flutter Engineer"), LONG, query(), [])
    junior = score_for(posting("Junior Flutter Engineer"), LONG, query(), [])
    assert senior and junior and junior.score < senior.score
    assert any("entry-level" in r for r in junior.reasons)


def test_a_gate_keeps_the_job_but_says_why() -> None:
    v = score_for(
        posting("Flutter Engineer", company="Acme Ltd"),
        LONG,
        query(do_not_apply=["Acme"]),
        [],
    )
    assert v is not None and v.removed and "do-not-apply" in v.removed


def test_the_best_track_wins_and_an_unremoved_one_is_preferred() -> None:
    kept = query(name="A", do_not_apply=[])
    removed = query(name="B", do_not_apply=["Acme"])
    v = best_verdict(posting(), LONG, [removed, kept], [])
    assert v is not None and v.removed is None and v.track_id == kept.track_id


def test_the_persons_own_words_can_make_a_match() -> None:
    p = posting("Mobile Payments Lead")
    assert score_for(p, LONG, query(roles=["Gardener"], skills=[]), ["payments"])


def test_search_terms_are_few_short_and_unique() -> None:
    terms = search_terms([query(), query(roles=["Flutter Developer"])], ["Payments"])
    assert terms[0] == "payments" and "flutter" in terms
    assert len(terms) <= 4 and len(set(terms)) == len(terms)


# --- feeds ----------------------------------------------------------------------


async def fake_get(url: str) -> Any:
    if "remotive" in url:
        return {
            "jobs": [
                {
                    "title": "Flutter Engineer",
                    "company_name": "Remote Co",
                    "url": "https://remotive.com/remote-jobs/x/1",
                    "description": f"<p>{LONG}</p>",
                    "publication_date": "2026-11-10T10:00:00",
                    "candidate_required_location": "Worldwide",
                },
                {"title": "", "company_name": "Bad"},
                "junk",
            ]
        }
    if "remoteok" in url:
        return [
            {"legal": "terms"},
            {
                "position": "Dart Developer",
                "company": "OK Co",
                "url": "https://remoteok.com/remote-jobs/2",
                "description": LONG,
                "date": "2026-11-11T08:00:00+00:00",
                "salary_min": "50000",
                "salary_max": "90000",
            },
        ]
    if "boards-api.greenhouse" in url:
        return {
            "jobs": [
                {
                    "title": "Mobile Engineer (Flutter)",
                    "company_name": "Green",
                    "absolute_url": "https://boards.greenhouse.io/green/jobs/3",
                    "content": f"&lt;p&gt;{LONG}&lt;/p&gt;",
                    "location": {"name": "Remote"},
                    "first_published": "2026-11-09T10:00:00-04:00",
                }
            ]
        }
    raise sources.FeedError("answered with status 500")


async def test_each_feed_becomes_postings_and_a_failing_feed_is_one_sentence() -> None:
    found, problems = await sources.collect(
        ["remotive", "remoteok", "jobicy"],
        ["greenhouse:green", "bad board"],
        ["flutter"],
        fake_get,
    )
    titles = {p.title for p in found}
    assert {"Flutter Engineer", "Dart Developer", "Mobile Engineer (Flutter)"} <= titles
    assert len(problems) == 1 and problems[0].startswith("Jobicy")
    ok = next(p for p in found if p.source == "remoteok")
    assert ok.salary == "50,000-90,000 USD yearly"
    gh = next(p for p in found if p.source == "greenhouse")
    assert "<p>" in gh.html and gh.location == "Remote"


def test_board_entries_are_checked() -> None:
    assert sources.parse_board("greenhouse:Stripe") == ("greenhouse", "stripe")
    assert sources.parse_board("lever:a b") is None
    assert sources.parse_board("workday:x") is None
    assert sources.parse_board("greenhouse:../x") is None


# --- the schedule ---------------------------------------------------------------


def test_a_search_is_due_once_a_day_after_the_hour() -> None:
    nairobi_8am = datetime(2026, 11, 12, 5, 0, tzinfo=UTC)  # 08:00 in Nairobi
    nairobi_6am = datetime(2026, 11, 12, 3, 0, tzinfo=UTC)
    zone = "Africa/Nairobi"
    assert not scheduler.is_due(nairobi_6am, zone, 7, None)
    assert scheduler.is_due(nairobi_8am, zone, 7, None)
    assert scheduler.is_due(nairobi_8am, zone, 7, nairobi_8am - timedelta(days=1))
    assert not scheduler.is_due(nairobi_8am, zone, 7, nairobi_8am - timedelta(hours=1))


# --- the run and the decisions --------------------------------------------------


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(
        Settings(engine_token=TOKEN, database_url=db_url, discovery_scheduler=False)
    )
    yield application
    await application.state.database.dispose()


async def setup_person(app: FastAPI, db_url: str, user: uuid.UUID = USER_A) -> str:
    seeded = await seed_profile(db_url, user)
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "update engine.skill set status = 'confirmed' where profile_id = $1",
            seeded.profile_id,
        )
    finally:
        await connection.close()
    async with http(app) as client:
        r = await client.post(
            "/internal/tracks", headers=auth(user), json={"name": "Flutter work"}
        )
        track: dict[str, Any] = r.json()
        await client.patch(
            f"/internal/tracks/{track['id']}/preferences",
            headers=auth(user),
            json={"targetRoles": ["Flutter Engineer"]},
        )
    return str(track["id"])


async def run(app: FastAPI, user: uuid.UUID = USER_A, get: Any = fake_get) -> Any:
    return await service.run_discovery(
        user_id=user, trigger="manual", database=app.state.database, get=get
    )


async def test_a_run_stores_the_matches_and_nothing_is_a_job_yet(
    app: FastAPI, db_url: str
) -> None:
    await setup_person(app, db_url)
    result = await run(app)
    assert result.status == "done" and result.added >= 2 and result.fetched >= 3
    async with http(app) as client:
        r = await client.get("/internal/discovery/matches", headers=auth(USER_A))
        jobs = await client.get("/internal/jobs", headers=auth(USER_A))
    titles = {m["title"] for m in r.json()}
    assert "Flutter Engineer" in titles
    assert jobs.json() == []
    first = r.json()[0]
    assert first["reasons"] and first["url"].startswith("https://")
    assert first["snippet"] and first["state"] == "new"


async def test_running_again_adds_nothing_twice(app: FastAPI, db_url: str) -> None:
    await setup_person(app, db_url)
    await run(app)
    again = await run(app)
    assert again.added == 0


async def test_keep_saves_a_job_skip_remembers_and_undo_puts_it_back(
    app: FastAPI, db_url: str
) -> None:
    await setup_person(app, db_url)
    await run(app)
    async with http(app) as client:
        matches = (
            await client.get("/internal/discovery/matches", headers=auth(USER_A))
        ).json()
        keep, skip = matches[0], matches[1]
        kept = await client.patch(
            f"/internal/discovery/matches/{keep['id']}",
            headers=auth(USER_A),
            json={"state": "kept"},
        )
        assert kept.status_code == 200 and kept.json()["jobId"]
        jobs = (await client.get("/internal/jobs", headers=auth(USER_A))).json()
        assert [j["title"] for j in jobs] == [keep["title"]]
        again = await client.patch(
            f"/internal/discovery/matches/{keep['id']}",
            headers=auth(USER_A),
            json={"state": "skipped"},
        )
        assert again.status_code == 409 and again.json()["code"] == "already_kept"
        skipped = await client.patch(
            f"/internal/discovery/matches/{skip['id']}",
            headers=auth(USER_A),
            json={"state": "skipped"},
        )
        assert skipped.json()["state"] == "skipped"
        back = await client.patch(
            f"/internal/discovery/matches/{skip['id']}",
            headers=auth(USER_A),
            json={"state": "new"},
        )
        assert back.json()["state"] == "new"
    # A skipped job is not found again by the next run.
    async with http(app) as client:
        await client.patch(
            f"/internal/discovery/matches/{skip['id']}",
            headers=auth(USER_A),
            json={"state": "skipped"},
        )
    assert (await run(app)).added == 0


async def test_a_gated_posting_is_listed_apart_with_its_reason(
    app: FastAPI, db_url: str
) -> None:
    track = await setup_person(app, db_url)
    async with http(app) as client:
        await client.patch(
            f"/internal/tracks/{track}/preferences",
            headers=auth(USER_A),
            json={"targetRoles": ["Flutter Engineer"], "doNotApply": ["Remote Co"]},
        )
    await run(app)
    async with http(app) as client:
        new = (
            await client.get("/internal/discovery/matches", headers=auth(USER_A))
        ).json()
        out = (
            await client.get(
                "/internal/discovery/matches?state=filtered", headers=auth(USER_A)
            )
        ).json()
    assert "Remote Co" not in {m["company"] for m in new}
    assert out and out[0]["company"] == "Remote Co" and out[0]["filterReason"]


async def test_a_failing_feed_does_not_stop_the_run(app: FastAPI, db_url: str) -> None:
    await setup_person(app, db_url)
    result = await run(app)  # jobicy and himalayas answer 500 in fake_get
    assert result.status == "done" and result.problems


async def test_no_track_gives_a_plain_problem_not_a_crash(app: FastAPI) -> None:
    result = await run(app, USER_B)
    assert result.status == "done" and "track" in result.problems[0]


async def test_people_never_see_each_others_matches(app: FastAPI, db_url: str) -> None:
    await setup_person(app, db_url)
    await run(app)
    async with http(app) as client:
        mine = (
            await client.get("/internal/discovery/matches", headers=auth(USER_A))
        ).json()
        theirs = await client.get("/internal/discovery/matches", headers=auth(USER_B))
        poke = await client.patch(
            f"/internal/discovery/matches/{mine[0]['id']}",
            headers=auth(USER_B),
            json={"state": "kept"},
        )
    assert theirs.json() == [] and poke.status_code == 404


async def test_settings_round_trip_and_bad_ones_are_refused(app: FastAPI) -> None:
    good = {
        "enabled": True,
        "runHour": 9,
        "timezone": "Africa/Nairobi",
        "sources": ["remotive"],
        "boards": ["greenhouse:stripe"],
        "extraTerms": ["payments"],
        "maxAgeDays": 7,
    }
    async with http(app) as client:
        before = (await client.get("/internal/discovery", headers=auth(USER_A))).json()
        assert before["settings"]["runHour"] == 7 and before["lastRun"] is None
        put = await client.put(
            "/internal/discovery/settings", headers=auth(USER_A), json=good
        )
        assert put.json() == good
        for bad in (
            {**good, "runHour": 24},
            {**good, "timezone": "Mars/Base"},
            {**good, "boards": ["workday:x"]},
            {**good, "sources": ["linkedin"]},
            {**good, "maxAgeDays": 0},
            {**good, "extraTerms": ["a", "A"]},
            {**good, "surprise": 1},
        ):
            r = await client.put(
                "/internal/discovery/settings", headers=auth(USER_A), json=bad
            )
            assert r.status_code == 422, bad


async def test_two_runs_at_once_are_refused(app: FastAPI, db_url: str) -> None:
    await setup_person(app, db_url)
    service._running.add(USER_A)
    try:
        async with http(app) as client:
            r = await client.post("/internal/discovery/run", headers=auth(USER_A))
        assert r.status_code == 409 and r.json()["code"] == "already_running"
    finally:
        service._running.discard(USER_A)


async def test_the_manual_run_route_uses_the_feeds(
    app: FastAPI, db_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    await setup_person(app, db_url)
    monkeypatch.setattr(sources, "http_get", fake_get)
    async with http(app) as client:
        r = await client.post("/internal/discovery/run", headers=auth(USER_A))
        over = (await client.get("/internal/discovery", headers=auth(USER_A))).json()
    assert r.status_code == 200 and r.json()["added"] >= 2
    assert over["counts"]["new"] >= 2 and over["lastRun"]["trigger"] == "manual"


async def test_a_restart_marks_a_stuck_run_failed(app: FastAPI, db_url: str) -> None:
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "insert into engine.discovery_run (user_id, trigger) values ($1, 'manual')",
            USER_A,
        )
        await service.sweep_interrupted(app.state.database)
        status = await connection.fetchval(
            "select status from engine.discovery_run where user_id = $1", USER_A
        )
    finally:
        await connection.close()
    assert status == "failed"


async def test_the_tick_runs_the_people_who_are_due(app: FastAPI, db_url: str) -> None:
    await setup_person(app, db_url)
    async with http(app) as client:
        await client.put(
            "/internal/discovery/settings",
            headers=auth(USER_A),
            json={
                "enabled": True,
                "runHour": 0,
                "timezone": "UTC",
                "sources": [],
                "boards": [],
                "extraTerms": [],
                "maxAgeDays": 14,
            },
        )
    assert await scheduler.tick(app.state.database) == 1
    assert await scheduler.tick(app.state.database) == 0  # once a day


def test_a_region_limit_without_eligibility_notes_is_said_not_hidden() -> None:
    p = posting("Flutter Engineer")
    text = "This role is for US residents only. " + LONG
    plain = score_for(p, LONG, query(), [])
    limited = score_for(p, text, query(), [])
    assert plain and limited and limited.removed is None
    assert limited.score < plain.score
    assert any("Limited to" in r for r in limited.reasons)


def test_mojibake_from_a_feed_is_mended() -> None:
    assert sources._text("GT\u00e2\u20ac\u2122s mission") == "GT\u2019s mission"
    assert sources._text("plain text") == "plain text"


def test_both_kinds_of_mojibake_are_mended_and_real_text_is_left_alone() -> None:
    assert (
        sources._text("GT\u00e2\u0080\u0099s \u00c2\u00a0team")
        == "GT\u2019s \u00a0team"
    )
    assert sources._text("Entwickler m\u00f6glich, caf\u00e9") == (
        "Entwickler m\u00f6glich, caf\u00e9"
    )


# --- SerpApi (Google Jobs) ------------------------------------------------------

KEY = "sk-test-key-123456"
SEEN: list[str] = []


async def serp_get(url: str) -> Any:
    SEEN.append(url)
    assert "serpapi.com" in url
    if "q=Empty" in url:
        return {"error": "Google hasn't returned any results for this query."}
    if "q=Broken" in url:
        return {"error": f"Invalid API key {KEY}"}
    return {
        "jobs_results": [
            {
                "title": "Flutter Developer",
                "company_name": "Nairobi Pay",
                "location": "Nairobi, Kenya",
                "description": LONG,
                "apply_options": [
                    {"title": "LinkedIn", "link": "https://ke.example/job/1"}
                ],
                "detected_extensions": {
                    "posted_at": "3 days ago",
                    "salary": "KES 300K",
                },
            },
            {"title": "No link", "company_name": "X", "description": LONG},
        ]
    }


async def test_google_jobs_becomes_postings_with_an_age() -> None:
    SEEN.clear()
    found = await sources.serpapi(serp_get, KEY, [("Flutter", "Kenya")])
    first = found[0]
    assert first.source == "serpapi" and first.url == "https://ke.example/job/1"
    assert first.location == "Nairobi, Kenya" and first.salary == "KES 300K"
    assert first.posted_at and datetime.now(UTC) - first.posted_at > timedelta(days=2)
    assert "location=Kenya" in SEEN[0] and "engine=google_jobs" in SEEN[0]


async def test_an_empty_answer_is_fine_and_an_error_never_shows_the_key() -> None:
    assert await sources.serpapi(serp_get, KEY, [("Empty", "Kenya")]) == []
    with pytest.raises(sources.FeedError) as caught:
        await sources.serpapi(serp_get, KEY, [("Broken", "Kenya")])
    assert KEY not in str(caught.value)


def test_relative_ages() -> None:
    now = datetime(2026, 11, 12, tzinfo=UTC)
    assert sources._ago("1 day ago", now) == now - timedelta(days=1)
    assert sources._ago("5 hours ago", now) and sources._ago("Just posted", now) == now
    assert sources._ago("a while", now) is None and sources._ago(None, now) is None


async def turn_on_serpapi(app: FastAPI) -> None:
    async with http(app) as client:
        await client.put(
            "/internal/discovery/settings",
            headers=auth(USER_A),
            json={
                "enabled": True,
                "runHour": 7,
                "timezone": "UTC",
                "sources": ["serpapi"],
                "boards": [],
                "extraTerms": [],
                "maxAgeDays": 14,
            },
        )


async def test_a_google_jobs_run_counts_searches_and_keeps_the_key_out(
    app: FastAPI, db_url: str
) -> None:
    await setup_person(app, db_url)
    await turn_on_serpapi(app)
    result = await service.run_discovery(
        user_id=USER_A,
        trigger="manual",
        database=app.state.database,
        get=serp_get,
        serpapi_key=KEY,
    )
    assert result.added >= 1 and all(KEY not in p for p in result.problems)
    async with http(app) as client:
        over = (await client.get("/internal/discovery", headers=auth(USER_A))).json()
        matches = (
            await client.get("/internal/discovery/matches", headers=auth(USER_A))
        ).json()
    assert over["serpapi"]["used"] == 1 and over["serpapi"]["limit"] == 200
    assert matches[0]["source"] == "serpapi" and KEY not in str(matches)


async def test_without_a_key_it_is_skipped_with_a_plain_sentence(
    app: FastAPI, db_url: str
) -> None:
    await setup_person(app, db_url)
    await turn_on_serpapi(app)
    result = await service.run_discovery(
        user_id=USER_A, trigger="manual", database=app.state.database, get=serp_get
    )
    assert result.status == "done" and "SerpApi key" in result.problems[0]
    async with http(app) as client:
        over = (await client.get("/internal/discovery", headers=auth(USER_A))).json()
    assert over["serpapi"] == {"available": False, "used": 0, "limit": 200}


async def test_the_monthly_limit_stops_further_searches(
    app: FastAPI, db_url: str
) -> None:
    await setup_person(app, db_url)
    await turn_on_serpapi(app)
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "insert into engine.source_call (user_id, source, month, calls) "
            "values ($1, 'serpapi', $2, $3)",
            USER_A,
            service._month(),
            service.SERPAPI_MONTHLY_LIMIT,
        )
    finally:
        await connection.close()
    SEEN.clear()
    result = await service.run_discovery(
        user_id=USER_A,
        trigger="manual",
        database=app.state.database,
        get=serp_get,
        serpapi_key=KEY,
    )
    assert SEEN == [] and "limit" in result.problems[0]


async def test_a_refused_search_does_not_use_the_allowance(
    app: FastAPI, db_url: str
) -> None:
    await setup_person(app, db_url)
    await turn_on_serpapi(app)

    async def refused(url: str) -> Any:
        raise sources.FeedError("answered with status 401")

    result = await service.run_discovery(
        user_id=USER_A,
        trigger="manual",
        database=app.state.database,
        get=refused,
        serpapi_key=KEY,
    )
    assert "401" in result.problems[0]
    async with http(app) as client:
        over = (await client.get("/internal/discovery", headers=auth(USER_A))).json()
    assert over["serpapi"]["used"] == 0


def test_the_key_is_not_in_the_settings_text() -> None:
    settings = Settings(
        engine_token=TOKEN, database_url="postgresql://x", serpapi_api_key=KEY
    )
    assert KEY not in repr(settings)


async def test_a_place_google_does_not_know_is_asked_in_words(app: FastAPI) -> None:
    SEEN.clear()

    async def picky(url: str) -> Any:
        SEEN.append(url)
        if "location=" in url:
            raise sources.FeedError("answered with status 400")
        return {"jobs_results": []}

    found = await sources.serpapi(picky, KEY, [("Flutter", "Nairobi, Kenya")])
    assert found == [] and len(SEEN) == 2
    assert "location=" not in SEEN[1] and "Nairobi" in SEEN[1]
    # Any other failure still stops, and is not retried.
    SEEN.clear()

    async def down(url: str) -> Any:
        SEEN.append(url)
        raise sources.FeedError("answered with status 401")

    with pytest.raises(sources.FeedError):
        await sources.serpapi(down, KEY, [("Flutter", "Kenya")])
    assert len(SEEN) == 1
