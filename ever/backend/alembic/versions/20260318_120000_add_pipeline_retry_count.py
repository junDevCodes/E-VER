"""garments에 pipeline_retry_count 컬럼을 추가한다.

Revision ID: 20260318_120000
Revises: 20260317_151500
Create Date: 2026-03-18 12:00:00.000000

서버 재시작 시 실패한 파이프라인의 재시도 횟수를 추적한다.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "20260318_120000"
down_revision: Union[str, None] = "20260317_151500"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """pipeline_retry_count 컬럼을 추가한다."""
    op.add_column(
        "garments",
        sa.Column(
            "pipeline_retry_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )


def downgrade() -> None:
    """pipeline_retry_count 컬럼을 제거한다."""
    op.drop_column("garments", "pipeline_retry_count")
