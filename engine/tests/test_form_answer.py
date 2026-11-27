"""Drafting the answer to one question on an application form."""

import uuid
from collections.abc import AsyncIterator

import pytest

from engine.db import Database
from engine.errors import ApiError
from engine.jobs.form_answer import form_answer
from tests.db import fetch, upgrade
from tests.profile_seed import seed_profile
from tests.test_kitting import (
    ENV,
    USER,
    Kit,
    add_job,
    confirmed_profile,
    run,
)


@pytest.fixture
async def database(db_url: str) -> AsyncIterator[Database]:
    await upgrade(db_url)
    db = Database(db_url)
    await run(
        db_url,
        "insert into engine.entitlement (user_id, plan) values ($1, 'pro')"
        " on conflict (user_id) do update set plan = 'pro'",
        USER,
    )
    yield db
    await db.dispose()


PAGE = "https://job-boards.eu.greenhouse.io/acme/jobs/123"


async def saved_job(url: str, user: uuid.UUID = USER) -> str:
    from engine.jobs.models import url_key

    job = await add_job(url, user)
    await run(
        url,
        "update engine.job set url_key = $1 where id = $2",
        url_key(PAGE),
        uuid.UUID(job),
    )
    return job


async def ask(
    database: Database,
    provider: Kit,
    url: str = PAGE,
    question: str = "Why do you want to work here?",
    user: uuid.UUID = USER,
) -> dict[str, object]:
    out = await form_answer(
        user_id=user,
        body={"url": url, "question": question},
        database=database,
        env=ENV,
        provider=provider,
    )
    return out.model_dump(by_alias=True, mode="json")


async def test_a_saved_job_gets_a_checked_draft(
    db_url: str, database: Database
) -> None:
    await confirmed_profile(db_url)
    await saved_job(db_url)
    provider = Kit()
    out = await ask(database, provider, PAGE + "/?gh_src=x")
    assert out["matched"] is True
    assert out["text"] == "A plain answer."
    assert out["sources"] and out["flags"] == []
    assert len(provider.requests) == 1
    # Only the one question and confirmed facts were sent.
    assert "Why do you want to work here?" in provider.requests[0].user
    rows = await fetch(
        db_url,
        "select workflow, prompt_version from engine.usage_event where user_id = $1",
        USER,
    )
    assert [(r["workflow"], r["prompt_version"]) for r in rows] == [
        ("tailor", "kit-answers-1")
    ]


async def test_an_unsaved_page_is_not_matched_and_costs_nothing(
    db_url: str, database: Database
) -> None:
    await confirmed_profile(db_url)
    provider = Kit()
    out = await ask(database, provider, "https://x.example/jobs/9")
    assert out["matched"] is False
    assert provider.requests == []


async def test_no_confirmed_facts_is_refused_before_any_model_call(
    db_url: str, database: Database
) -> None:
    await seed_profile(db_url, USER)
    await saved_job(db_url)
    provider = Kit()
    with pytest.raises(ApiError) as caught:
        await ask(database, provider)
    assert caught.value.code == "no_confirmed_profile"
    assert provider.requests == []


async def test_another_persons_job_is_not_matched(
    db_url: str, database: Database
) -> None:
    other = uuid.uuid4()
    await confirmed_profile(db_url, other)
    await saved_job(db_url, other)
    await confirmed_profile(db_url)
    provider = Kit()
    out = await ask(database, provider)
    assert out["matched"] is False and provider.requests == []


async def test_extra_fields_and_tiny_questions_are_rejected(
    db_url: str, database: Database
) -> None:
    bodies: tuple[dict[str, object], ...] = (
        {"url": PAGE, "question": "Why?", "docType": "cv"},
        {"url": PAGE, "question": "x"},
        {"url": PAGE},
    )
    for body in bodies:
        with pytest.raises(ApiError):
            await form_answer(
                user_id=USER, body=body, database=database, env=ENV, provider=Kit()
            )
