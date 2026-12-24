"""Public job pages: a short stable key per catalogue job, and closed jobs kept a while.

Revision ID: 0046
Revises: 0045
"""

import sqlalchemy as sa
from alembic import op

revision = "0046"
down_revision = "0045"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.add_column("catalogue_job", sa.Column("key", sa.Text()), schema=SCHEMA)
    op.add_column(
        "catalogue_job",
        sa.Column("closed_at", sa.DateTime(timezone=True)),
        schema=SCHEMA,
    )
    # The key is the start of the url's MD5, as the refresh computes it.
    op.execute("update engine.catalogue_job set key = substr(md5(url), 1, 12)")
    op.alter_column("catalogue_job", "key", nullable=False, schema=SCHEMA)
    op.create_index(
        "catalogue_job_key", "catalogue_job", ["key"], unique=True, schema=SCHEMA
    )


def downgrade() -> None:
    op.drop_index("catalogue_job_key", table_name="catalogue_job", schema=SCHEMA)
    op.drop_column("catalogue_job", "closed_at", schema=SCHEMA)
    op.drop_column("catalogue_job", "key", schema=SCHEMA)
