"""user_body_profiles 테이블을 생성한다.

Revision ID: 20260317_180000
Revises: 3f0d9ca7357f
Create Date: 2026-03-17 18:00:00.000000

fitting_sessions.body_profile_id FK가 참조하므로
해당 마이그레이션(a1b2c3d4e5f6)보다 먼저 실행돼야 한다.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "20260317_180000"
down_revision: Union[str, None] = "3f0d9ca7357f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """user_body_profiles 테이블을 생성한다."""
    op.create_table(
        "user_body_profiles",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "profile_name",
            sa.String(100),
            nullable=False,
            server_default="기본 프로필",
        ),
        sa.Column("height_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("weight_kg", sa.Numeric(5, 1), nullable=True),
        sa.Column("shoulder_width_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("chest_circumference_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("waist_circumference_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("hip_circumference_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("arm_length_left_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("arm_length_right_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("inseam_left_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("inseam_right_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("torso_length_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("neck_to_hip_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column(
            "is_default",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            "user_id", "profile_name", name="uq_user_body_profile_name"
        ),
        sa.UniqueConstraint(
            "user_id", "id", name="uq_user_body_profiles_user_id_id"
        ),
        sa.CheckConstraint(
            "weight_kg IS NULL OR weight_kg > 0",
            name="ck_user_body_profiles_weight_positive",
        ),
    )
    op.create_index(
        "idx_user_body_profiles_user_id",
        "user_body_profiles",
        ["user_id"],
    )


def downgrade() -> None:
    """user_body_profiles 테이블을 삭제한다."""
    op.drop_index(
        "idx_user_body_profiles_user_id", table_name="user_body_profiles"
    )
    op.drop_table("user_body_profiles")
