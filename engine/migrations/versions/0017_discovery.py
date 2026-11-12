"""Automated job discovery: settings, runs and the matches found.

Revision ID: 0017
Revises: 0016
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

SCHEMA = "engine"
EMPTY = sa.text("'{}'::text[]")


def _id() -> sa.Column[object]:
    return sa.Column(
        "id",
        postgresql.UUID(as_uuid=True),
        primary_key=True,
        server_default=sa.text("gen_random_uuid()"),
    )


def upgrade() -> None:
    op.create_table(
        "discovery_setting",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "run_hour", sa.Integer(), nullable=False, server_default=sa.text("7")
        ),
        sa.Column(
            "timezone", sa.Text(), nullable=False, server_default="Africa/Nairobi"
        ),
        sa.Column(
            "sources",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default=sa.text(
                "array['remotive', 'remoteok', 'jobicy', 'himalayas']"
            ),
        ),
        sa.Column(
            "boards", postgresql.ARRAY(sa.Text()), nullable=False, server_default=EMPTY
        ),
        sa.Column(
            "extra_terms",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default=EMPTY,
        ),
        sa.Column(
            "max_age_days", sa.Integer(), nullable=False, server_default=sa.text("14")
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("run_hour between 0 and 23", name="ck_discovery_run_hour"),
        sa.CheckConstraint(
            "max_age_days between 1 and 60", name="ck_discovery_max_age"
        ),
        sa.CheckConstraint(
            "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas']",
            name="ck_discovery_sources",
        ),
        schema=SCHEMA,
    )
    op.create_table(
        "discovery_run",
        _id(),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("trigger", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="running"),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("fetched", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("added", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column(
            "filtered", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.Column(
            "problems",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default=EMPTY,
        ),
        sa.CheckConstraint(
            "status in ('running', 'done', 'failed')", name="ck_discovery_run_status"
        ),
        sa.CheckConstraint(
            "trigger in ('schedule', 'manual')", name="ck_discovery_run_trigger"
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "discovery_run_user_idx",
        "discovery_run",
        ["user_id", sa.text("started_at desc")],
        schema=SCHEMA,
    )
    op.create_table(
        "discovery_match",
        _id(),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "track_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("engine.track.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "run_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("engine.discovery_run.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "job_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("engine.job.id", ondelete="SET NULL"),
        ),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("dedupe_key", sa.Text(), nullable=False),
        sa.Column("company", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("location", sa.Text()),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("salary", sa.Text()),
        sa.Column("posted_at", sa.DateTime(timezone=True)),
        sa.Column("state", sa.Text(), nullable=False, server_default="new"),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column(
            "reasons", postgresql.ARRAY(sa.Text()), nullable=False, server_default=EMPTY
        ),
        sa.Column("filter_reason", sa.Text()),
        sa.Column(
            "found_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "state in ('new', 'kept', 'skipped', 'filtered')",
            name="ck_discovery_match_state",
        ),
        sa.CheckConstraint("score between 0 and 100", name="ck_discovery_match_score"),
        schema=SCHEMA,
    )
    op.create_index(
        "discovery_match_user_dedupe_uniq",
        "discovery_match",
        ["user_id", "dedupe_key"],
        unique=True,
        schema=SCHEMA,
    )
    op.create_index(
        "discovery_match_user_state_idx",
        "discovery_match",
        ["user_id", "state", sa.text("score desc")],
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("discovery_match", schema=SCHEMA)
    op.drop_table("discovery_run", schema=SCHEMA)
    op.drop_table("discovery_setting", schema=SCHEMA)
