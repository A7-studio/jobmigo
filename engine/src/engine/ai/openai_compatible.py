"""An adapter for any OpenAI-compatible chat-completions API, using plain httpx.

Retries once on a timeout, network error, 429 or 5xx. A 429 that asks for a wait
longer than a few seconds is not retried: a second call would only be refused too.
Never logs prompts, replies, headers or keys: only the provider, status and duration.
"""

import asyncio
import logging
import math
import time
from dataclasses import dataclass
from typing import Any

import httpx

from engine.ai.errors import AiUnavailableError
from engine.ai.provider import AiRequest, AiResponse

log = logging.getLogger("engine")

DEFAULT_TIMEOUT_S = 60.0
# The longest `retry-after` worth waiting for inside one request.
MAX_RETRY_WAIT_S = 5.0


@dataclass(frozen=True)
class _Failed:
    status: int | str
    transient: bool
    wait_s: float | None = None


def _count(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return 0
    if not math.isfinite(value) or value < 0:
        return 0
    return int(value)


def _retry_after(response: httpx.Response) -> float | None:
    """Seconds a 429 asks to wait, when it says so in plain seconds."""
    raw = response.headers.get("retry-after", "").strip()
    try:
        wait = float(raw)
    except ValueError:
        return None
    if not math.isfinite(wait) or wait < 0:
        return None
    return wait


class OpenAiCompatibleProvider:
    def __init__(
        self,
        *,
        name: str,
        url: str,
        api_key: str,
        json_mode: bool,
        options: dict[str, object] | None = None,
        client: httpx.AsyncClient | None = None,
        retry_delay_s: float = 0.5,
    ) -> None:
        self.name = name
        self._url = url
        self._api_key = api_key
        self._json_mode = json_mode
        self._options = dict(options or {})
        self._client = client
        self._retry_delay_s = retry_delay_s

    async def complete(self, request: AiRequest) -> AiResponse:
        started = time.monotonic()
        for attempt in (1, 2):
            outcome = await self._attempt(request)
            if isinstance(outcome, AiResponse):
                return outcome
            log.warning(
                "ai provider call failed",
                extra={
                    "provider": self.name,
                    "status": outcome.status,
                    "attempt": attempt,
                    "durationMs": round((time.monotonic() - started) * 1000),
                },
            )
            if not outcome.transient or attempt == 2:
                break
            await asyncio.sleep(
                outcome.wait_s if outcome.wait_s is not None else self._retry_delay_s
            )
        raise AiUnavailableError

    async def _attempt(self, request: AiRequest) -> AiResponse | _Failed:
        body: dict[str, Any] = {
            "model": request.model,
            "messages": [
                {"role": "system", "content": request.system},
                {"role": "user", "content": request.user},
            ],
        }
        if self._json_mode:
            body["response_format"] = {"type": "json_object"}
        for key, value in self._options.items():
            body.setdefault(key, value)

        limit = (
            request.timeout_s if request.timeout_s is not None else DEFAULT_TIMEOUT_S
        )
        client = self._client or httpx.AsyncClient()
        try:
            # httpx timeouts apply per phase; the total limit is enforced here.
            async with asyncio.timeout(limit):
                response = await client.post(
                    self._url,
                    json=body,
                    headers={"authorization": f"Bearer {self._api_key}"},
                )
        except (httpx.HTTPError, TimeoutError):
            return _Failed("network", True)
        finally:
            if self._client is None:
                await client.aclose()

        if not response.is_success:
            status = response.status_code
            if status == 429:
                wait = _retry_after(response)
                if wait is None:
                    return _Failed(status, True)
                return _Failed(status, wait <= MAX_RETRY_WAIT_S, wait)
            return _Failed(status, status >= 500)

        try:
            payload = response.json()
        except ValueError:
            return _Failed(response.status_code, False)
        if not isinstance(payload, dict):
            return _Failed(response.status_code, False)

        # A reply with no text (a refusal, a cutoff) is still billed. Return empty
        # text with the tokens so the gateway records the usage and rejects the
        # reply as invalid, instead of losing the spend.
        choices = payload.get("choices")
        content: object = None
        has_message = False
        if isinstance(choices, list) and choices and isinstance(choices[0], dict):
            message = choices[0].get("message")
            if isinstance(message, dict):
                has_message = True
                content = message.get("content")
        if payload.get("error") and not has_message:
            # Some gateways answer HTTP 200 with an error body: that is "unavailable",
            # not an invalid answer, and nothing was billed.
            return _Failed(response.status_code, False)
        if isinstance(content, list):
            # Some gateways return content as a list of parts; join the text parts.
            content = "".join(
                part["text"]
                for part in content
                if isinstance(part, dict)
                and part.get("type") == "text"
                and isinstance(part.get("text"), str)
            )
        usage = payload.get("usage")
        usage = usage if isinstance(usage, dict) else {}
        return AiResponse(
            text=content if isinstance(content, str) else "",
            tokens_in=_count(usage.get("prompt_tokens")),
            tokens_out=_count(usage.get("completion_tokens")),
        )
