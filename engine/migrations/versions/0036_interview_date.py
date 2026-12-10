"""The day a job's interview happened.

Revision ID: 0036
Revises: 0035
"""

import sqlalchemy as sa
from alembic import op

revision = "0036"
down_revision = "0035"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.add_column(
        "job", sa.Column("interviewed_on", sa.Date(), nullable=True), schema=SCHEMA
    )


def downgrade() -> None:
    op.drop_column("job", "interviewed_on", schema=SCHEMA)
