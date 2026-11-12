"""Background preparation of a job: fit check, then CV and letter.

Revision ID: 0019
Revises: 0018
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.create_table(
        "preparation",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "job_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("engine.job.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "track_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("engine.track.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status", sa.Text(), nullable=False, server_default="running"),
        sa.Column("step", sa.Text(), nullable=False, server_default="fit"),
        sa.Column("band", sa.Text()),
        sa.Column("code", sa.Text()),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "status in ('running', 'ready', 'needs_decision', 'needs_profile', "
            "'failed')",
            name="ck_preparation_status",
        ),
        sa.CheckConstraint(
            "step in ('fit', 'kit', 'done')", name="ck_preparation_step"
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "preparation_job_uniq", "preparation", ["job_id"], unique=True, schema=SCHEMA
    )
    op.create_index(
        "preparation_user_idx",
        "preparation",
        ["user_id", sa.text("updated_at desc")],
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("preparation", schema=SCHEMA)
