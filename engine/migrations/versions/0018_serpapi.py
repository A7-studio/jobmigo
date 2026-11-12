"""SerpApi as a source, and a monthly count of paid searches.

Revision ID: 0018
Revises: 0017
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None

SCHEMA = "engine"
NAME = "ck_discovery_sources"
OLD = "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas']"
NEW = "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi']"


def upgrade() -> None:
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", NEW, schema=SCHEMA)
    op.create_table(
        "source_call",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("month", sa.Text(), nullable=False),
        sa.Column("calls", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.PrimaryKeyConstraint("user_id", "source", "month"),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("source_call", schema=SCHEMA)
    op.execute(
        "update engine.discovery_setting set sources = array_remove(sources, 'serpapi')"
    )
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", OLD, schema=SCHEMA)
