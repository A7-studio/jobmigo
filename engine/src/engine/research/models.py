"""Research in and out. Bodies use camelCase."""

import re
import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from engine.cv.parse import _clean, _clean_or_none
from engine.jobs.models import url_key
from engine.models import Contact, Outreach

MAX_CONTACTS = 10
_EMAIL = re.compile(r"^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[A-Za-z]{2,}$")

Name = Annotated[
    str, BeforeValidator(_clean), StringConstraints(min_length=1, max_length=80)
]
Short = Annotated[
    Annotated[str, StringConstraints(max_length=80)] | None,
    BeforeValidator(_clean_or_none),
]


def _email(value: object) -> object:
    cleaned = _clean_or_none(value)
    if cleaned is None:
        return None
    if (
        not isinstance(cleaned, str)
        or len(cleaned) > 254
        or not _EMAIL.fullmatch(cleaned)
    ):
        raise ValueError("not an email")
    return cleaned.lower()


def _link(value: object) -> object:
    cleaned = _clean_or_none(value)
    if cleaned is None:
        return None
    if not isinstance(cleaned, str) or len(cleaned) > 500:
        raise ValueError("bad link")
    url_key(cleaned)  # http and https only, no credentials
    return cleaned


Email = Annotated[str | None, BeforeValidator(_email)]
Link = Annotated[str | None, BeforeValidator(_link)]
Note = Annotated[
    Annotated[str, StringConstraints(max_length=500)],
    BeforeValidator(lambda v: _clean(v) if isinstance(v, str) else v),
]


class ContactIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    role: Short = None
    email: Email = None
    link: Link = None
    note: Note = ""


class ContactPatch(BaseModel):
    """Only what is sent changes. `role`, `email`, `link` and `note` can be cleared."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    role: Short = None
    email: Email = None
    link: Link = None
    note: Note | None = None
    confirmed: bool | None = None

    @field_validator("name", "confirmed", "note")
    @classmethod
    def _not_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("cannot be cleared")
        return value

    @model_validator(mode="after")
    def _something(self) -> "ContactPatch":
        if not self.model_fields_set:
            raise ValueError("nothing to change")
        return self


class ContactOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: uuid.UUID
    name: str
    role: str | None
    email: str | None
    email_confidence: int | None = Field(serialization_alias="emailConfidence")
    link: str | None
    source: str
    source_url: str | None = Field(serialization_alias="sourceUrl")
    confirmed: bool
    note: str


def contact_out(row: Contact) -> ContactOut:
    return ContactOut(
        id=row.id,
        name=row.name,
        role=row.role,
        email=row.email,
        email_confidence=row.email_confidence,
        link=row.link,
        source=row.source,
        source_url=row.source_url,
        confirmed=row.confirmed,
        note=row.note,
    )


class BriefOut(BaseModel):
    summary: str
    points: list[dict[str, Any]]
    questions: list[str]


class HunterOut(BaseModel):
    available: bool
    used: int
    limit: int


class OutreachIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["intro", "referral", "follow_up", "check_back", "feedback"]
    channel: Literal["email", "linkedin", "other"]
    referred_by: Short = Field(default=None, alias="referredBy")


_Text = Annotated[
    str, BeforeValidator(lambda v: v.strip() if isinstance(v, str) else v)
]


class OutreachPatch(BaseModel):
    """Only what is sent changes: the wording, subject, sent state or a reply."""

    model_config = ConfigDict(extra="forbid")

    body: Annotated[_Text, StringConstraints(min_length=1, max_length=2_400)] | None = (
        None
    )
    subject: Annotated[_Text, StringConstraints(max_length=240)] | None = None
    status: Literal["draft", "sent"] | None = None
    replied: bool | None = None

    @field_validator("body", "status", "replied")
    @classmethod
    def _not_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("cannot be cleared")
        return value

    @model_validator(mode="after")
    def _something(self) -> "OutreachPatch":
        if not self.model_fields_set:
            raise ValueError("nothing to change")
        return self


class OutreachOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: uuid.UUID
    contact_id: uuid.UUID | None = Field(serialization_alias="contactId")
    kind: str
    channel: str
    subject: str | None
    body: str
    sources: list[dict[str, Any]]
    flags: list[str]
    numbers: list[str]
    edited: bool
    status: str
    sent_at: datetime | None = Field(serialization_alias="sentAt")
    replied_at: datetime | None = Field(serialization_alias="repliedAt")
    created_at: datetime = Field(serialization_alias="createdAt")


def outreach_out(row: Outreach) -> OutreachOut:
    check = row.check or {}
    return OutreachOut(
        id=row.id,
        contact_id=row.contact_id,
        kind=row.kind,
        channel=row.channel,
        subject=row.subject,
        body=row.body,
        sources=list(check.get("sources", [])),
        flags=list(check.get("flags", [])),
        numbers=list(check.get("numbers", [])),
        edited=row.edited,
        status=row.status,
        sent_at=row.sent_at,
        replied_at=row.replied_at,
        created_at=row.created_at,
    )


class OutreachSummary(BaseModel):
    sent: int
    replied: int


class ResearchOut(BaseModel):
    brief: BriefOut | None
    contacts: list[ContactOut]
    outreach: list[OutreachOut]
    hunter: HunterOut
