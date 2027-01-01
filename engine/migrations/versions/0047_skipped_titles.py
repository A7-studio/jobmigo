"""Close job titles a person switched off for their search.

Revision ID: 0047
Revises: 0046
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0047"
down_revision = "0046"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.add_column(
        "discovery_setting",
        sa.Column(
            "skipped_titles",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::text[]"),
        ),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_column("discovery_setting", "skipped_titles", schema=SCHEMA)
