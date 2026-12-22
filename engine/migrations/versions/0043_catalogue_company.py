"""Companies for the shared job catalogue, and the job board each one uses.

Revision ID: 0043
Revises: 0042
"""

import sqlalchemy as sa
from alembic import op

revision = "0043"
down_revision = "0042"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def upgrade() -> None:
    op.create_table(
        "catalogue_company",
        sa.Column("slug", sa.Text(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("website", sa.Text()),
        sa.Column("careers_url", sa.Text()),
        sa.Column("region", sa.Text()),
        sa.Column("remote_policy", sa.Text()),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("board", sa.Text()),
        sa.Column("open_jobs", sa.Integer()),
        sa.Column("problem", sa.Text()),
        sa.Column("checked_at", sa.DateTime(timezone=True)),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "source in ('remoteintech', 'found')", name="ck_catalogue_company_source"
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "catalogue_company_board",
        "catalogue_company",
        ["board"],
        schema=SCHEMA,
        postgresql_where=sa.text("board is not null"),
    )


def downgrade() -> None:
    op.drop_index(
        "catalogue_company_board", table_name="catalogue_company", schema=SCHEMA
    )
    op.drop_table("catalogue_company", schema=SCHEMA)
