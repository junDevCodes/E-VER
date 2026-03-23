"""garment_sizes 테이블에 thigh_cm, hem_cm 컬럼을 추가한다.

ERD v3.5 반영: 하의/아우터용 허벅지(thigh_cm), 밑단(hem_cm) 실측 치수 추가.

Revision ID: 20260322_100000
Revises: 20260320_100000
Create Date: 2026-03-22 10:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20260322_100000"
down_revision: Union[str, None] = "20260320_100000"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """garment_sizes에 thigh_cm, hem_cm 컬럼을 추가한다."""
    op.add_column(
        "garment_sizes",
        sa.Column("thigh_cm", sa.Numeric(5, 1), nullable=True),
    )
    op.add_column(
        "garment_sizes",
        sa.Column("hem_cm", sa.Numeric(5, 1), nullable=True),
    )


def downgrade() -> None:
    """thigh_cm, hem_cm 컬럼을 제거한다."""
    op.drop_column("garment_sizes", "hem_cm")
    op.drop_column("garment_sizes", "thigh_cm")
