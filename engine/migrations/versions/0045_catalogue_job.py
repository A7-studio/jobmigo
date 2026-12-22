"""The shared job catalogue: open jobs read daily from boards and feeds.

Revision ID: 0045
Revises: 0044
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "0045"
down_revision = "0044"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.create_table(
        "catalogue_job",
        sa.Column("url", sa.Text(), primary_key=True),
        sa.Column("origin", sa.Text(), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("company", sa.Text(), nullable=False),
        sa.Column("company_slug", sa.Text()),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("location", sa.Text()),
        sa.Column("remote", sa.Boolean(), nullable=False),
        sa.Column("salary", sa.Text()),
        sa.Column("posted_at", sa.DateTime(timezone=True)),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("markup", sa.Boolean(), nullable=False),
        sa.Column("first_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        schema=SCHEMA,
    )
    op.create_index("catalogue_job_origin", "catalogue_job", ["origin"], schema=SCHEMA)
    op.create_table(
        "catalogue_refresh",
        sa.Column(
            "id",
            UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("read", sa.Integer()),
        sa.Column("failed", sa.Integer()),
        sa.Column("jobs", sa.Integer()),
        sa.Column("removed", sa.Integer()),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("catalogue_refresh", schema=SCHEMA)
    op.drop_index("catalogue_job_origin", table_name="catalogue_job", schema=SCHEMA)
    op.drop_table("catalogue_job", schema=SCHEMA)
