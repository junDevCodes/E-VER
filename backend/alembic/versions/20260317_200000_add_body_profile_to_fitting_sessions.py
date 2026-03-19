"""fitting_sessions에 body_profile_id FK와 CHECK 제약을 추가한다.

Revision ID: a1b2c3d4e5f6
Revises: 3f0d9ca7357f
Create Date: 2026-03-17 20:00:00.000000

"""

from alembic import op
import sqlalchemy as sa

# revision identifiers
revision = "a1b2c3d4e5f6"
down_revision = "3f0d9ca7357f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """body_profile_id 컬럼과 CHECK 제약을 추가한다."""
    op.add_column(
        "fitting_sessions",
        sa.Column("body_profile_id", sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        "fk_fitting_sessions_body_profile_id",
        "fitting_sessions",
        "user_body_profiles",
        ["body_profile_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "idx_fitting_sessions_body_profile_id",
        "fitting_sessions",
        ["body_profile_id"],
    )
    op.create_check_constraint(
        "ck_fitting_sessions_profile_needs_user",
        "fitting_sessions",
        "body_profile_id IS NULL OR user_id IS NOT NULL",
    )


def downgrade() -> None:
    """body_profile_id 컬럼과 관련 제약을 제거한다."""
    op.drop_constraint(
        "ck_fitting_sessions_profile_needs_user",
        "fitting_sessions",
        type_="check",
    )
    op.drop_index(
        "idx_fitting_sessions_body_profile_id",
        table_name="fitting_sessions",
    )
    op.drop_constraint(
        "fk_fitting_sessions_body_profile_id",
        "fitting_sessions",
        type_="foreignkey",
    )
    op.drop_column("fitting_sessions", "body_profile_id")
