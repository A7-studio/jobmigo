"""Which model answers a task, where to reach it, and what a call costs.

Everything is read from the environment at call time, so a missing setting fails
the call with a clear message instead of stopping the engine from starting.
"""

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import TYPE_CHECKING, Literal

from engine.ai.errors import AiNotConfiguredError

if TYPE_CHECKING:
    import httpx

    from engine.ai.openai_compatible import OpenAiCompatibleProvider

Tier = Literal["cheap", "strong"]
Env = Mapping[str, str | None]


@dataclass(frozen=True)
class ProviderInfo:
    """A provider's chat-completions endpoint, from its public documentation."""

    url: str
    key_env: str
    # Only providers whose docs describe `response_format: json_object`.
    json_mode: bool
    # Env var holding an account id that the URL needs, as `{account}`.
    account_env: str | None = None


# Confirmed against each provider's public docs when this was written: DeepSeek
# documents api.deepseek.com/chat/completions and JSON output mode; Moonshot
# documents api.moonshot.ai/v1/chat/completions and OpenRouter openrouter.ai/api/v1,
# neither of which describes `response_format` there.
PROVIDERS: dict[str, ProviderInfo] = {
    "deepseek": ProviderInfo(
        "https://api.deepseek.com/chat/completions", "DEEPSEEK_API_KEY", True
    ),
    "moonshot": ProviderInfo(
        "https://api.moonshot.ai/v1/chat/completions", "MOONSHOT_API_KEY", False
    ),
    "openrouter": ProviderInfo(
        "https://openrouter.ai/api/v1/chat/completions", "OPENROUTER_API_KEY", False
    ),
    # Free-tier providers; each documents an OpenAI-compatible endpoint (checked
    # 2026-11-10) without describing `response_format`, so JSON mode stays off.
    "gemini": ProviderInfo(
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "GEMINI_API_KEY",
        False,
    ),
    # Groq documents `response_format: json_object` for its chat models (checked
    # 2026-12-18), and its gpt-oss models need it to answer in JSON reliably.
    "groq": ProviderInfo(
        "https://api.groq.com/openai/v1/chat/completions", "GROQ_API_KEY", True
    ),
    "cloudflare": ProviderInfo(
        "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1/chat/completions",
        "CLOUDFLARE_API_TOKEN",
        False,
        "CLOUDFLARE_ACCOUNT_ID",
    ),
}


@dataclass(frozen=True)
class Price:
    """USD per million tokens."""

    input_usd_per_million: Decimal
    output_usd_per_million: Decimal


@dataclass(frozen=True)
class ModelSetting:
    provider: str
    model: str
    price: Price | None


_MODEL_VAR: dict[Tier, str] = {"cheap": "AI_CHEAP_MODEL", "strong": "AI_STRONG_MODEL"}
_PRICE_VAR: dict[Tier, str] = {"cheap": "AI_CHEAP_PRICE", "strong": "AI_STRONG_PRICE"}
# Optional faster models for people on a running pass. Unset means everyone shares the
# tier's model above.
_PAID_MODEL_VAR: dict[Tier, str] = {
    "cheap": "AI_PAID_CHEAP_MODEL",
    "strong": "AI_PAID_STRONG_MODEL",
}
_PAID_PRICE_VAR: dict[Tier, str] = {
    "cheap": "AI_PAID_CHEAP_PRICE",
    "strong": "AI_PAID_STRONG_PRICE",
}
_MICRO = Decimal("0.000001")


def _parse_price(var: str, raw: str | None) -> Price | None:
    if raw is None or not raw.strip():
        return None
    problem = AiNotConfiguredError(
        f'{var} must look like "inputUsdPerMillion,outputUsdPerMillion".'
    )
    parts = [part.strip() for part in raw.split(",")]
    if len(parts) != 2:
        raise problem
    numbers: list[Decimal] = []
    for part in parts:
        try:
            number = Decimal(part)
        except InvalidOperation:
            raise problem from None
        if not number.is_finite() or number < 0:
            raise problem
        numbers.append(number)
    return Price(numbers[0], numbers[1])


def _setting(model_var: str, price_var: str, raw: str, source: Env) -> ModelSetting:
    provider, _, model = raw.partition("/")
    if not model or provider not in PROVIDERS:
        raise AiNotConfiguredError(
            f'{model_var} must look like "provider/model-id" with a '
            f"provider from: {', '.join(PROVIDERS)}."
        )
    return ModelSetting(provider, model, _parse_price(price_var, source.get(price_var)))


def read_tier(tier: Tier, env: Env | None = None) -> ModelSetting:
    """Read one tier's model setting from the environment, or fail visibly."""
    source = os.environ if env is None else env
    raw = (source.get(_MODEL_VAR[tier]) or "").strip()
    if not raw:
        raise AiNotConfiguredError(
            f"AI is not configured: set {_MODEL_VAR[tier]} "
            '(for example "deepseek/<model-id>").'
        )
    return _setting(_MODEL_VAR[tier], _PRICE_VAR[tier], raw, source)


def read_paid_tier(tier: Tier, env: Env | None = None) -> ModelSetting | None:
    """The faster model for people on a pass, or None when none is set."""
    source = os.environ if env is None else env
    raw = (source.get(_PAID_MODEL_VAR[tier]) or "").strip()
    if not raw:
        return None
    return _setting(_PAID_MODEL_VAR[tier], _PAID_PRICE_VAR[tier], raw, source)


# Groq caps a reply at 1024 tokens unless told otherwise, which cuts a CV's JSON short.
_GROQ_MAX_TOKENS = 4096


def request_options(provider: str, model: str) -> dict[str, object]:
    """Extra body fields a provider needs, from its public docs (checked 2026-12-18).

    Groq's gpt-oss models think before answering. Low effort with the reasoning left
    out of the reply keeps the answer inside the token cap and the free rate limit.
    """
    if provider != "groq":
        return {}
    options: dict[str, object] = {"max_completion_tokens": _GROQ_MAX_TOKENS}
    if model.startswith("openai/gpt-oss"):
        options["reasoning_effort"] = "low"
        options["include_reasoning"] = False
    return options


def create_provider(
    setting: ModelSetting,
    env: Env | None = None,
    client: "httpx.AsyncClient | None" = None,
) -> "OpenAiCompatibleProvider":
    """Build the provider adapter for a setting; the key is read at call time."""
    from engine.ai.openai_compatible import OpenAiCompatibleProvider

    source = os.environ if env is None else env
    info = PROVIDERS[setting.provider]
    api_key = (source.get(info.key_env) or "").strip()
    if not api_key:
        raise AiNotConfiguredError(
            f"AI is not configured: set {info.key_env} for the "
            f"{setting.provider} provider."
        )
    url = info.url
    if info.account_env:
        account = (source.get(info.account_env) or "").strip()
        if not re.fullmatch(r"[A-Za-z0-9]+", account):  # keeps the URL's shape
            raise AiNotConfiguredError(
                f"AI is not configured: set {info.account_env} for the "
                f"{setting.provider} provider."
            )
        url = url.format(account=account)
    return OpenAiCompatibleProvider(
        name=setting.provider,
        url=url,
        api_key=api_key,
        json_mode=info.json_mode,
        options=request_options(setting.provider, setting.model),
        client=client,
    )


def cost_usd(tokens_in: int, tokens_out: int, price: Price | None) -> Decimal | None:
    """Cost in USD rounded to six decimals, or `None` when no price is configured."""
    if price is None:
        return None
    cost = (
        Decimal(tokens_in) * price.input_usd_per_million
        + Decimal(tokens_out) * price.output_usd_per_million
    ) / Decimal(1_000_000)
    return cost.quantize(_MICRO, rounding=ROUND_HALF_UP)
