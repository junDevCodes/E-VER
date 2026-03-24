"""create generated_avatars table

Revision ID: 20260324_120000
Revises: 20260322_120000
Create Date: 2026-03-24 12:00:00

"""
from alembic import op
import sqlalchemy as sa


revision = "20260324_120000"
down_revision = "20260322_120000"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "generated_avatars",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("source_photo_path", sa.Text(), nullable=True),
        sa.Column("model_url", sa.String(500), nullable=True),
        sa.Column("shape_params", sa.JSON(), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", name="uq_generated_avatars_user_id"),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'ready', 'failed')",
            name="ck_generated_avatars_status",
        ),
        sa.CheckConstraint(
            "status <> 'failed' OR error_message IS NOT NULL",
            name="ck_generated_avatars_failed_error",
        ),
    )


def downgrade() -> None:
    op.drop_table("generated_avatars")
