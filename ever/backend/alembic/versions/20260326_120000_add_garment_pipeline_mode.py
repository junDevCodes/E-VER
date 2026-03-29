"""add garments.pipeline_mode column

Revision ID: 20260326_120000
Revises: 20260324_120000
Create Date: 2026-03-26 12:00:00

"""
from alembic import op
import sqlalchemy as sa


revision = "20260326_120000"
down_revision = "20260324_120000"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. pipeline_mode 컬럼 추가 (기본값 legacy_split)
    op.add_column(
        "garments",
        sa.Column(
            "pipeline_mode",
            sa.String(32),
            nullable=False,
            server_default="legacy_split",
        ),
    )

    # 2. 기존 레코드 명시 backfill (server_default로 충분하지만 안전장치)
    op.execute(
        "UPDATE garments SET pipeline_mode = 'legacy_split' WHERE pipeline_mode IS NULL"
    )

    # 3. CHECK constraint 추가
    op.create_check_constraint(
        "ck_garments_pipeline_mode",
        "garments",
        "pipeline_mode IN ('legacy_split', 'fullbody_uppermask')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_garments_pipeline_mode", "garments", type_="check")
    op.drop_column("garments", "pipeline_mode")
