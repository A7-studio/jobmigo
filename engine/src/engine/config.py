"""Settings read from the environment.

Pydantic's own validation errors echo the rejected value, which would put the
token in a log. `load_settings` turns them into a message that names only the
variables, never their values.
"""

import os
from collections.abc import Mapping
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

MIN_TOKEN_LENGTH = 32


class ConfigError(Exception):
    """The engine is not configured correctly. The message holds no secret."""


class Settings(BaseModel):
    """Environment variables the engine understands."""

    model_config = ConfigDict(extra="ignore")

    engine_token: str = Field(min_length=MIN_TOKEN_LENGTH)
    database_url: str = Field(min_length=1)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    # The daily automated search. Off only for tests and one-off scripts.
    discovery_scheduler: bool = True
    # Optional. Without it the SerpApi source is unavailable; it is never logged.
    serpapi_api_key: str | None = Field(default=None, repr=False)
    # Optional. ReliefWeb only answers a name it has approved (free to ask for).
    reliefweb_appname: str | None = Field(default=None, repr=False)
    # Optional. Without it, contacts are added by hand; it is never logged.
    hunter_api_key: str | None = Field(default=None, repr=False)
    # Optional. Error alerts to Sentry; without it nothing is sent.
    sentry_dsn: str | None = Field(default=None, repr=False)
    # Optional. WhatsApp Cloud API: with both of the first two set, codes and alerts are
    # sent; without them the engine says WhatsApp is not switched on. Never logged.
    whatsapp_access_token: str | None = Field(default=None, repr=False)
    whatsapp_phone_number_id: str | None = Field(default=None, repr=False)
    # The approved "authentication" template that carries the code, and its language.
    whatsapp_code_template: str = "jobmigo_verify"
    # The approved utility template for a job alert (see docs/deploy.md for its text).
    whatsapp_alert_template: str = "jobmigo_new_jobs"
    whatsapp_language: str = "en"
    whatsapp_api_version: str = "v21.0"
    environment: str = "local"

    @field_validator(
        "serpapi_api_key",
        "reliefweb_appname",
        "hunter_api_key",
        "sentry_dsn",
        "whatsapp_access_token",
        "whatsapp_phone_number_id",
        mode="before",
    )
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        # Docker passes an unset variable as "", which means "not configured".
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("log_level", mode="before")
    @classmethod
    def _upper(cls, value: object) -> object:
        return value.upper() if isinstance(value, str) else value


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    """Build settings from `env` (default: the process environment).

    Raises `ConfigError` naming the variables at fault, never their values.
    """
    source = os.environ if env is None else env
    try:
        return Settings.model_validate({k.lower(): v for k, v in source.items()})
    except ValidationError as error:
        names = sorted(
            {str(item["loc"][0]).upper() for item in error.errors() if item["loc"]}
        )

        def describe(name: str) -> str:
            if name == "ENGINE_TOKEN":
                return f"{name} must be set and at least {MIN_TOKEN_LENGTH} characters"
            if name == "DATABASE_URL":
                return f"{name} must be set"
            return f"{name} is not valid"

        detail = "; ".join(describe(name) for name in names)
        raise ConfigError(f"Engine is not configured: {detail}.") from None
