"""sdk_configs 테이블 생성 및 fitting_sessions에 sdk_config_id FK 추가.

Revision ID: 20260322_110000
Revises: 20260322_100000
Create Date: 2026-03-22 11:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20260322_110000"
down_revision: Union[str, None] = "20260322_100000"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sdk_configs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "brand_id",
            sa.Uuid(),
            sa.ForeignKey("brands.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("api_key_hash", sa.String(255), unique=True, nullable=False),
        sa.Column("api_key_prefix", sa.String(16), nullable=False),
        sa.Column("client_name", sa.String(200), nullable=False),
        sa.Column(
            "permissions",
            sa.Text(),
            nullable=False,
            server_default='["fit_evaluation", "body_measurement"]',
        ),
        sa.Column(
            "rate_limit", sa.Integer(), nullable=False, server_default="1000"
        ),
        sa.Column(
            "allowed_origins",
            sa.Text(),
            nullable=False,
            server_default='["*"]',
        ),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default="true"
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
        sa.CheckConstraint(
            "rate_limit > 0", name="ck_sdk_configs_rate_limit_positive"
        ),
    )
    op.create_index("idx_sdk_configs_brand_id", "sdk_configs", ["brand_id"])

    op.add_column(
        "fitting_sessions",
        sa.Column(
            "sdk_config_id",
            sa.Uuid(),
            sa.ForeignKey("sdk_configs.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "idx_fitting_sessions_sdk_config_id",
        "fitting_sessions",
        ["sdk_config_id"],
    )


def downgrade() -> None:
    op.drop_index("idx_fitting_sessions_sdk_config_id", "fitting_sessions")
    op.drop_column("fitting_sessions", "sdk_config_id")
    op.drop_index("idx_sdk_configs_brand_id", "sdk_configs")
    op.drop_table("sdk_configs")
