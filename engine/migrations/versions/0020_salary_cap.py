"""Raise the salary floor limit: 10 million a year is too low for some currencies.

Revision ID: 0020
Revises: 0019
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

NAME = "ck_track_salary_floor"
OLD = "salary_floor is null or (salary_floor >= 0 and salary_floor <= 10000000)"
NEW = "salary_floor is null or (salary_floor >= 0 and salary_floor <= 2000000000)"


def upgrade() -> None:
    op.drop_constraint(NAME, "track", schema="engine", type_="check")
    op.create_check_constraint(NAME, "track", NEW, schema="engine")


def downgrade() -> None:
    op.execute(
        "update engine.track set salary_floor = 10000000 where salary_floor > 10000000"
    )
    op.drop_constraint(NAME, "track", schema="engine", type_="check")
    op.create_check_constraint(NAME, "track", OLD, schema="engine")
