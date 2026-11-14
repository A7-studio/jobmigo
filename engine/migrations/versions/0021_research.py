"""Contacts and company briefs for a job.

Revision ID: 0021
Revises: 0020
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def _id() -> sa.Column[object]:
    return sa.Column(
        "id",
        postgresql.UUID(as_uuid=True),
        primary_key=True,
        server_default=sa.text("gen_random_uuid()"),
    )


def _job() -> sa.Column[object]:
    return sa.Column(
        "job_id",
        postgresql.UUID(as_uuid=True),
        sa.ForeignKey("engine.job.id", ondelete="CASCADE"),
        nullable=False,
    )


def upgrade() -> None:
    op.create_table(
        "contact",
        _id(),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        _job(),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("role", sa.Text()),
        sa.Column("email", sa.Text()),
        sa.Column("email_confidence", sa.Integer()),
        sa.Column("link", sa.Text()),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("source_url", sa.Text()),
        sa.Column(
            "confirmed", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("source in ('manual', 'hunter')", name="ck_contact_source"),
        sa.CheckConstraint(
            "email_confidence is null or email_confidence between 0 and 100",
            name="ck_contact_confidence",
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "contact_user_job_idx", "contact", ["user_id", "job_id"], schema=SCHEMA
    )
    op.create_index(
        "contact_job_name_uniq",
        "contact",
        ["job_id", sa.text("lower(name)")],
        unique=True,
        schema=SCHEMA,
    )
    op.create_table(
        "company_brief",
        _id(),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        _job(),
        sa.Column("brief", postgresql.JSONB(), nullable=False),
        sa.Column("prompt_version", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "company_brief_job_uniq",
        "company_brief",
        ["job_id"],
        unique=True,
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("company_brief", schema=SCHEMA)
    op.drop_table("contact", schema=SCHEMA)
