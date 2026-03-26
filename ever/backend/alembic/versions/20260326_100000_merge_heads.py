"""분기된 Alembic head를 병합한다.

Revision ID: 20260326_100000
Revises: 20260323_100000, 20260324_120000
Create Date: 2026-03-26 10:00:00.000000
"""

from typing import Sequence, Union


revision: str = "20260326_100000"
down_revision: Union[str, Sequence[str], None] = (
    "20260323_100000",
    "20260324_120000",
)
branch_labels = None
depends_on = None


def upgrade() -> None:
    """스키마 변경 없이 헤드만 병합한다."""


def downgrade() -> None:
    """병합 리비전 롤백 시 별도 작업은 없다."""
