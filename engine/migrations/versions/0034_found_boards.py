"""Company boards found by site-limited searches.

Revision ID: 0034
Revises: 0033
"""

import sqlalchemy as sa
from alembic import op

revision = "0034"
down_revision = "0033"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    for name, first, second, when in (
        ("found_board", "board", "words", "found_at"),
        ("board_search", "words", "kind", "searched_at"),
    ):
        op.create_table(
            name,
            sa.Column(first, sa.Text(), nullable=False),
            sa.Column(second, sa.Text(), nullable=False),
            sa.Column(
                when,
                sa.DateTime(timezone=True),
                server_default=sa.func.now(),
                nullable=False,
            ),
            sa.PrimaryKeyConstraint(first, second, name=f"{name}_pkey"),
            schema=SCHEMA,
        )


def downgrade() -> None:
    op.drop_table("board_search", schema=SCHEMA)
    op.drop_table("found_board", schema=SCHEMA)
