"""WhatsApp numbers: paid passes only, confirmed by a code, stoppable at any time."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from engine import quota
from engine.ai.errors import PlanRequiredError
from engine.config import Settings
from engine.db import Database
from engine.errors import ApiError
from engine.main import create_app
from engine.models import WhatsappContact, WhatsappMessage
from engine.whatsapp import contact
from engine.whatsapp.contact import CodeIn, NumberIn
from tests.conftest import TOKEN
from tests.db import upgrade
from tests.test_cv_routes import USER_A, auth, http

USER = uuid.UUID("3f2b8c1e-7d4a-4c19-9a55-0b6f1d2e3a44")
OTHER = uuid.UUID("9a1c2d3e-4b5f-4a6b-8c7d-0e1f2a3b4c5d")
PHONE = NumberIn(phone="+254 712 345 678")


class FakeSender:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []
        self.fail = False

    async def send_code(self, phone: str, code: str) -> str | None:
        if self.fail:
            raise ApiError(503, "whatsapp_not_configured", "off")
        self.sent.append((phone, code))
        return f"wamid.{len(self.sent)}"

    @property
    def code(self) -> str:
        return self.sent[-1][1]


@pytest.fixture
async def database(db_url: str) -> AsyncIterator[Database]:
    await upgrade(db_url)
    db = Database(db_url)
    await quota.grant_pass(db, USER, quota.GrantIn(plan="pro", days=30))
    await quota.grant_pass(db, OTHER, quota.GrantIn(plan="pro", days=30))
    yield db
    await db.dispose()


@pytest.fixture
def now() -> datetime:
    """Taken when the test runs, not when the file is imported."""
    return datetime.now(UTC)


@pytest.fixture
def sender() -> FakeSender:
    return FakeSender()


def test_number_is_cleaned_and_must_be_international() -> None:
    assert PHONE.phone == "+254712345678"
    for bad in ("0712345678", "+0123456789", "+25471", "abc", "+254712345678901234"):
        with pytest.raises(ValidationError):
            NumberIn(phone=bad)
    with pytest.raises(ValidationError):
        CodeIn(code="12345")


async def test_a_free_account_cannot_add_a_number(
    database: Database, sender: FakeSender
) -> None:
    stranger = uuid.uuid4()
    with pytest.raises(PlanRequiredError):
        await contact.start(database, sender, stranger, PHONE)
    assert sender.sent == []
    assert (await contact.state(database, stranger)).included is False


async def test_a_code_is_sent_and_confirms_the_number(
    database: Database, sender: FakeSender
) -> None:
    out = await contact.start(database, sender, USER, PHONE)
    assert (out.status, out.phone_hint) == ("pending", "+254••••••678")
    assert sender.sent[0][0] == "+254712345678"
    async with AsyncSession(database.engine) as session:
        logged = (await session.execute(select(WhatsappMessage))).scalars().all()
        assert [(m.user_id, m.kind, m.wa_message_id) for m in logged] == [
            (USER, "code", "wamid.1")
        ]
    done = await contact.confirm(database, USER, CodeIn(code=sender.code))
    assert (done.status, done.included) == ("verified", True)
    async with AsyncSession(database.engine) as session:
        row = await session.get(WhatsappContact, USER)
        assert row is not None and row.code_hash is None and row.verified_at


async def test_nothing_is_saved_when_the_code_cannot_be_sent(
    database: Database, sender: FakeSender
) -> None:
    sender.fail = True
    with pytest.raises(ApiError):
        await contact.start(database, sender, USER, PHONE)
    assert (await contact.state(database, USER)).status == "none"
    async with AsyncSession(database.engine) as session:
        assert (await session.execute(select(WhatsappMessage))).first() is None


async def test_wrong_tries_are_counted_then_the_code_is_burned(
    database: Database, sender: FakeSender
) -> None:
    await contact.start(database, sender, USER, PHONE)
    wrong = CodeIn(code="000000" if sender.code != "000000" else "111111")
    for _ in range(contact.MAX_ATTEMPTS):
        with pytest.raises(ApiError) as caught:
            await contact.confirm(database, USER, wrong)
        assert caught.value.code == "wrong_code"
    # Even the right code is refused now: a new one has to be asked for.
    with pytest.raises(ApiError) as caught:
        await contact.confirm(database, USER, CodeIn(code=sender.code))
    assert caught.value.code == "too_many_tries"


async def test_an_old_code_is_refused(
    database: Database, sender: FakeSender, now: datetime
) -> None:
    await contact.start(database, sender, USER, PHONE, now=now)
    late = now + contact.CODE_LIFETIME + timedelta(seconds=1)
    with pytest.raises(ApiError) as caught:
        await contact.confirm(database, USER, CodeIn(code=sender.code), now=late)
    assert caught.value.code == "code_expired"


async def test_codes_cannot_be_asked_for_in_a_rush_or_without_end(
    database: Database, sender: FakeSender, now: datetime
) -> None:
    await contact.start(database, sender, USER, PHONE, now=now)
    with pytest.raises(ApiError) as caught:
        await contact.start(
            database, sender, USER, PHONE, now=now + timedelta(seconds=5)
        )
    assert caught.value.code == "too_soon"
    when = now
    for _ in range(contact.MAX_SENDS_A_DAY - 1):
        when += contact.RESEND_AFTER
        await contact.start(database, sender, USER, PHONE, now=when)
    with pytest.raises(ApiError) as caught:
        await contact.start(
            database, sender, USER, PHONE, now=when + contact.RESEND_AFTER
        )
    assert caught.value.code == "too_many_codes"
    assert len(sender.sent) == contact.MAX_SENDS_A_DAY
    # A day after the first code, it opens again.
    await contact.start(
        database, sender, USER, PHONE, now=now + timedelta(days=1, seconds=1)
    )


async def test_a_confirmed_number_belongs_to_one_account(
    database: Database, sender: FakeSender
) -> None:
    await contact.start(database, sender, USER, PHONE)
    await contact.confirm(database, USER, CodeIn(code=sender.code))
    with pytest.raises(ApiError) as caught:
        await contact.start(database, sender, OTHER, PHONE)
    assert caught.value.code == "phone_in_use"
    # An unconfirmed number blocks no one.
    await contact.remove(database, USER)
    await contact.start(database, sender, OTHER, PHONE)
    await contact.start(database, sender, USER, PHONE)


async def test_stop_keeps_the_number_and_resume_turns_it_back_on(
    database: Database, sender: FakeSender
) -> None:
    await contact.start(database, sender, USER, PHONE)
    await contact.confirm(database, USER, CodeIn(code=sender.code))
    assert (await contact.stop(database, USER)).status == "stopped"
    sent_before = len(sender.sent)
    # Adding the same number again does not message it: that is what resume is for.
    assert (await contact.start(database, sender, USER, PHONE)).status == "stopped"
    assert len(sender.sent) == sent_before
    assert (await contact.resume(database, USER)).status == "verified"
    with pytest.raises(ApiError):
        await contact.resume(database, USER)


async def test_a_new_number_has_to_be_confirmed_again(
    database: Database, sender: FakeSender, now: datetime
) -> None:
    await contact.start(database, sender, USER, PHONE, now=now)
    await contact.confirm(database, USER, CodeIn(code=sender.code), now=now)
    out = await contact.start(
        database,
        sender,
        USER,
        NumberIn(phone="+254700111222"),
        now=now + timedelta(minutes=5),
    )
    assert out.status == "pending"


async def test_remove_forgets_the_number(
    database: Database, sender: FakeSender
) -> None:
    await contact.start(database, sender, USER, PHONE)
    assert (await contact.remove(database, USER)).status == "none"
    assert (await contact.state(database, USER)).phone_hint is None


@pytest.fixture
async def app(db_url: str) -> AsyncIterator[FastAPI]:
    await upgrade(db_url)
    application = create_app(Settings(engine_token=TOKEN, database_url=db_url))
    yield application
    await application.state.database.dispose()


async def test_routes_work_end_to_end_with_a_sender(app: FastAPI) -> None:
    sender = FakeSender()
    app.state.whatsapp_sender = sender
    await quota.grant_pass(
        app.state.database, USER_A, quota.GrantIn(plan="week", days=7)
    )
    async with http(app) as client:
        r = await client.get("/internal/whatsapp", headers=auth(USER_A))
        assert r.json() == {
            "status": "none",
            "phoneHint": None,
            "included": True,
            "alerts": {"plan": "week", "used": 0, "limit": 10, "left": 10},
            "available": True,
        }
        r = await client.post(
            "/internal/whatsapp/number",
            json={"phone": "+254712345678"},
            headers=auth(USER_A),
        )
        assert r.status_code == 200 and r.json()["status"] == "pending"
        r = await client.post(
            "/internal/whatsapp/verify",
            json={"code": sender.code},
            headers=auth(USER_A),
        )
        assert r.json()["status"] == "verified"
        r = await client.post("/internal/whatsapp/stop", headers=auth(USER_A))
        assert r.json()["status"] == "stopped"
        r = await client.post(
            "/internal/whatsapp/number", json={"phone": "12"}, headers=auth(USER_A)
        )
        assert r.status_code == 422


async def test_until_it_is_switched_on_the_route_says_so(app: FastAPI) -> None:
    async with http(app) as client:
        r = await client.get("/internal/whatsapp", headers=auth(USER_A))
        assert r.json()["available"] is False
    await quota.grant_pass(
        app.state.database, USER_A, quota.GrantIn(plan="week", days=7)
    )
    async with http(app) as client:
        r = await client.post(
            "/internal/whatsapp/number",
            json={"phone": "+254712345678"},
            headers=auth(USER_A),
        )
    assert (r.status_code, r.json()["code"]) == (503, "whatsapp_not_configured")
