"""The extension's allowance: counted once per form, never past the plan's limit."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from engine import autofill, quota
from engine.ai.errors import QuotaReachedError
from engine.db import Database
from engine.models import AutofillEvent
from tests.db import upgrade

USER = uuid.UUID("3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44")
OTHER = uuid.UUID("9a1c2d3e-4b5f-4a6b-8c7d-0e1f2a3b4c5d")
FILL = autofill.FillIn(host="boards.greenhouse.io")


@pytest.fixture
async def database(db_url: str) -> AsyncIterator[Database]:
    await upgrade(db_url)
    db = Database(db_url)
    yield db
    await db.dispose()


async def test_free_plan_gets_three_then_is_refused(database: Database) -> None:
    for expected_left in (2, 1, 0):
        out = await autofill.record_fill(database, USER, FILL)
        assert (out.plan, out.limit, out.left) == ("free", 3, expected_left)
    with pytest.raises(QuotaReachedError) as refused:
        await autofill.record_fill(database, USER, FILL)
    # It says when more come; buying a pass again may bring no new allowance.
    assert "when it renews" in refused.value.message
    # The refusal wrote nothing, and another person is unaffected.
    assert (await autofill.usage(database, USER)).used == 3
    assert (await autofill.usage(database, OTHER)).left == 3


async def test_a_pass_raises_the_limit(database: Database) -> None:
    await quota.grant_pass(database, USER, quota.GrantIn(plan="week", days=7))
    assert (await autofill.usage(database, USER)).limit == 30
    await quota.grant_pass(database, USER, quota.GrantIn(plan="pro", days=30))
    assert (await autofill.usage(database, USER)).limit == 100


async def test_last_month_does_not_count(database: Database) -> None:
    long_ago = datetime.now(UTC) - timedelta(days=62)
    async with AsyncSession(database.engine) as session:
        session.add_all(
            AutofillEvent(user_id=USER, host="x.example", created_at=long_ago)
            for _ in range(3)
        )
        await session.commit()
    assert (await autofill.usage(database, USER)).left == 3


async def test_two_at_once_cannot_both_take_the_last_one(database: Database) -> None:
    await autofill.record_fill(database, USER, FILL)
    await autofill.record_fill(database, USER, FILL)
    results = await asyncio.gather(
        autofill.record_fill(database, USER, FILL),
        autofill.record_fill(database, USER, FILL),
        return_exceptions=True,
    )
    assert sum(isinstance(r, QuotaReachedError) for r in results) == 1
    assert (await autofill.usage(database, USER)).used == 3


@pytest.mark.parametrize("host", ["", "x", "Evil Host", "a/b", "h" * 101])
def test_a_bad_host_is_refused(host: str) -> None:
    with pytest.raises(ValueError):
        autofill.FillIn(host=host)


async def test_the_routes_count_and_refuse(db_url: str) -> None:
    from engine.config import Settings
    from engine.main import create_app
    from tests.conftest import TOKEN
    from tests.test_cv_routes import auth, http

    await upgrade(db_url)
    app = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    try:
        async with http(app) as client:
            start = await client.get("/internal/autofill/usage", headers=auth(USER))
            assert start.json() == {"plan": "free", "used": 0, "limit": 3, "left": 3}
            for _ in range(3):
                made = await client.post(
                    "/internal/autofill/fills",
                    headers=auth(USER),
                    json={"host": "boards.greenhouse.io"},
                )
                assert made.status_code == 201
            refused = await client.post(
                "/internal/autofill/fills",
                headers=auth(USER),
                json={"host": "boards.greenhouse.io"},
            )
            assert refused.status_code == 429
            assert refused.json()["code"] == "quota_reached"
            bad = await client.post(
                "/internal/autofill/fills", headers=auth(OTHER), json={"host": "A B"}
            )
            assert bad.status_code == 422
    finally:
        await app.state.database.dispose()
