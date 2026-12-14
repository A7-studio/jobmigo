"""Kenya-first search: how near each match is, and a "listed" state to browse.

Revision ID: 0038
Revises: 0037
"""

import sqlalchemy as sa
from alembic import op

revision = "0038"
down_revision = "0037"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.add_column(
        "discovery_match",
        sa.Column(
            "reach", sa.SmallInteger(), nullable=False, server_default=sa.text("3")
        ),
        schema=SCHEMA,
    )
    op.create_check_constraint(
        "ck_discovery_match_reach",
        "discovery_match",
        "reach between 0 and 4",
        schema=SCHEMA,
    )
    op.drop_constraint(
        "ck_discovery_match_state", "discovery_match", schema=SCHEMA, type_="check"
    )
    op.create_check_constraint(
        "ck_discovery_match_state",
        "discovery_match",
        "state in ('new', 'kept', 'skipped', 'filtered', 'listed')",
        schema=SCHEMA,
    )
    op.create_index(
        "discovery_match_user_reach_idx",
        "discovery_match",
        ["user_id", "state", "reach"],
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_index(
        "discovery_match_user_reach_idx", table_name="discovery_match", schema=SCHEMA
    )
    op.execute("delete from engine.discovery_match where state = 'listed'")
    op.drop_constraint(
        "ck_discovery_match_state", "discovery_match", schema=SCHEMA, type_="check"
    )
    op.create_check_constraint(
        "ck_discovery_match_state",
        "discovery_match",
        "state in ('new', 'kept', 'skipped', 'filtered')",
        schema=SCHEMA,
    )
    op.drop_constraint(
        "ck_discovery_match_reach", "discovery_match", schema=SCHEMA, type_="check"
    )
    op.drop_column("discovery_match", "reach", schema=SCHEMA)
