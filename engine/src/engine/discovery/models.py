"""Discovery settings, matches and runs in and out. Bodies use camelCase."""

import uuid
from datetime import datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)

from engine.cv.parse import _clean
from engine.discovery.facts import facts
from engine.discovery.sources import parse_board
from engine.models import DiscoveryMatch, DiscoveryRun, DiscoverySetting

SourceName = Literal[
    "remotive",
    "remoteok",
    "jobicy",
    "himalayas",
    "serpapi",
    "jobgether",
    "reliefweb",
    "myjobmag",
    "careerpoint",
    "weworkremotely",
]
Term = Annotated[
    str, BeforeValidator(_clean), StringConstraints(min_length=1, max_length=40)
]
MatchState = Literal["new", "kept", "skipped", "filtered", "listed"]


class SettingsIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=False)

    enabled: bool
    run_hour: int = Field(alias="runHour", ge=0, le=23, strict=True)
    timezone: str = Field(min_length=1, max_length=64)
    sources: list[SourceName] = Field(max_length=10)
    boards: list[str] = Field(max_length=20)
    extra_terms: list[Term] = Field(alias="extraTerms", max_length=8)
    max_age_days: int = Field(alias="maxAgeDays", ge=1, le=60, strict=True)
    open_to_relocating: bool = Field(alias="openToRelocating", default=False)
    # Close titles the person does not want searched for.
    skipped_titles: list[Term] = Field(
        alias="skippedTitles", max_length=40, default_factory=list
    )

    @field_validator("timezone")
    @classmethod
    def _zone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError, OSError):
            raise ValueError("unknown time zone") from None
        return value

    @field_validator("boards")
    @classmethod
    def _boards(cls, value: list[str]) -> list[str]:
        clean: list[str] = []
        for entry in value:
            parsed = parse_board(entry.strip())
            if parsed is None:
                raise ValueError("bad board")
            text = f"{parsed[0]}:{parsed[1]}"
            if text not in clean:
                clean.append(text)
        return clean

    @field_validator("sources", "extra_terms", "skipped_titles")
    @classmethod
    def _unique(cls, value: list[str]) -> list[str]:
        if len({v.casefold() for v in value}) != len(value):
            raise ValueError("repeated item")
        return value


class SettingsOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    enabled: bool
    run_hour: int = Field(serialization_alias="runHour")
    timezone: str
    sources: list[str]
    boards: list[str]
    extra_terms: list[str] = Field(serialization_alias="extraTerms")
    max_age_days: int = Field(serialization_alias="maxAgeDays")
    open_to_relocating: bool = Field(serialization_alias="openToRelocating")
    skipped_titles: list[str] = Field(
        serialization_alias="skippedTitles", default_factory=list
    )


# Companies that hire in Kenya or Africa and publish an open job board. A new account
# starts with these so the local filters have something to show; the person can remove
# any of them. Mirrors KENYA_BOARDS in the web app.
KENYA_BOARDS = [
    "ashby:m-kopa",
    "greenhouse:moniepoint",
    "greenhouse:jumia",
    "lever:apolloagriculture",
    "ashby:andela",
]

DEFAULTS = SettingsOut(
    enabled=True,
    run_hour=7,
    timezone="Africa/Nairobi",
    sources=[
        "myjobmag",
        "careerpoint",
        "jobgether",
        "weworkremotely",
        "remotive",
        "remoteok",
        "jobicy",
        "himalayas",
    ],
    boards=list(KENYA_BOARDS),
    extra_terms=[],
    max_age_days=14,
    open_to_relocating=False,
)


def settings_out(row: DiscoverySetting | None) -> SettingsOut:
    if row is None:
        return DEFAULTS
    return SettingsOut(
        enabled=row.enabled,
        run_hour=row.run_hour,
        timezone=row.timezone,
        sources=list(row.sources),
        boards=list(row.boards),
        extra_terms=list(row.extra_terms),
        max_age_days=row.max_age_days,
        open_to_relocating=row.open_to_relocating,
        skipped_titles=list(row.skipped_titles),
    )


class RunOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: uuid.UUID
    trigger: str
    status: str
    started_at: datetime = Field(serialization_alias="startedAt")
    finished_at: datetime | None = Field(serialization_alias="finishedAt")
    fetched: int
    added: int
    filtered: int
    problems: list[str]


def run_out(run: DiscoveryRun) -> RunOut:
    return RunOut(
        id=run.id,
        trigger=run.trigger,
        status=run.status,
        started_at=run.started_at,
        finished_at=run.finished_at,
        fetched=run.fetched,
        added=run.added,
        filtered=run.filtered,
        problems=list(run.problems),
    )


class MatchOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: uuid.UUID
    track_id: uuid.UUID = Field(serialization_alias="trackId")
    job_id: uuid.UUID | None = Field(serialization_alias="jobId")
    source: str
    company: str
    title: str
    location: str | None
    url: str
    salary: str | None
    posted_at: datetime | None = Field(serialization_alias="postedAt")
    state: str
    score: int
    reach: int
    reasons: list[str]
    filter_reason: str | None = Field(serialization_alias="filterReason")
    found_at: datetime = Field(serialization_alias="foundAt")
    snippet: str
    facts: dict[str, str | None]
    # What the score is made of; empty for a job scored before it had parts.
    parts: dict[str, int] = Field(default_factory=dict)


def match_out(row: DiscoveryMatch) -> MatchOut:
    return MatchOut(
        id=row.id,
        track_id=row.track_id,
        job_id=row.job_id,
        source=row.source,
        company=row.company,
        title=row.title,
        location=row.location,
        url=row.url,
        salary=row.salary,
        posted_at=row.posted_at,
        state=row.state,
        score=row.score,
        reach=3 if row.reach is None else row.reach,
        reasons=list(row.reasons),
        filter_reason=row.filter_reason,
        found_at=row.found_at,
        snippet=row.description[:600],
        facts=facts(row.title, row.location, row.description),
        parts=row.parts or {},
    )


class BrowseOut(BaseModel):
    items: list[MatchOut]
    total: int
    page: int
    pages: int
    # Jobs nearby that fit none of the person's roles, shown only when asked for.
    others: int = 0


class MatchPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    state: Literal["new", "kept", "skipped"]


class PaidSourceOut(BaseModel):
    """Whether a paid source has its key, and how much of this month it has used."""

    available: bool
    used: int
    limit: int


class OverviewOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    settings: SettingsOut
    last_run: RunOut | None = Field(serialization_alias="lastRun")
    running: bool
    counts: dict[str, int]
    serpapi: PaidSourceOut
    # The country the person's search is for ("" when none is named).
    country: str = ""
    # Titles close to the person's roles, switched off or not.
    close_titles: list[str] = Field(
        serialization_alias="closeTitles", default_factory=list
    )
