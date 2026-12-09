"""When someone replied: to a job application and to a sent message.

Revision ID: 0035
Revises: 0034
"""

import sqlalchemy as sa
from alembic import op

revision = "0035"
down_revision = "0034"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    for table in ("job", "outreach"):
        op.add_column(
            table,
            sa.Column("replied_at", sa.DateTime(timezone=True), nullable=True),
            schema=SCHEMA,
        )
    # An interview, an offer or a rejection means someone answered.
    op.execute(
        "update engine.job set replied_at = updated_at "
        "where outcome in ('interview', 'offer', 'rejected')"
    )
    op.create_check_constraint(
        "ck_outreach_replied_sent",
        "outreach",
        "replied_at is null or status = 'sent'",
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_outreach_replied_sent", "outreach", type_="check", schema=SCHEMA
    )
    for table in ("outreach", "job"):
        op.drop_column(table, "replied_at", schema=SCHEMA)
