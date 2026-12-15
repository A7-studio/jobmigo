"""Found boards belong to a country and a ring; a setting to show jobs abroad.

Revision ID: 0040
Revises: 0039
"""

import sqlalchemy as sa
from alembic import op

revision = "0040"
down_revision = "0039"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.add_column(
        "found_board",
        sa.Column("country", sa.Text(), server_default="", nullable=False),
        schema=SCHEMA,
    )
    op.add_column(
        "board_search",
        sa.Column("country", sa.Text(), server_default="", nullable=False),
        schema=SCHEMA,
    )
    op.add_column(
        "board_search",
        sa.Column("ring", sa.Text(), server_default="remote", nullable=False),
        schema=SCHEMA,
    )
    op.drop_constraint("found_board_pkey", "found_board", schema=SCHEMA)
    op.create_primary_key(
        "found_board_pkey", "found_board", ["board", "words", "country"], schema=SCHEMA
    )
    op.drop_constraint("board_search_pkey", "board_search", schema=SCHEMA)
    op.create_primary_key(
        "board_search_pkey",
        "board_search",
        ["words", "kind", "country", "ring"],
        schema=SCHEMA,
    )
    op.add_column(
        "discovery_setting",
        sa.Column(
            "open_to_relocating", sa.Boolean(), server_default="false", nullable=False
        ),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_column("discovery_setting", "open_to_relocating", schema=SCHEMA)
    # The old keys have no country or ring, so keep one row for each of them.
    op.execute(
        "delete from engine.board_search a using engine.board_search b "
        "where a.ctid < b.ctid and a.words = b.words and a.kind = b.kind"
    )
    op.execute(
        "delete from engine.found_board a using engine.found_board b "
        "where a.ctid < b.ctid and a.board = b.board and a.words = b.words"
    )
    op.drop_constraint("board_search_pkey", "board_search", schema=SCHEMA)
    op.create_primary_key(
        "board_search_pkey", "board_search", ["words", "kind"], schema=SCHEMA
    )
    op.drop_constraint("found_board_pkey", "found_board", schema=SCHEMA)
    op.create_primary_key(
        "found_board_pkey", "found_board", ["board", "words"], schema=SCHEMA
    )
    op.drop_column("board_search", "ring", schema=SCHEMA)
    op.drop_column("board_search", "country", schema=SCHEMA)
    op.drop_column("found_board", "country", schema=SCHEMA)
