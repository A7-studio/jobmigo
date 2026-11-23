"""The Cloud API sender, against a fake Meta: nothing here leaves the machine."""

import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest

from engine.config import Settings
from engine.errors import ApiError
from engine.main import create_app
from engine.whatsapp.cloud import CloudSender
from tests.conftest import TOKEN

Handler = Callable[[httpx.Request], httpx.Response]
OK = {"messages": [{"id": "wamid.ABC"}]}


def sender(handler: Handler) -> CloudSender:
    return CloudSender(
        access_token="secret-token",
        phone_number_id="123456",
        client=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        retry_delay_s=0,
    )


async def test_the_code_goes_out_as_an_authentication_template() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=OK)

    message_id = await sender(handler).send_code("+254712345678", "482913")
    assert message_id == "wamid.ABC"
    request = seen[0]
    assert str(request.url) == "https://graph.facebook.com/v21.0/123456/messages"
    assert request.headers["authorization"] == "Bearer secret-token"
    body: dict[str, Any] = json.loads(request.content)
    assert body["to"] == "254712345678"
    assert body["type"] == "template"
    assert body["template"]["name"] == "jobmigo_verify"
    assert body["template"]["language"] == {"code": "en"}
    body_part, button = body["template"]["components"]
    assert body_part["parameters"] == [{"type": "text", "text": "482913"}]
    assert (button["sub_type"], button["index"]) == ("url", "0")
    assert button["parameters"] == [{"type": "text", "text": "482913"}]


async def test_the_alert_goes_out_as_a_two_variable_template() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=OK)

    await sender(handler).send_alert("+254712345678", 3, "Dev at Acme")
    template = json.loads(seen[0].content)["template"]
    assert template["name"] == "jobmigo_new_jobs"
    assert template["components"] == [
        {
            "type": "body",
            "parameters": [
                {"type": "text", "text": "3"},
                {"type": "text", "text": "Dev at Acme"},
            ],
        }
    ]


async def test_a_busy_meta_is_tried_once_more() -> None:
    calls = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(503) if calls == 1 else httpx.Response(200, json=OK)

    assert await sender(handler).send_code("+254712345678", "1") == "wamid.ABC"
    assert calls == 2


async def test_still_failing_is_reported_as_unavailable() -> None:
    calls = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        raise httpx.ConnectError("down")

    with pytest.raises(ApiError) as caught:
        await sender(handler).send_code("+254712345678", "1")
    assert (caught.value.status, caught.value.code) == (502, "whatsapp_unavailable")
    assert calls == 2


async def test_a_refusal_about_the_number_is_not_retried_or_echoed() -> None:
    calls = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(
            400, json={"error": {"message": "(#131026) +254712345678 not on WhatsApp"}}
        )

    with pytest.raises(ApiError) as caught:
        await sender(handler).send_code("+254712345678", "1")
    assert (caught.value.status, caught.value.code) == (400, "whatsapp_rejected")
    assert "254712345678" not in caught.value.message
    assert calls == 1


async def test_a_reply_without_an_id_still_counts_as_sent() -> None:
    result = await sender(lambda _: httpx.Response(200, json={})).send_code(
        "+254712345678", "1"
    )
    assert result is None


def make_settings(**extra: str) -> Settings:
    return Settings(
        engine_token=TOKEN,
        database_url="postgresql://user:pass@localhost:1/none",
        **extra,  # type: ignore[arg-type]
    )


def test_the_sender_is_wired_only_when_both_settings_are_present() -> None:
    assert not hasattr(create_app(make_settings()).state, "whatsapp_sender")
    half = create_app(make_settings(whatsapp_access_token="x"))
    assert not hasattr(half.state, "whatsapp_sender")
    full = create_app(
        make_settings(whatsapp_access_token="x", whatsapp_phone_number_id="1")
    )
    assert isinstance(full.state.whatsapp_sender, CloudSender)


def test_blank_whatsapp_settings_count_as_unset() -> None:
    settings = make_settings(whatsapp_access_token="", whatsapp_phone_number_id=" ")
    assert settings.whatsapp_access_token is None
    assert settings.whatsapp_phone_number_id is None
