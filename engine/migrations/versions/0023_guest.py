"""What guests may use, and a shared daily ceiling on their model calls.

Revision ID: 0023
Revises: 0022
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.create_table(
        "guest",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("parses", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column(
            "evaluations", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.CheckConstraint("parses >= 0 and evaluations >= 0", name="ck_guest_counts"),
        schema=SCHEMA,
    )
    op.create_table(
        "guest_day",
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("calls", sa.Integer(), nullable=False, server_default=sa.text("0")),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("guest_day", schema=SCHEMA)
    op.drop_table("guest", schema=SCHEMA)
