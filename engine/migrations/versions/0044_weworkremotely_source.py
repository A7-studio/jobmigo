"""Allow We Work Remotely in the saved source list.

Revision ID: 0044
Revises: 0043
"""

from alembic import op

revision = "0044"
down_revision = "0043"
branch_labels = None
depends_on = None

SCHEMA = "engine"
NAME = "ck_discovery_sources"
OLD = (
    "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi', "
    "'jobgether', 'reliefweb', 'myjobmag', 'careerpoint']"
)
NEW = (
    "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi', "
    "'jobgether', 'reliefweb', 'myjobmag', 'careerpoint', 'weworkremotely']"
)


def upgrade() -> None:
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", NEW, schema=SCHEMA)


def downgrade() -> None:
    op.execute(
        "update engine.discovery_setting set sources = "
        "array_remove(sources, 'weworkremotely')"
    )
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", OLD, schema=SCHEMA)
