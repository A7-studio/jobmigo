"""Jobgether as a source.

Revision ID: 0025
Revises: 0024
"""

from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None

SCHEMA = "engine"
NAME = "ck_discovery_sources"
OLD = "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi']"
NEW = (
    "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi', "
    "'jobgether']"
)


def upgrade() -> None:
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", NEW, schema=SCHEMA)


def downgrade() -> None:
    op.execute(
        "update engine.discovery_setting "
        "set sources = array_remove(sources, 'jobgether')"
    )
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", OLD, schema=SCHEMA)
