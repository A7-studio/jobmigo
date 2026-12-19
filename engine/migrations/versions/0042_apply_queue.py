"""The apply queue: where a job's application form is, and one autofill per job.

Revision ID: 0042
Revises: 0041
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "0042"
down_revision = "0041"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.add_column("job", sa.Column("apply_url_key", sa.Text()), schema=SCHEMA)
    op.create_index(
        "job_user_apply_url_uniq",
        "job",
        ["user_id", "apply_url_key"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("apply_url_key is not null"),
    )
    op.add_column(
        "autofill_event",
        sa.Column(
            "job_id",
            UUID(as_uuid=True),
            sa.ForeignKey(f"{SCHEMA}.job.id", ondelete="SET NULL"),
        ),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_column("autofill_event", "job_id", schema=SCHEMA)
    op.drop_index("job_user_apply_url_uniq", table_name="job", schema=SCHEMA)
    op.drop_column("job", "apply_url_key", schema=SCHEMA)
