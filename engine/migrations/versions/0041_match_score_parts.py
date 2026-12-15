"""What a match's score is made of, so the person can see it.

Revision ID: 0041
Revises: 0040
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0041"
down_revision = "0040"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.add_column(
        "discovery_match",
        sa.Column(
            "parts", JSONB(), server_default=sa.text("'{}'::jsonb"), nullable=False
        ),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_column("discovery_match", "parts", schema=SCHEMA)
