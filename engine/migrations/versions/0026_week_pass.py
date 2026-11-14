"""A seven-day pass as a plan.

Revision ID: 0026
Revises: 0025
"""

from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None

SCHEMA = "engine"
NAME = "ck_entitlement_plan"


def upgrade() -> None:
    op.drop_constraint(NAME, "entitlement", schema=SCHEMA, type_="check")
    op.create_check_constraint(
        NAME, "entitlement", "plan in ('free', 'week', 'pro')", schema=SCHEMA
    )


def downgrade() -> None:
    op.execute("update engine.entitlement set plan = 'pro' where plan = 'week'")
    op.drop_constraint(NAME, "entitlement", schema=SCHEMA, type_="check")
    op.create_check_constraint(
        NAME, "entitlement", "plan in ('free', 'pro')", schema=SCHEMA
    )
