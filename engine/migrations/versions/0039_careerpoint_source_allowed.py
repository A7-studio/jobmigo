"""Allow Career Point Kenya in the saved source list.

0038 added the source to the app but not to the database check, so saving the
search settings with it ticked failed.

Revision ID: 0039
Revises: 0038
"""

from alembic import op

revision = "0039"
down_revision = "0038"
branch_labels = None
depends_on = None

SCHEMA = "engine"
NAME = "ck_discovery_sources"
OLD = (
    "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi', "
    "'jobgether', 'reliefweb', 'myjobmag']"
)
NEW = (
    "sources <@ array['remotive', 'remoteok', 'jobicy', 'himalayas', 'serpapi', "
    "'jobgether', 'reliefweb', 'myjobmag', 'careerpoint']"
)


def upgrade() -> None:
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", NEW, schema=SCHEMA)


def downgrade() -> None:
    op.execute(
        "update engine.discovery_setting set sources = "
        "array_remove(sources, 'careerpoint')"
    )
    op.drop_constraint(NAME, "discovery_setting", schema=SCHEMA, type_="check")
    op.create_check_constraint(NAME, "discovery_setting", OLD, schema=SCHEMA)
