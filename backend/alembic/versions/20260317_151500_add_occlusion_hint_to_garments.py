"""garments에 occlusion_hint를 추가한다.

Revision ID: 20260317_151500
Revises: 3f0d9ca7357f
Create Date: 2026-03-17 15:15:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "20260317_151500"
down_revision: Union[str, None] = "3f0d9ca7357f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """마이그레이션 업그레이드를 실행한다."""
    op.add_column(
        "garments",
        sa.Column("occlusion_hint", sa.String(length=30), nullable=True),
    )
    op.create_check_constraint(
        "ck_garments_occlusion_hint",
        "garments",
        "occlusion_hint IS NULL OR occlusion_hint IN ("
        "'none', 'upper_body', 'hooded_outer', 'headwear', 'accessory'"
        ")",
    )


def downgrade() -> None:
    """마이그레이션 롤백을 실행한다."""
    op.drop_constraint("ck_garments_occlusion_hint", "garments", type_="check")
    op.drop_column("garments", "occlusion_hint")
