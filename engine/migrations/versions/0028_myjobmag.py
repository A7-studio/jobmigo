"""MyJobMag as a source, and ReliefWeb allowed in the saved list.

Revision ID: 0028
Revises: 0027
"""

from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None

SCHEMA = "engine"
NAME = "ck_discovery_sources"
OLD = (
    "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi', "
    "'jobgether']"
)
NEW = (
    "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi', "
    "'jobgether', 'reliefweb', 'myjobmag']"
)


def upgrade() -> None:
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", NEW, schema=SCHEMA)


def downgrade() -> None:
    op.execute(
        "update engine.discovery_setting set sources = "
        "array_remove(array_remove(sources, 'myjobmag'), 'reliefweb')"
    )
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", OLD, schema=SCHEMA)
