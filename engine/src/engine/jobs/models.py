"""A job in and out, and the keys that spot a duplicate. Bodies use camelCase."""

import hashlib
import re
import unicodedata
import uuid
from datetime import date, datetime
from typing import Annotated, Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from engine.cv.parse import _clean, _clean_or_none
from engine.models import Job

MAX_JOBS = 500
MAX_BODY_BYTES = 256 * 1024
MAX_RAW_CHARS = 100_000
MIN_RAW_CHARS = 5
MIN_DESCRIPTION_CHARS = 1
MAX_DESCRIPTION_CHARS = 30_000
MAX_URL_CHARS = 2000

Status = Literal["saved", "dismissed"]
Kind = Literal["job", "gig", "ai_training"]
Stage = Literal["saved", "preparing", "applied", "interviewing", "offer", "closed"]
Outcome = Literal[
    "no_response", "rejected", "interview", "offer", "not_now", "referred"
]
Priority = Literal[1, 2, 3]
MAX_NOTES = 4_000

Company = Annotated[
    str, BeforeValidator(_clean), StringConstraints(min_length=1, max_length=120)
]
Title = Annotated[
    str, BeforeValidator(_clean), StringConstraints(min_length=1, max_length=200)
]
Location = Annotated[
    Annotated[str, StringConstraints(max_length=120)] | None,
    BeforeValidator(_clean_or_none),
]
Url = Annotated[
    Annotated[str, StringConstraints(max_length=MAX_URL_CHARS)] | None,
    BeforeValidator(_clean_or_none),
]


class JobIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    company: Company
    title: Title
    text: str = Field(min_length=MIN_RAW_CHARS, max_length=MAX_RAW_CHARS)
    location: Location = None
    url: Url = None
    kind: Kind = "job"


_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _notes(value: object) -> object:
    """Notes keep their line breaks; control characters go and the ends are trimmed."""
    if not isinstance(value, str):
        return value
    flat = value.replace("\r\n", "\n").replace("\r", "\n")
    return _CONTROL.sub("", flat).strip()


class JobPatch(BaseModel):
    """A change to a saved job: status, type, stage, outcome, dates, notes.

    `outcome`, `follow_up_on`, `interviewed_on`, `priority` and `notes` may be sent as
    null to clear them; a field that is not sent is left alone.
    """

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    status: Status | None = None
    kind: Kind | None = None
    stage: Stage | None = None
    outcome: Outcome | None = None
    follow_up_on: date | None = Field(default=None, alias="followUpOn")
    interviewed_on: date | None = Field(default=None, alias="interviewedOn")
    priority: Priority | None = None
    # Whether someone answered. An interview date, or an interview, offer or rejection
    # outcome, sets it too.
    replied: bool | None = None
    notes: (
        Annotated[str, BeforeValidator(_notes), Field(max_length=MAX_NOTES)] | None
    ) = None

    @model_validator(mode="after")
    def _something_to_change(self) -> "JobPatch":
        clearable = {"outcome", "follow_up_on", "interviewed_on", "priority", "notes"}
        sent = [
            name
            for name in self.model_fields_set
            if getattr(self, name) is not None or name in clearable
        ]
        if not sent:
            raise ValueError("nothing to change")
        return self


class JobOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: uuid.UUID
    company: str
    title: str
    location: str | None
    source_url: str | None = Field(serialization_alias="sourceUrl")
    status: str
    kind: str
    stage: str
    outcome: str | None
    applied_at: datetime | None = Field(serialization_alias="appliedAt")
    follow_up_on: date | None = Field(serialization_alias="followUpOn")
    replied_at: datetime | None = Field(serialization_alias="repliedAt")
    interviewed_on: date | None = Field(serialization_alias="interviewedOn")
    priority: int | None
    notes: str
    stage_changed_at: datetime = Field(serialization_alias="stageChangedAt")
    flag: str
    findings: dict[str, int]
    created_at: datetime = Field(serialization_alias="createdAt")


class JobFull(JobOut):
    description: str
    # How many follow-ups of the sequence were sent (from the message log).
    follow_ups_sent: int = Field(default=0, serialization_alias="followUpsSent")


def summary(job: Job) -> JobOut:
    return JobOut(
        id=job.id,
        company=job.company,
        title=job.title,
        location=job.location,
        source_url=job.source_url,
        status=job.status,
        kind=job.kind,
        stage=job.stage,
        outcome=job.outcome,
        applied_at=job.applied_at,
        follow_up_on=job.follow_up_on,
        replied_at=job.replied_at,
        interviewed_on=job.interviewed_on,
        priority=job.priority,
        notes=job.notes,
        stage_changed_at=job.stage_changed_at,
        flag=job.flag,
        findings=dict(job.findings),
        created_at=job.created_at,
    )


def full(job: Job, follow_ups_sent: int = 0) -> JobFull:
    return JobFull(
        **summary(job).model_dump(),
        description=job.description,
        follow_ups_sent=follow_ups_sent,
    )


def _fold(value: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", value)).casefold().strip()


def dedupe_key(company: str, title: str) -> str:
    """The same company and title, however spelled or cased, give the same key."""
    digest = hashlib.sha256(f"{_fold(company)}\0{_fold(title)}".encode()).hexdigest()
    return digest[:32]


def url_key(url: str | None) -> str | None:
    """The address without what does not change the page, or None when it is not usable.

    Only http and https, no embedded credentials; the scheme and host are lowercased,
    the fragment, `utm_*` parameters and a trailing slash are dropped.
    """
    if url is None:
        return None
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise ValueError("bad url") from None
    if parts.scheme.lower() not in ("http", "https") or not parts.hostname:
        raise ValueError("bad url")
    if parts.username or parts.password:
        raise ValueError("bad url")
    host = parts.hostname.lower()
    netloc = host if port is None else f"{host}:{port}"
    query = urlencode(
        [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not k.lower().startswith("utm_")
        ]
    )
    path = parts.path.rstrip("/")
    return urlunsplit((parts.scheme.lower(), netloc, path, query, ""))


class FetchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=1, max_length=MAX_URL_CHARS)


class FetchOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    text: str
    title: str | None
    final_url: str = Field(serialization_alias="finalUrl")
    truncated: bool
