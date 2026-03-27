"""Add fitting_session_artifacts table and Phase 8 columns.

- Create fitting_session_artifacts table (personal pipeline outputs)
- Add viewer_token_hash, retention_expires_at to fitting_sessions
- Additive only — no existing columns/tables modified or dropped
"""

revision = "c1d2e3phase08"
down_revision = "b1c2d3pipeline01"
branch_labels = None
depends_on = None

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    # fitting_sessions에 Phase 8 컬럼 추가 (nullable, 기존 row는 NULL)
    with op.batch_alter_table("fitting_sessions") as batch_op:
        batch_op.add_column(
            sa.Column("viewer_token_hash", sa.String(64), nullable=True)
        )
        batch_op.add_column(
            sa.Column("retention_expires_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_index(
            "ix_fitting_sessions_retention_expires_at",
            ["retention_expires_at"],
        )

    # fitting_session_artifacts 테이블 생성
    op.create_table(
        "fitting_session_artifacts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "fitting_session_id", sa.Uuid(),
            sa.ForeignKey("fitting_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "garment_size_id", sa.Uuid(),
            sa.ForeignKey("garment_sizes.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("artifact_key", sa.String(200), nullable=False),
        sa.Column("artifact_type", sa.String(30), nullable=False),
        sa.Column("stage", sa.String(30), nullable=False),
        sa.Column("relative_path", sa.Text(), nullable=False),
        sa.Column("media_type", sa.String(100), nullable=False),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True),
            nullable=False, server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            "fitting_session_id", "artifact_key",
            name="uq_fsa_session_key",
        ),
        sa.CheckConstraint(
            "artifact_type IN ('input_photo', 'vton_image', 'glb')",
            name="ck_fsa_artifact_type",
        ),
        sa.CheckConstraint(
            "stage IN ('input', 'vton', 'trellis', 'unirig', 'masking', 'final')",
            name="ck_fsa_stage",
        ),
    )

    op.create_index(
        "ix_fsa_session_id",
        "fitting_session_artifacts",
        ["fitting_session_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_fsa_session_id", table_name="fitting_session_artifacts")
    op.drop_table("fitting_session_artifacts")

    with op.batch_alter_table("fitting_sessions") as batch_op:
        batch_op.drop_index("ix_fitting_sessions_retention_expires_at")
        batch_op.drop_column("retention_expires_at")
        batch_op.drop_column("viewer_token_hash")
