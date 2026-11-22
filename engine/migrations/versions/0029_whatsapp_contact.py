"""WhatsApp numbers for job alerts, with the person's opt-in.

Revision ID: 0029
Revises: 0028
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None

SCHEMA = "engine"


def _time(name: str, *, default: bool = False) -> sa.Column[object]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=not default,
        server_default=sa.func.now() if default else None,
    )


def upgrade() -> None:
    op.create_table(
        "whatsapp_contact",
        sa.Column("user_id", UUID(as_uuid=True), primary_key=True),
        sa.Column("phone", sa.Text, nullable=False),
        sa.Column("status", sa.Text, nullable=False, server_default="pending"),
        sa.Column("code_hash", sa.Text),
        _time("code_expires_at"),
        sa.Column("attempts", sa.Integer, nullable=False, server_default="0"),
        sa.Column("sends", sa.Integer, nullable=False, server_default="0"),
        _time("sends_since"),
        _time("last_sent_at"),
        _time("verified_at"),
        _time("stopped_at"),
        _time("created_at", default=True),
        _time("updated_at", default=True),
        sa.CheckConstraint(
            "status in ('pending', 'verified', 'stopped')",
            name="whatsapp_contact_status_check",
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "whatsapp_contact_phone_verified_idx",
        "whatsapp_contact",
        ["phone"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("status <> 'pending'"),
    )


def downgrade() -> None:
    op.drop_table("whatsapp_contact", schema=SCHEMA)
