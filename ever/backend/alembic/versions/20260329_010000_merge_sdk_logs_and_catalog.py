"""Merge sdk_request_logs branch with catalog pipeline branch.

Fixes dual-head: 20260327_100000 (sdk_request_logs) was branched
from 20260324_120000 but never merged into the main chain.
"""

revision = "e1f2g3merge01"
down_revision = ("d1e2f3catalog01", "20260327_100000")
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
