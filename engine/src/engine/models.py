"""The engine's tables, all in the `engine` Postgres schema.

`user_id` columns are plain UUIDs with no foreign key: the engine never references
the web app's schema. Rows are removed by user id when account deletion arrives.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Numeric,
    PrimaryKeyConstraint,
    SmallInteger,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

SCHEMA = "engine"

CV_MIMES = ("pdf", "docx")
CV_PARSE_STATUSES = ("extracted", "parsing", "parsed", "failed")
CV_PARSE_ERRORS = (
    "ai_not_configured",
    "ai_unavailable",
    "ai_output_invalid",
    "ai_input_invalid",
    "text_too_long",
    "no_profile_found",
    "interrupted",
    "internal",
)
FACT_STATUSES = ("extracted", "confirmed", "edited")

OPPORTUNITY_KINDS = ("job", "gig", "ai_training")
AI_WORKFLOWS = (
    "parse",
    "screen",
    "evaluate",
    "tailor",
    "reach_check",
    "outreach",
    "research",
)


class Base(DeclarativeBase):
    metadata = MetaData(schema=SCHEMA)


class UsageEvent(Base):
    """One row per model response received, plus one per cache hit. Holds no text."""

    __tablename__ = "usage_event"
    __table_args__ = (
        CheckConstraint(
            "workflow in ({})".format(", ".join(f"'{w}'" for w in AI_WORKFLOWS)),
            name="ck_usage_event_workflow",
        ),
        CheckConstraint(
            "tokens_in >= 0 and tokens_out >= 0", name="ck_usage_event_tokens"
        ),
        CheckConstraint(
            "outcome in ('ok', 'rejected', 'failed')", name="ck_usage_event_outcome"
        ),
        Index("usage_event_user_created_idx", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    workflow: Mapped[str] = mapped_column(Text)
    provider: Mapped[str] = mapped_column(Text)
    model: Mapped[str] = mapped_column(Text)
    prompt_version: Mapped[str] = mapped_column(Text)
    tokens_in: Mapped[int] = mapped_column(Integer)
    tokens_out: Mapped[int] = mapped_column(Integer)
    cost_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 6))
    cache_hit: Mapped[bool] = mapped_column(Boolean)
    # ok: a usable answer. rejected: a reply that failed validation. failed: no reply.
    outcome: Mapped[str] = mapped_column(Text, server_default="ok")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AiCache(Base):
    """Validated model output, keyed per user so results are never shared."""

    __tablename__ = "ai_cache"
    __table_args__ = (PrimaryKeyConstraint("user_id", "cache_key"),)

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    cache_key: Mapped[str] = mapped_column(Text)
    task: Mapped[str] = mapped_column(Text)
    prompt_version: Mapped[str] = mapped_column(Text)
    output: Mapped[Any] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


def _in_list(column: str, values: tuple[str, ...]) -> str:
    return "{} in ({})".format(column, ", ".join(f"'{v}'" for v in values))


class CvFile(Base):
    """An uploaded CV: the object lives in storage, its text is kept here."""

    __tablename__ = "cv_file"
    __table_args__ = (
        CheckConstraint(_in_list("mime", CV_MIMES), name="ck_cv_file_mime"),
        CheckConstraint(
            _in_list("parse_status", CV_PARSE_STATUSES), name="ck_cv_file_parse_status"
        ),
        CheckConstraint("size_bytes >= 0", name="ck_cv_file_size"),
        CheckConstraint(
            _in_list("parse_error", CV_PARSE_ERRORS), name="ck_cv_file_parse_error"
        ),
        CheckConstraint(
            "parse_error is null or parse_status = 'failed'",
            name="ck_cv_file_parse_error_status",
        ),
        Index("cv_file_user_created_idx", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    storage_key: Mapped[str] = mapped_column(Text, unique=True)
    filename: Mapped[str] = mapped_column(Text)
    mime: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(Integer)
    extracted_text: Mapped[str] = mapped_column(Text)
    parse_status: Mapped[str] = mapped_column(Text, server_default="extracted")
    parse_error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


def _fact_status() -> Mapped[str]:
    return mapped_column(Text, server_default="extracted")


class Profile(Base):
    """A draft of the facts parsed from one CV. Nothing in it is confirmed yet."""

    __tablename__ = "profile"
    __table_args__ = (CheckConstraint("version >= 1", name="ck_profile_version"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    source_cv_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("engine.cv_file.id", ondelete="CASCADE"),
        unique=True,
    )
    headline: Mapped[str | None] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class _Child:
    """Columns every draft child shares."""

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.profile.id", ondelete="CASCADE")
    )
    position: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = _fact_status()
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


def _child_args(table: str) -> tuple[CheckConstraint, Index]:
    return (
        CheckConstraint(_in_list("status", FACT_STATUSES), name=f"ck_{table}_status"),
        Index(f"{table}_profile_position_idx", "profile_id", "position"),
    )


class Experience(_Child, Base):
    __tablename__ = "experience"
    __table_args__ = _child_args("experience")

    company: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(Text)
    start: Mapped[str | None] = mapped_column(Text)
    end: Mapped[str | None] = mapped_column(Text)
    is_current: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    bullets: Mapped[list[str]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )


class Skill(_Child, Base):
    __tablename__ = "skill"
    __table_args__ = _child_args("skill")

    name: Mapped[str] = mapped_column(Text)


class Achievement(_Child, Base):
    __tablename__ = "achievement"
    __table_args__ = _child_args("achievement")

    text: Mapped[str] = mapped_column(Text)
    experience_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.experience.id", ondelete="SET NULL")
    )


class Project(_Child, Base):
    __tablename__ = "project"
    __table_args__ = _child_args("project")

    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)


class Education(_Child, Base):
    __tablename__ = "education"
    __table_args__ = _child_args("education")

    institution: Mapped[str] = mapped_column(Text)
    qualification: Mapped[str | None] = mapped_column(Text)
    start: Mapped[str | None] = mapped_column(Text)
    end: Mapped[str | None] = mapped_column(Text)


class Track(Base):
    """A named job-search track; it emphasises some of the user's confirmed facts."""

    __tablename__ = "track"
    __table_args__ = (
        CheckConstraint("variant_version >= 1", name="ck_track_variant_version"),
        CheckConstraint(
            "salary_floor is null or "
            "(salary_floor >= 0 and salary_floor <= 2000000000)",
            name="ck_track_salary_floor",
        ),
        CheckConstraint(
            "currency is null or currency ~ '^[A-Z]{3}$'", name="ck_track_currency"
        ),
        CheckConstraint(
            "work_modes <@ array['remote', 'hybrid', 'onsite']",
            name="ck_track_work_modes",
        ),
        CheckConstraint("kind in ('job', 'gig', 'ai_training')", name="ck_track_kind"),
        Index("track_user_name_uniq", "user_id", text("lower(name)"), unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    name: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text, server_default=text("'job'"))
    variant_version: Mapped[int] = mapped_column(Integer, server_default=text("1"))
    target_roles: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    salary_floor: Mapped[int | None] = mapped_column(Integer)
    currency: Mapped[str | None] = mapped_column(Text)
    work_modes: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    locations: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    eligibility: Mapped[str | None] = mapped_column(Text)
    criteria: Mapped[list[dict[str, str]]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    dealbreakers: Mapped[list[str]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    do_not_apply: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class TrackProfileItem(Base):
    """One fact a track emphasises. `item_id` points at one of five fact tables."""

    __tablename__ = "track_profile_item"
    __table_args__ = (
        CheckConstraint(
            "kind in ('experience', 'skill', 'achievement', 'project', 'education')",
            name="ck_track_profile_item_kind",
        ),
        UniqueConstraint("track_id", "kind", "item_id", name="track_profile_item_uniq"),
        Index("track_profile_item_item_idx", "user_id", "kind", "item_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    kind: Mapped[str] = mapped_column(Text)
    item_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))


class Job(Base):
    """A job posting the user pasted in. `description` is the cleaned text."""

    __tablename__ = "job"
    __table_args__ = (
        CheckConstraint("status in ('saved', 'dismissed')", name="ck_job_status"),
        CheckConstraint("flag in ('ok', 'review')", name="ck_job_flag"),
        CheckConstraint("kind in ('job', 'gig', 'ai_training')", name="ck_job_kind"),
        Index("job_user_dedupe_uniq", "user_id", "dedupe_key", unique=True),
        Index(
            "job_user_url_uniq",
            "user_id",
            "url_key",
            unique=True,
            postgresql_where=text("url_key is not null"),
        ),
        Index(
            "job_user_apply_url_uniq",
            "user_id",
            "apply_url_key",
            unique=True,
            postgresql_where=text("apply_url_key is not null"),
        ),
        Index("job_user_created_idx", "user_id", text("created_at desc")),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    company: Mapped[str] = mapped_column(Text)
    title: Mapped[str] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(Text)
    source_url: Mapped[str | None] = mapped_column(Text)
    url_key: Mapped[str | None] = mapped_column(Text)
    # The application form's address, once the person has confirmed it is this job's.
    apply_url_key: Mapped[str | None] = mapped_column(Text)
    dedupe_key: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default=text("'saved'"))
    kind: Mapped[str] = mapped_column(Text, server_default=text("'job'"))
    # Where the job stands in the person's search, and what came of it.
    stage: Mapped[str] = mapped_column(Text, server_default=text("'saved'"))
    outcome: Mapped[str | None] = mapped_column(Text)
    applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    follow_up_on: Mapped[date | None] = mapped_column(Date)
    # When someone at the company answered; set by the person or by an outcome.
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    interviewed_on: Mapped[date | None] = mapped_column(Date)
    # 1 top pick, 2 good fit, 3 long shot: how much effort the job deserves.
    priority: Mapped[int | None] = mapped_column(SmallInteger)
    notes: Mapped[str] = mapped_column(Text, server_default=text("''"))
    stage_changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    flag: Mapped[str] = mapped_column(Text, server_default=text("'ok'"))
    findings: Mapped[dict[str, int]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class JobScreen(Base):
    """What the gates and the cheap screen decided about one job for one track."""

    __tablename__ = "job_screen"
    __table_args__ = (
        CheckConstraint(
            "outcome in ('passed', 'flagged', 'removed', 'unscreened')",
            name="ck_job_screen_outcome",
        ),
        CheckConstraint("removed_by in ('gate')", name="ck_job_screen_removed_by"),
        CheckConstraint(
            "(outcome = 'removed') = (removed_by is not null)",
            name="ck_job_screen_removed",
        ),
        Index("job_screen_job_track_uniq", "job_id", "track_id", unique=True),
        Index("job_screen_user_idx", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    variant_version: Mapped[int] = mapped_column(Integer)
    rules_key: Mapped[str] = mapped_column(Text)
    outcome: Mapped[str] = mapped_column(Text)
    removed_by: Mapped[str | None] = mapped_column(Text)
    reason_code: Mapped[str | None] = mapped_column(Text)
    reason: Mapped[str | None] = mapped_column(Text)
    screen: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    usage_event_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Evaluation(Base):
    """The evidence-based evaluation of one job for one track (replaced when re-run)."""

    __tablename__ = "evaluation"
    __table_args__ = (
        CheckConstraint(
            "band in ('strong', 'good', 'stretch', 'poor')", name="ck_evaluation_band"
        ),
        Index("evaluation_job_track_uniq", "job_id", "track_id", unique=True),
        Index("evaluation_user_idx", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.profile.id", ondelete="CASCADE")
    )
    profile_version: Mapped[int] = mapped_column(Integer)
    rules_key: Mapped[str] = mapped_column(Text)
    cache_key: Mapped[str] = mapped_column(Text)
    band: Mapped[str] = mapped_column(Text)
    summary: Mapped[str] = mapped_column(Text)
    main_gap: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    requirements: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    checks: Mapped[dict[str, Any]] = mapped_column(JSONB)
    usage_event_ids: Mapped[list[str]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class KitVersion(Base):
    """One saved version of one application kit document for a job and a track."""

    __tablename__ = "kit_version"
    __table_args__ = (
        CheckConstraint(
            "doc_type in ('cv', 'letter', 'proposal', 'answers')",
            name="ck_kit_version_doc_type",
        ),
        CheckConstraint("version >= 1", name="ck_kit_version_version"),
        Index(
            "kit_version_doc_uniq",
            "job_id",
            "track_id",
            "doc_type",
            "version",
            unique=True,
        ),
        Index("kit_version_user_idx", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.profile.id", ondelete="CASCADE")
    )
    profile_version: Mapped[int] = mapped_column(Integer)
    doc_type: Mapped[str] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer)
    cache_key: Mapped[str] = mapped_column(Text)
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)
    fact_check: Mapped[dict[str, Any]] = mapped_column(JSONB)
    usage_event_ids: Mapped[list[str]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


SOURCES = (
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
)


class DiscoverySetting(Base):
    """How one user's automated job search runs. One row per user."""

    __tablename__ = "discovery_setting"
    __table_args__ = (
        CheckConstraint("run_hour between 0 and 23", name="ck_discovery_run_hour"),
        CheckConstraint("max_age_days between 1 and 60", name="ck_discovery_max_age"),
        CheckConstraint(
            "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', "
            "'serpapi', 'jobgether', 'reliefweb', 'myjobmag', 'careerpoint', "
            "'weworkremotely']",
            name="ck_discovery_sources",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    run_hour: Mapped[int] = mapped_column(Integer, server_default=text("7"))
    timezone: Mapped[str] = mapped_column(Text, server_default=text("'Africa/Nairobi'"))
    sources: Mapped[list[str]] = mapped_column(
        ARRAY(Text),
        server_default=text("array['remotive', 'remoteok', 'jobicy', 'himalayas']"),
    )
    # Company job boards, written "greenhouse:token" or "lever:token".
    boards: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    extra_terms: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    max_age_days: Mapped[int] = mapped_column(Integer, server_default=text("14"))
    # Close job titles the person switched off.
    skipped_titles: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    # Also show jobs abroad that need the person to move.
    open_to_relocating: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class DiscoveryRun(Base):
    """One run of the automated search, kept so the person can see what it did."""

    __tablename__ = "discovery_run"
    __table_args__ = (
        CheckConstraint(
            "status in ('running', 'done', 'failed')", name="ck_discovery_run_status"
        ),
        CheckConstraint(
            "trigger in ('schedule', 'manual')", name="ck_discovery_run_trigger"
        ),
        Index("discovery_run_user_idx", "user_id", text("started_at desc")),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    trigger: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default=text("'running'"))
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    fetched: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    added: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    filtered: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    problems: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )


class DiscoveryMatch(Base):
    """A posting the search found for one track, waiting for keep or skip."""

    __tablename__ = "discovery_match"
    __table_args__ = (
        CheckConstraint(
            "state in ('new', 'kept', 'skipped', 'filtered', 'listed')",
            name="ck_discovery_match_state",
        ),
        CheckConstraint("reach between 0 and 4", name="ck_discovery_match_reach"),
        CheckConstraint("score between 0 and 100", name="ck_discovery_match_score"),
        Index("discovery_match_user_dedupe_uniq", "user_id", "dedupe_key", unique=True),
        Index("discovery_match_user_state_idx", "user_id", "state", text("score desc")),
        Index("discovery_match_user_reach_idx", "user_id", "state", "reach"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.discovery_run.id", ondelete="CASCADE")
    )
    job_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="SET NULL")
    )
    source: Mapped[str] = mapped_column(Text)
    dedupe_key: Mapped[str] = mapped_column(Text)
    company: Mapped[str] = mapped_column(Text)
    title: Mapped[str] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(Text)
    url: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text)
    salary: Mapped[str | None] = mapped_column(Text)
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    state: Mapped[str] = mapped_column(Text, server_default=text("'new'"))
    score: Mapped[int] = mapped_column(Integer)
    # 0 here, 1 remote and open to the person, 2 Africa, 3 unclear, 4 leaves them out.
    reach: Mapped[int] = mapped_column(
        SmallInteger, server_default=text("3"), default=3
    )
    reasons: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    # What the score is made of: role, skills, place, level, fresh, each capped.
    parts: Mapped[dict[str, int]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb"), default=dict
    )
    filter_reason: Mapped[str | None] = mapped_column(Text)
    found_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class SourceCall(Base):
    """How many paid-source searches a person has used in one month."""

    __tablename__ = "source_call"
    __table_args__ = (PrimaryKeyConstraint("user_id", "source", "month"),)

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    source: Mapped[str] = mapped_column(Text)
    month: Mapped[str] = mapped_column(Text)
    calls: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class FoundBoard(Base):
    """A company board a search returned for some role words. It belongs to no one."""

    __tablename__ = "found_board"
    __table_args__ = (PrimaryKeyConstraint("board", "words", "country"),)

    board: Mapped[str] = mapped_column(Text)
    words: Mapped[str] = mapped_column(Text)
    # The country the search was made for; boards are read only by people there.
    country: Mapped[str] = mapped_column(Text, server_default=text("''"))
    found_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class CatalogueCompany(Base):
    """A company for the shared job catalogue, and the public job board it uses.

    It belongs to no one. `board` is written "greenhouse:acme" and is set only after its
    public job list answered; `problem` says why a company has none.
    """

    __tablename__ = "catalogue_company"
    __table_args__ = (
        CheckConstraint(
            "source in ('remoteintech', 'found')", name="ck_catalogue_company_source"
        ),
    )

    slug: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    website: Mapped[str | None] = mapped_column(Text)
    careers_url: Mapped[str | None] = mapped_column(Text)
    region: Mapped[str | None] = mapped_column(Text)
    remote_policy: Mapped[str | None] = mapped_column(Text)
    # Where the company came from: the open remote companies list, or a found board.
    source: Mapped[str] = mapped_column(Text)
    board: Mapped[str | None] = mapped_column(Text)
    open_jobs: Mapped[int | None] = mapped_column(Integer)
    problem: Mapped[str | None] = mapped_column(Text)
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class CatalogueJob(Base):
    """One open job in the shared catalogue. It belongs to no one.

    `origin` is where it was read: a company board ("greenhouse:acme") or a feed
    ("weworkremotely"). The url is the job's own page, where people apply, and is
    unique. `key` is the start of the url's MD5, the job's id in public addresses. A
    job no longer in its origin's latest list is marked closed, then removed later.
    """

    __tablename__ = "catalogue_job"
    __table_args__ = (
        Index("catalogue_job_origin", "origin"),
        Index("catalogue_job_key", "key", unique=True),
    )

    url: Mapped[str] = mapped_column(Text, primary_key=True)
    key: Mapped[str] = mapped_column(Text)
    origin: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(Text)
    company: Mapped[str] = mapped_column(Text)
    company_slug: Mapped[str | None] = mapped_column(Text)
    title: Mapped[str] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(Text)
    remote: Mapped[bool] = mapped_column(Boolean)
    salary: Mapped[str | None] = mapped_column(Text)
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    description: Mapped[str] = mapped_column(Text)
    markup: Mapped[bool] = mapped_column(Boolean)
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CatalogueRefresh(Base):
    """One daily read of every board and feed into the catalogue."""

    __tablename__ = "catalogue_refresh"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    read: Mapped[int | None] = mapped_column(Integer)
    failed: Mapped[int | None] = mapped_column(Integer)
    jobs: Mapped[int | None] = mapped_column(Integer)
    removed: Mapped[int | None] = mapped_column(Integer)


class BoardSearch(Base):
    """When role words were last searched on one board host."""

    __tablename__ = "board_search"
    __table_args__ = (PrimaryKeyConstraint("words", "kind", "country", "ring"),)

    words: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    country: Mapped[str] = mapped_column(Text, server_default=text("''"))
    ring: Mapped[str] = mapped_column(Text, server_default=text("'remote'"))
    searched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Preparation(Base):
    """The background work of getting one job ready: fit check, then CV and letter."""

    __tablename__ = "preparation"
    __table_args__ = (
        CheckConstraint(
            "status in ('running', 'ready', 'needs_decision', 'needs_profile', "
            "'failed')",
            name="ck_preparation_status",
        ),
        CheckConstraint("step in ('fit', 'kit', 'done')", name="ck_preparation_step"),
        Index("preparation_job_uniq", "job_id", unique=True),
        Index("preparation_user_idx", "user_id", text("updated_at desc")),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    status: Mapped[str] = mapped_column(Text, server_default=text("'running'"))
    step: Mapped[str] = mapped_column(Text, server_default=text("'fit'"))
    band: Mapped[str | None] = mapped_column(Text)
    code: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class TitlePick(Base):
    """A saved job the person marked "I could do this job" for one track."""

    __tablename__ = "title_pick"
    __table_args__ = (
        Index("title_pick_track_job_uniq", "track_id", "job_id", unique=True),
        Index("title_pick_user_idx", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class TitleResearch(Base):
    """What the picked postings of one track show: the run and its latest result."""

    __tablename__ = "title_research"
    __table_args__ = (
        CheckConstraint(
            "status in ('running', 'ready', 'failed')", name="ck_title_research_status"
        ),
        Index("title_research_track_uniq", "track_id", unique=True),
        Index("title_research_user_idx", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    track_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.track.id", ondelete="CASCADE")
    )
    status: Mapped[str] = mapped_column(Text, server_default=text("'running'"))
    code: Mapped[str | None] = mapped_column(Text)
    input_key: Mapped[str | None] = mapped_column(Text)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Contact(Base):
    """A person worth writing to about one job. Nothing here is guessed."""

    __tablename__ = "contact"
    __table_args__ = (
        CheckConstraint("source in ('manual', 'hunter')", name="ck_contact_source"),
        CheckConstraint(
            "email_confidence is null or email_confidence between 0 and 100",
            name="ck_contact_confidence",
        ),
        Index("contact_user_job_idx", "user_id", "job_id"),
        Index("contact_job_name_uniq", "job_id", text("lower(name)"), unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(Text)
    role: Mapped[str | None] = mapped_column(Text)
    email: Mapped[str | None] = mapped_column(Text)
    email_confidence: Mapped[int | None] = mapped_column(Integer)
    link: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(Text)
    source_url: Mapped[str | None] = mapped_column(Text)
    confirmed: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    note: Mapped[str] = mapped_column(Text, server_default=text("''"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class CompanyBrief(Base):
    """What the posting says about the company, in a few checked lines."""

    __tablename__ = "company_brief"
    __table_args__ = (Index("company_brief_job_uniq", "job_id", unique=True),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    brief: Mapped[dict[str, Any]] = mapped_column(JSONB)
    prompt_version: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Outreach(Base):
    """A message to one person about one job: drafted here, sent by the person."""

    __tablename__ = "outreach"
    __table_args__ = (
        CheckConstraint(
            "kind in ('intro', 'referral', 'follow_up', 'check_back', 'feedback')",
            name="ck_outreach_kind",
        ),
        CheckConstraint(
            "channel in ('email', 'linkedin', 'other')", name="ck_outreach_channel"
        ),
        CheckConstraint("status in ('draft', 'sent')", name="ck_outreach_status"),
        CheckConstraint(
            "replied_at is null or status = 'sent'", name="ck_outreach_replied_sent"
        ),
        Index("outreach_user_job_idx", "user_id", "job_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    job_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="CASCADE")
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.contact.id", ondelete="SET NULL")
    )
    kind: Mapped[str] = mapped_column(Text)
    channel: Mapped[str] = mapped_column(Text)
    subject: Mapped[str | None] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    # What the fact check found: the facts cited, flags and numbers it could not trace.
    check: Mapped[dict[str, Any]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb")
    )
    edited: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    status: Mapped[str] = mapped_column(Text, server_default=text("'draft'"))
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class SearchTarget(Base):
    """How many jobs a person wants to find and apply to, for the weekly progress."""

    __tablename__ = "search_target"
    __table_args__ = (
        CheckConstraint(
            "found_per_week between 1 and 200", name="ck_search_target_found"
        ),
        CheckConstraint(
            "sent_per_weekday between 1 and 50", name="ck_search_target_sent"
        ),
        CheckConstraint("goal_total between 1 and 1000", name="ck_search_target_goal"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    found_per_week: Mapped[int] = mapped_column(Integer, server_default=text("15"))
    sent_per_weekday: Mapped[int] = mapped_column(Integer, server_default=text("3"))
    goal_total: Mapped[int] = mapped_column(Integer, server_default=text("100"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Guest(Base):
    """What a guest has used. One row per guest; gone when their data is removed."""

    __tablename__ = "guest"
    __table_args__ = (
        CheckConstraint("parses >= 0 and evaluations >= 0", name="ck_guest_counts"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    parses: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    evaluations: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class GuestDay(Base):
    """The shared count of model calls guests started on one day."""

    __tablename__ = "guest_day"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    calls: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class Entitlement(Base):
    """Which plan a person is on. No row means the free plan."""

    __tablename__ = "entitlement"
    __table_args__ = (
        CheckConstraint(
            "plan in ('free', 'starter', 'plus', 'week', 'ke_pro', 'pro')",
            name="ck_entitlement_plan",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    plan: Mapped[str] = mapped_column(Text, server_default=text("'free'"))
    # A paid plan stops at this time; null means it does not stop.
    until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ApplicationDetails(Base):
    """What an application form asks for that a CV does not hold.

    Contact details and the person's own standard answers. Every value is typed by the
    person; none is guessed. One row per person.
    """

    __tablename__ = "application_details"

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    data: Mapped[dict[str, Any]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AutofillEvent(Base):
    """One form the browser extension filled. Holds only the host, never content."""

    __tablename__ = "autofill_event"
    __table_args__ = (
        Index("autofill_event_user_created_idx", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    host: Mapped[str] = mapped_column(Text)
    # Set only for a form filled from the apply queue, where a job counts once.
    job_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("engine.job.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class WhatsappContact(Base):
    """A person's WhatsApp number for job alerts, and whether they agreed to them.

    One row per person. `pending` until they type back the code we sent, then
    `verified`; `stopped` when they opt out (the number is kept so they can turn it
    back on). A number can be verified on one account only.
    """

    __tablename__ = "whatsapp_contact"
    __table_args__ = (
        CheckConstraint(
            "status in ('pending', 'verified', 'stopped')",
            name="whatsapp_contact_status_check",
        ),
        Index(
            "whatsapp_contact_phone_verified_idx",
            "phone",
            unique=True,
            postgresql_where=text("status <> 'pending'"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    phone: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default=text("'pending'"))
    code_hash: Mapped[str | None] = mapped_column(Text)
    code_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    # Codes sent in the current 24 hours, so the number cannot be spammed.
    sends: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    sends_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Matches found after this have not been sent in an alert yet.
    last_digest_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    stopped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class WhatsappMessage(Base):
    """One WhatsApp message sent to a person: the log that alert caps are counted from.

    Holds no message text and no number, only what kind it was and Meta's id for it.
    `kind` is `code` (the confirmation code) or `alert` (a job alert).
    """

    __tablename__ = "whatsapp_message"
    __table_args__ = (
        Index("whatsapp_message_user_created_idx", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    kind: Mapped[str] = mapped_column(Text)
    # Meta's id for the message, for matching delivery reports later.
    wa_message_id: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
