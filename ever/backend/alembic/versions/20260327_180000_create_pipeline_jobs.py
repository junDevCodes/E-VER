"""Create pipeline_jobs table for internal stage tracking.

Tracks per-stage status (vton/trellis/unirig/masking) for both
garment catalog and personal VTON pipelines, without modifying
existing garments.asset_status.
"""

revision = "b1c2d3pipeline01"
down_revision = "a1b2c3remove01"
branch_labels = None
depends_on = None

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    op.create_table(
        "pipeline_jobs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_type", sa.String(30), nullable=False),
        sa.Column("subject_id", sa.Uuid(), nullable=False),
        sa.Column("pipeline_kind", sa.String(30), nullable=False),
        sa.Column("public_status", sa.String(30), nullable=False, server_default="pending"),
        sa.Column("current_stage", sa.String(30), nullable=False, server_default="trellis"),
        sa.Column("current_stage_status", sa.String(30), nullable=False, server_default="pending"),
        sa.Column("external_task_id", sa.String(200), nullable=True),
        sa.Column("external_service_instance_id", sa.String(200), nullable=True),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("input_manifest", sa.JSON(), nullable=True),
        sa.Column("output_manifest", sa.JSON(), nullable=True),
        sa.Column("error_detail", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "subject_type IN ('garment', 'fitting_session')",
            name="ck_pipeline_jobs_subject_type",
        ),
        sa.CheckConstraint(
            "pipeline_kind IN ('catalog_3d', 'personal_vton')",
            name="ck_pipeline_jobs_pipeline_kind",
        ),
        sa.CheckConstraint(
            "current_stage IN ('vton', 'trellis', 'unirig', 'masking')",
            name="ck_pipeline_jobs_current_stage",
        ),
        sa.CheckConstraint(
            "current_stage_status IN ('pending', 'running', 'completed', 'failed')",
            name="ck_pipeline_jobs_current_stage_status",
        ),
        sa.CheckConstraint(
            "attempt_count >= 0",
            name="ck_pipeline_jobs_attempt_positive",
        ),
    )

    op.create_index(
        "ix_pipeline_jobs_subject",
        "pipeline_jobs",
        ["subject_type", "subject_id"],
    )
    op.create_index(
        "ix_pipeline_jobs_public_status",
        "pipeline_jobs",
        ["public_status"],
    )


def downgrade() -> None:
    op.drop_index("ix_pipeline_jobs_public_status", table_name="pipeline_jobs")
    op.drop_index("ix_pipeline_jobs_subject", table_name="pipeline_jobs")
    op.drop_table("pipeline_jobs")
