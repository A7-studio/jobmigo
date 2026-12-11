"""Search playbook: job priority, two more outcomes and message kinds, targets.

Revision ID: 0037
Revises: 0036
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0037"
down_revision = "0036"
branch_labels = None
depends_on = None

SCHEMA = "engine"
OLD_OUTCOMES = "('no_response', 'rejected', 'interview', 'offer')"
NEW_OUTCOMES = (
    "('no_response', 'rejected', 'interview', 'offer', 'not_now', 'referred')"
)
OLD_KINDS = "('intro', 'referral', 'follow_up')"
NEW_KINDS = "('intro', 'referral', 'follow_up', 'check_back', 'feedback')"


def upgrade() -> None:
    op.add_column(
        "job", sa.Column("priority", sa.SmallInteger(), nullable=True), schema=SCHEMA
    )
    op.create_check_constraint(
        "ck_job_priority",
        "job",
        "priority is null or priority between 1 and 3",
        schema=SCHEMA,
    )
    op.drop_constraint("ck_job_outcome", "job", schema=SCHEMA, type_="check")
    op.create_check_constraint(
        "ck_job_outcome",
        "job",
        f"outcome is null or outcome in {NEW_OUTCOMES}",
        schema=SCHEMA,
    )
    op.drop_constraint("ck_outreach_kind", "outreach", schema=SCHEMA, type_="check")
    op.create_check_constraint(
        "ck_outreach_kind", "outreach", f"kind in {NEW_KINDS}", schema=SCHEMA
    )
    op.create_table(
        "search_target",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("found_per_week", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("sent_per_weekday", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("goal_total", sa.Integer(), nullable=False, server_default="100"),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "found_per_week between 1 and 200", name="ck_search_target_found"
        ),
        sa.CheckConstraint(
            "sent_per_weekday between 1 and 50", name="ck_search_target_sent"
        ),
        sa.CheckConstraint(
            "goal_total between 1 and 1000", name="ck_search_target_goal"
        ),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("search_target", schema=SCHEMA)
    # Rows that use the new words cannot satisfy the old rules, so they are cleared.
    op.execute(
        sa.text(
            "update engine.outreach set kind = 'follow_up' "
            "where kind in ('check_back', 'feedback')"
        )
    )
    op.drop_constraint("ck_outreach_kind", "outreach", schema=SCHEMA, type_="check")
    op.create_check_constraint(
        "ck_outreach_kind", "outreach", f"kind in {OLD_KINDS}", schema=SCHEMA
    )
    op.execute(
        sa.text(
            "update engine.job set outcome = null "
            "where outcome in ('not_now', 'referred')"
        )
    )
    op.drop_constraint("ck_job_outcome", "job", schema=SCHEMA, type_="check")
    op.create_check_constraint(
        "ck_job_outcome",
        "job",
        f"outcome is null or outcome in {OLD_OUTCOMES}",
        schema=SCHEMA,
    )
    op.drop_constraint("ck_job_priority", "job", schema=SCHEMA, type_="check")
    op.drop_column("job", "priority", schema=SCHEMA)
