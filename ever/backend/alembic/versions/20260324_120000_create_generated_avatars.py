"""create generated_avatars table

Revision ID: 20260324_120000
Revises: 20260322_120000
Create Date: 2026-03-24 12:00:00

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


revision = "20260324_120000"
down_revision = "20260322_120000"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "generated_avatars",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("source_photo_url", sa.String(500), nullable=False),
        sa.Column("avatar_url", sa.String(500), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("method", sa.String(20), nullable=True),
        sa.Column("shape_params", JSONB(), nullable=True),
        sa.Column("vertices", sa.Integer(), nullable=True),
        sa.Column("joints", sa.Integer(), nullable=True),
        sa.Column("skinning_verified", sa.Boolean(), nullable=True),
        sa.Column("file_size_kb", sa.Integer(), nullable=True),
        sa.Column("elapsed_seconds", sa.Float(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", name="uq_generated_avatars_user_id"),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'ready', 'failed')",
            name="ck_generated_avatars_status",
        ),
        sa.CheckConstraint(
            "method IS NULL OR method IN ('personalized', 'stock')",
            name="ck_generated_avatars_method",
        ),
        sa.CheckConstraint(
            "status <> 'failed' OR error_message IS NOT NULL",
            name="ck_generated_avatars_failed_error",
        ),
    )


def downgrade() -> None:
    op.drop_table("generated_avatars")
