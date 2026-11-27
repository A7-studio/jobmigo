"""Title research: the postings a person picks for a track, and what they show.

Revision ID: 0032
Revises: 0031
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0032"
down_revision = "0031"
branch_labels = None
depends_on = None

SCHEMA = "engine"
BEFORE = ("parse", "screen", "evaluate", "tailor", "reach_check", "outreach")
AFTER = (*BEFORE, "research")


def _uuid(name: str, *args: object, **kwargs: object) -> sa.Column:
    return sa.Column(name, postgresql.UUID(as_uuid=True), *args, **kwargs)


def _owned(name: str, table: str) -> sa.Column:
    return _uuid(
        name,
        sa.ForeignKey(f"{SCHEMA}.{table}.id", ondelete="CASCADE"),
        nullable=False,
    )


def _id() -> sa.Column:
    return _uuid("id", primary_key=True, server_default=sa.text("gen_random_uuid()"))


def _time(name: str) -> sa.Column:
    return sa.Column(
        name, sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
    )


def _workflows(values: tuple[str, ...]) -> None:
    op.drop_constraint("ck_usage_event_workflow", "usage_event", schema=SCHEMA)
    op.create_check_constraint(
        "ck_usage_event_workflow",
        "usage_event",
        "workflow in ({})".format(", ".join(f"'{v}'" for v in values)),
        schema=SCHEMA,
    )


def upgrade() -> None:
    op.create_table(
        "title_pick",
        _id(),
        _uuid("user_id", nullable=False),
        _owned("track_id", "track"),
        _owned("job_id", "job"),
        _time("created_at"),
        schema=SCHEMA,
    )
    op.create_index(
        "title_pick_track_job_uniq",
        "title_pick",
        ["track_id", "job_id"],
        unique=True,
        schema=SCHEMA,
    )
    op.create_index("title_pick_user_idx", "title_pick", ["user_id"], schema=SCHEMA)
    op.create_table(
        "title_research",
        _id(),
        _uuid("user_id", nullable=False),
        _owned("track_id", "track"),
        sa.Column("status", sa.Text(), nullable=False, server_default="running"),
        sa.Column("code", sa.Text()),
        # What the result was made from, to say when it is out of date.
        sa.Column("input_key", sa.Text()),
        sa.Column("result", postgresql.JSONB()),
        _time("updated_at"),
        sa.CheckConstraint(
            "status in ('running', 'ready', 'failed')", name="ck_title_research_status"
        ),
        schema=SCHEMA,
    )
    op.create_index(
        "title_research_track_uniq",
        "title_research",
        ["track_id"],
        unique=True,
        schema=SCHEMA,
    )
    op.create_index(
        "title_research_user_idx", "title_research", ["user_id"], schema=SCHEMA
    )
    _workflows(AFTER)


def downgrade() -> None:
    # The ledger rows of this work would break the older rule.
    op.execute("delete from engine.usage_event where workflow = 'research'")
    _workflows(BEFORE)
    op.drop_table("title_research", schema=SCHEMA)
    op.drop_table("title_pick", schema=SCHEMA)
