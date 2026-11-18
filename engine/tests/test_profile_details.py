"""Application details: stored as typed, validated, and private to the person."""

from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI

from engine.config import Settings
from engine.main import create_app
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.test_cv_routes import USER_A, USER_B, auth, http

URL = "/internal/profile/details"


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    yield application
    await application.state.database.dispose()


async def test_details_start_empty_then_round_trip(app: FastAPI) -> None:
    async with http(app) as client:
        first = await client.get(URL, headers=auth())
        assert first.status_code == 200
        assert all(v is None for v in first.json().values())
        sent = {
            "phone": "+254 728 000 000",
            "city": "  Nairobi ",
            "country": "Kenya",
            "linkedinUrl": "https://linkedin.com/in/someone",
            "needsSponsorship": "no",
            "noticePeriod": "",
        }
        saved = await client.put(URL, headers=auth(), json=sent)
        assert saved.status_code == 200
        body = saved.json()
        assert body["city"] == "Nairobi"
        assert body["linkedinUrl"] == "https://linkedin.com/in/someone"
        assert body["noticePeriod"] is None
        again = await client.get(URL, headers=auth())
        assert again.json() == body


async def test_put_replaces_rather_than_merges(app: FastAPI) -> None:
    async with http(app) as client:
        await client.put(URL, headers=auth(), json={"city": "Nairobi"})
        await client.put(URL, headers=auth(), json={"country": "Kenya"})
        body = (await client.get(URL, headers=auth())).json()
        assert body["city"] is None
        assert body["country"] == "Kenya"


@pytest.mark.parametrize(
    "bad",
    [
        {"phone": "call me"},
        {"linkedinUrl": "javascript:alert(1)"},
        {"websiteUrl": "linkedin.com/in/x"},
        {"needsSponsorship": "maybe"},
        {"city": "x" * 500},
        {"unknown": "field"},
    ],
)
async def test_bad_values_are_a_stable_422(app: FastAPI, bad: dict[str, str]) -> None:
    async with http(app) as client:
        response = await client.put(URL, headers=auth(), json=bad)
        assert response.status_code == 422
        assert response.json()["code"] == "validation_failed"
        assert "javascript" not in response.text


async def test_each_person_sees_only_their_own(app: FastAPI) -> None:
    async with http(app) as client:
        await client.put(URL, headers=auth(USER_A), json={"city": "Nairobi"})
        other = await client.get(URL, headers=auth(USER_B))
        assert other.json()["city"] is None
