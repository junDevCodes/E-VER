"""create sdk_request_logs table

Revision ID: 20260327_100000
Revises: 20260324_120000
Create Date: 2026-03-27 10:00:00

"""
from alembic import op
import sqlalchemy as sa


revision = "20260327_100000"
down_revision = "20260324_120000"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sdk_request_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "sdk_config_id",
            sa.Uuid(),
            sa.ForeignKey("sdk_configs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("endpoint", sa.String(500), nullable=False),
        sa.Column("method", sa.String(10), nullable=False),
        sa.Column("status_code", sa.Integer(), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_index(
        "ix_sdk_request_logs_config_created",
        "sdk_request_logs",
        ["sdk_config_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_sdk_request_logs_config_created")
    op.drop_table("sdk_request_logs")
