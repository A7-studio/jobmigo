"""Which plan a person is on.

Revision ID: 0024
Revises: 0023
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "entitlement",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("plan", sa.Text(), nullable=False, server_default="free"),
        sa.Column("until", sa.DateTime(timezone=True)),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("plan in ('free', 'pro')", name="ck_entitlement_plan"),
        schema="engine",
    )


def downgrade() -> None:
    op.drop_table("entitlement", schema="engine")
