"""Honest scores: places that leave the person out, a score of capped parts, and jobs
held from an earlier search scored again with today's rules.

Offline: the postings are made up, shaped like the ones seen on the live page.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
from fastapi import FastAPI

from engine.discovery import places
from engine.discovery.matching import (
    ENTRY_CAP,
    fresh_points,
    level_points,
    score_for,
)
from tests.test_cv_routes import USER_A, auth, http
from tests.test_discovery import (  # noqa: F401 - app is the migrated-database fixture
    app,
    posting,
    query,
    setup_person,
)

KENYA = ["Kenya"]
WEB: dict[str, Any] = {
    "roles": ["Senior Full-stack Engineer"],
    "skills": ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"],
    "locations": KENYA,
}
ABOUT = "Our team builds the product with React, TypeScript, Node.js, PostgreSQL. " * 3

# --- places that leave the person out ------------------------------------------------


def test_remote_with_one_country_or_region_is_out_of_reach() -> None:
    for where in (
        "Remote, USA",
        "Remote - United States",
        "Remote, Florida",
        "Remote - Europe or Remote America",
        "US Only",
        "San Ramon, CA",
    ):
        assert places.outside_reach(where, KENYA), where


def test_remote_alone_or_open_to_africa_or_kenya_stays_in() -> None:
    for where in (
        "Remote",
        "Remote, Kenya or US",
        "EMEA, USA",
        "Worldwide",
        "Remote - EMEA",
        "Nairobi, Kenya",
    ):
        assert places.outside_reach(where, KENYA) is None, where


# --- a score made of capped parts ----------------------------------------------------


def test_a_nearby_senior_job_with_the_skills_posted_this_week_is_near_the_top() -> None:
    v = score_for(
        posting("Senior Full-stack Engineer", location="Nairobi, Kenya"),
        ABOUT,
        query(**WEB),
        [],
    )
    assert v is not None and v.score >= 90
    assert set(v.parts) == {"role", "skills", "place", "level", "fresh"}
    assert v.parts["role"] <= 40 and v.parts["skills"] <= 25
    assert sum(v.parts.values()) == v.score


def test_a_title_only_match_with_no_skills_is_not_a_good_match() -> None:
    v = score_for(
        posting("Full-stack Engineer", location="Remote", posted_at=None),
        "We are hiring for our growing team. " * 5,
        query(**WEB),
        [],
    )
    assert v is not None and v.score < 50


def test_skills_in_the_title_no_longer_push_past_the_ceiling() -> None:
    v = score_for(
        posting(
            "Senior Full-stack Engineer - React, TypeScript, Node.js",
            location="Remote",
        ),
        ABOUT,
        query(**WEB),
        [],
    )
    assert v is not None
    assert v.parts["skills"] == 25
    # Place not stated: a strong skill fit, but not 100.
    assert v.score < 90


def test_an_entry_level_job_is_still_capped_for_a_senior_track() -> None:
    v = score_for(
        posting("Full-stack Engineer (New Grad)", location="Nairobi, Kenya"),
        ABOUT,
        query(**WEB),
        [],
    )
    assert v is not None and v.score <= ENTRY_CAP


def test_level_and_freshness_points() -> None:
    senior = ["Senior Full-stack Engineer"]
    assert level_points("Senior React Engineer", senior) == 10
    assert level_points("React Engineer", senior) == 5
    assert level_points("Mid-level React Engineer", senior) == 3
    assert level_points("Junior React Engineer", senior) == 0
    assert level_points("Senior React Engineer", ["Full-stack Engineer"]) == 7
    now = datetime.now(UTC)
    assert fresh_points(now - timedelta(days=2), now) == 5
    assert fresh_points(now - timedelta(days=14), now) == 3
    assert fresh_points(now - timedelta(days=40), now) == 0
    assert fresh_points(None, now) == 0


# --- jobs held from an earlier search are scored again -------------------------------


async def _seed_old(db_url: str, track_id: str) -> None:
    """Two jobs scored before parts existed, and one already kept."""
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "update engine.track set locations = '{Kenya}' where id = $1::uuid",
            track_id,
        )
        run = await connection.fetchrow(
            "insert into engine.discovery_run (user_id, trigger) values ($1, 'manual') "
            "returning id",
            USER_A,
        )
        assert run
        text = "We build mobile apps with Flutter and Dart for banks. " * 4
        for name, where, state in (
            ("Abroad Old", "USA", "new"),
            ("Nairobi Old", "Nairobi, Kenya", "new"),
            ("Kept Abroad", "USA", "kept"),
        ):
            await connection.execute(
                "insert into engine.discovery_match (user_id, track_id, run_id, "
                "source, "
                "dedupe_key, company, title, location, url, description, posted_at, "
                "state, score, reach) values ($1, $2::uuid, $3, 'remotive', $4, $4, "
                "'Flutter Engineer', $5, 'https://example.com/' || $6::text, $7, "
                "now(), $8, 100, 3)",
                USER_A,
                track_id,
                run["id"],
                name,
                where,
                name.replace(" ", "-"),
                text,
                state,
            )
    finally:
        await connection.close()


async def test_listing_scores_old_jobs_again_and_sets_aside_those_out_of_reach(
    app: FastAPI,  # noqa: F811 - the fixture imported above
    db_url: str,
) -> None:
    track_id = await setup_person(app, db_url)
    await _seed_old(db_url, track_id)
    async with http(app) as client:
        shown = (
            await client.get("/internal/discovery/matches", headers=auth(USER_A))
        ).json()
        filtered = (
            await client.get(
                "/internal/discovery/matches?state=filtered", headers=auth(USER_A)
            )
        ).json()
        kept = (
            await client.get(
                "/internal/discovery/matches?state=kept", headers=auth(USER_A)
            )
        ).json()
    assert [m["company"] for m in shown] == ["Nairobi Old"]
    nairobi = shown[0]
    assert nairobi["reach"] == places.REACH_HERE
    # The track names Kenya, not a town: the same country, not the same town.
    assert nairobi["parts"]["place"] == 17 and nairobi["score"] < 100
    assert [m["company"] for m in filtered] == ["Abroad Old"]
    assert filtered[0]["filterReason"] == "Only open to people in USA"
    # A kept job is the person's own decision: never scored again or moved.
    assert [(m["company"], m["score"]) for m in kept] == [("Kept Abroad", 100)]
