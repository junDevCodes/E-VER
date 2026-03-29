"""Add catalog pipeline artifacts + remove Phase 8.

Additive:
- garments.fit_model_gender nullable column
- garment_generated_artifacts table
- pipeline_jobs CHECK: add catalog_fixed_model_vton

Removal:
- fitting_session_artifacts table (drop)
- fitting_sessions.viewer_token_hash (drop)
- fitting_sessions.retention_expires_at (drop)
"""

revision = "d1e2f3catalog01"
down_revision = "c1d2e3phase08"
branch_labels = None
depends_on = None

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    # ── Additive ──

    # garments.fit_model_gender
    with op.batch_alter_table("garments") as batch_op:
        batch_op.add_column(
            sa.Column("fit_model_gender", sa.String(10), nullable=True)
        )

    # garment_generated_artifacts
    op.create_table(
        "garment_generated_artifacts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "garment_id", sa.Uuid(),
            sa.ForeignKey("garments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "garment_size_id", sa.Uuid(),
            sa.ForeignKey("garment_sizes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "pipeline_job_id", sa.Uuid(),
            sa.ForeignKey("pipeline_jobs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("artifact_type", sa.String(30), nullable=False),
        sa.Column("model_gender", sa.String(10), nullable=False),
        sa.Column("relative_path", sa.Text(), nullable=False),
        sa.Column("media_type", sa.String(100), nullable=False),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.UniqueConstraint(
            "garment_id", "garment_size_id", "artifact_type",
            name="uq_gga_garment_size_type",
        ),
        sa.CheckConstraint(
            "artifact_type IN ('vton_image', 'glb')",
            name="ck_gga_artifact_type",
        ),
    )
    op.create_index("ix_gga_garment_id", "garment_generated_artifacts", ["garment_id"])

    # pipeline_jobs: add catalog_fixed_model_vton to CHECK
    with op.batch_alter_table("pipeline_jobs") as batch_op:
        batch_op.drop_constraint("ck_pipeline_jobs_pipeline_kind", type_="check")
        batch_op.create_check_constraint(
            "ck_pipeline_jobs_pipeline_kind",
            "pipeline_kind IN ('catalog_3d', 'personal_vton', 'catalog_fixed_model_vton')",
        )

    # ── Phase 8 Removal ──

    # Drop fitting_session_artifacts
    op.drop_index("ix_fsa_session_id", table_name="fitting_session_artifacts")
    op.drop_table("fitting_session_artifacts")

    # Drop Phase 8 columns from fitting_sessions
    with op.batch_alter_table("fitting_sessions") as batch_op:
        batch_op.drop_index("ix_fitting_sessions_retention_expires_at")
        batch_op.drop_column("retention_expires_at")
        batch_op.drop_column("viewer_token_hash")


def downgrade() -> None:
    # Restore fitting_sessions Phase 8 columns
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

    # Restore fitting_session_artifacts (minimal)
    op.create_table(
        "fitting_session_artifacts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("fitting_session_id", sa.Uuid(),
                  sa.ForeignKey("fitting_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("artifact_key", sa.String(200), nullable=False),
        sa.Column("artifact_type", sa.String(30), nullable=False),
        sa.Column("stage", sa.String(30), nullable=False),
        sa.Column("relative_path", sa.Text(), nullable=False),
        sa.Column("media_type", sa.String(100), nullable=False),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("size_bytes", sa.Integer(), server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    # Restore pipeline_jobs CHECK
    with op.batch_alter_table("pipeline_jobs") as batch_op:
        batch_op.drop_constraint("ck_pipeline_jobs_pipeline_kind", type_="check")
        batch_op.create_check_constraint(
            "ck_pipeline_jobs_pipeline_kind",
            "pipeline_kind IN ('catalog_3d', 'personal_vton')",
        )

    # Drop new stuff
    op.drop_index("ix_gga_garment_id", table_name="garment_generated_artifacts")
    op.drop_table("garment_generated_artifacts")

    with op.batch_alter_table("garments") as batch_op:
        batch_op.drop_column("fit_model_gender")
