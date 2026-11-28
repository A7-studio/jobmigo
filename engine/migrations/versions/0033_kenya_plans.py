"""Three Kenya plans.

Revision ID: 0033
Revises: 0032
"""

from alembic import op

revision = "0033"
down_revision = "0032"
branch_labels = None
depends_on = None

SCHEMA = "engine"
NAME = "ck_entitlement_plan"


def upgrade() -> None:
    op.drop_constraint(NAME, "entitlement", schema=SCHEMA)
    op.create_check_constraint(
        NAME,
        "entitlement",
        "plan in ('free', 'starter', 'plus', 'week', 'ke_pro', 'pro')",
        schema=SCHEMA,
    )


def downgrade() -> None:
    # The older code has no Kenya plans: their passes become the 7-day plan.
    op.execute(
        "update engine.entitlement set plan = 'week' "
        "where plan in ('starter', 'plus', 'ke_pro')"
    )
    op.drop_constraint(NAME, "entitlement", schema=SCHEMA)
    op.create_check_constraint(
        NAME, "entitlement", "plan in ('free', 'week', 'pro')", schema=SCHEMA
    )
