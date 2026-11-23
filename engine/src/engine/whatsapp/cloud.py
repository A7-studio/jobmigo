"""Send WhatsApp template messages through Meta's Cloud API, with plain httpx.

A business may only start a conversation with an approved template, so everything sent
here is a template. Retries once on a timeout, network error, 429 or 5xx. Never logs the
access token, a phone number or a code: only the status and how long it took.
"""

import asyncio
import logging
import time
from typing import Any

import httpx

from engine.errors import ApiError

log = logging.getLogger("engine")

TIMEOUT_S = 15.0
_BASE = "https://graph.facebook.com"


class CloudSender:
    def __init__(
        self,
        *,
        access_token: str,
        phone_number_id: str,
        code_template: str = "jobmigo_verify",
        alert_template: str = "jobmigo_new_jobs",
        language: str = "en",
        api_version: str = "v21.0",
        client: httpx.AsyncClient | None = None,
        retry_delay_s: float = 0.5,
    ) -> None:
        self._token = access_token
        self._url = f"{_BASE}/{api_version}/{phone_number_id}/messages"
        self._code_template = code_template
        self._alert_template = alert_template
        self._language = language
        self._client = client
        self._retry_delay_s = retry_delay_s

    async def send_template(
        self, phone: str, name: str, components: list[dict[str, Any]]
    ) -> str | None:
        """Send one approved template. Returns Meta's id for the message, if given."""
        body = {
            "messaging_product": "whatsapp",
            "to": phone.removeprefix("+"),
            "type": "template",
            "template": {
                "name": name,
                "language": {"code": self._language},
                "components": components,
            },
        }
        started = time.monotonic()
        for attempt in (1, 2):
            status, data = await self._post(body)
            if status is not None and 200 <= status < 300:
                return _message_id(data)
            transient = status is None or status == 429 or status >= 500
            log.warning(
                "whatsapp send failed",
                extra={
                    "status": status or "network",
                    "attempt": attempt,
                    "durationMs": round((time.monotonic() - started) * 1000),
                },
            )
            if not transient:
                # A refusal about this number or this message: retrying will not help.
                raise ApiError(
                    400,
                    "whatsapp_rejected",
                    "We could not message that number on WhatsApp.",
                )
            if attempt == 2:
                break
            await asyncio.sleep(self._retry_delay_s)
        raise ApiError(
            502, "whatsapp_unavailable", "WhatsApp is unavailable. Try again shortly."
        )

    async def send_code(self, phone: str, code: str) -> str | None:
        """The confirmation code: an authentication template with a copy-code button."""
        return await self.send_template(
            phone,
            self._code_template,
            [
                {"type": "body", "parameters": [{"type": "text", "text": code}]},
                {
                    "type": "button",
                    "sub_type": "url",
                    "index": "0",
                    "parameters": [{"type": "text", "text": code}],
                },
            ],
        )

    async def send_alert(self, phone: str, count: int, top: str) -> str | None:
        """The job alert: how many new matches, and the best one's title and company."""
        return await self.send_template(
            phone,
            self._alert_template,
            [
                {
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": str(count)},
                        {"type": "text", "text": top},
                    ],
                }
            ],
        )

    async def _post(self, body: dict[str, Any]) -> tuple[int | None, Any]:
        headers = {"authorization": f"Bearer {self._token}"}
        try:
            if self._client is not None:
                response = await self._client.post(
                    self._url, json=body, headers=headers, timeout=TIMEOUT_S
                )
            else:
                async with httpx.AsyncClient(timeout=TIMEOUT_S) as client:
                    response = await client.post(self._url, json=body, headers=headers)
        except httpx.HTTPError:
            return None, None
        try:
            return response.status_code, response.json()
        except ValueError:
            return response.status_code, None


def _message_id(data: Any) -> str | None:
    messages = data.get("messages") if isinstance(data, dict) else None
    if isinstance(messages, list) and messages and isinstance(messages[0], dict):
        value = messages[0].get("id")
        return value if isinstance(value, str) else None
    return None
