"""Remember when each person's last WhatsApp job alert covered up to.

Revision ID: 0031
Revises: 0030
"""

import sqlalchemy as sa
from alembic import op

revision = "0031"
down_revision = "0030"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "whatsapp_contact",
        sa.Column("last_digest_at", sa.DateTime(timezone=True)),
        schema="engine",
    )


def downgrade() -> None:
    op.drop_column("whatsapp_contact", "last_digest_at", schema="engine")
