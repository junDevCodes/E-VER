"""Post-MVP 2D 이미지 피팅 테이블 3개를 추가한다.

garment_attributes, image_fitting_sessions, image_fit_analyses

Revision ID: 20260323_100000
Revises: 20260320_100000
Create Date: 2026-03-23 10:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260323_100000"
down_revision: Union[str, Sequence[str], None] = "20260320_100000"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ── garment_attributes ──
    op.create_table(
        "garment_attributes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("fashionpedia_category_id", sa.Integer(), nullable=False),
        sa.Column("category_name", sa.String(100), nullable=False),
        sa.Column("category_confidence", sa.Float(), nullable=True),
        sa.Column("nickname", sa.String(100), nullable=True),
        sa.Column("nickname_confidence", sa.Float(), nullable=True),
        sa.Column("silhouette", sa.String(50), nullable=True),
        sa.Column("neckline", sa.String(50), nullable=True),
        sa.Column("opening_type", sa.String(50), nullable=True),
        sa.Column("textile_pattern", sa.String(50), nullable=True),
        sa.Column("waistline", sa.String(50), nullable=True),
        sa.Column("primary_color", sa.String(50), nullable=True),
        sa.Column("is_stretch", sa.Boolean(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(datetime('now'))"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(datetime('now'))"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("garment_id"),
        sa.CheckConstraint(
            "fashionpedia_category_id BETWEEN 0 AND 12",
            name="ck_garment_attrs_category_range",
        ),
    )

    # ── image_fitting_sessions ──
    op.create_table(
        "image_fitting_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("height_cm", sa.Float(), nullable=False),
        sa.Column("weight_kg", sa.Float(), nullable=False),
        sa.Column("gender", sa.String(10), nullable=False),
        sa.Column("operation", sa.String(20), nullable=False, server_default="replace"),
        sa.Column("measurement_method", sa.String(30), nullable=True),
        sa.Column("accuracy_grade", sa.String(20), nullable=True),
        sa.Column("recommended_size", sa.String(10), nullable=True),
        sa.Column("recommended_score", sa.Float(), nullable=True),
        sa.Column("prompt", sa.Text(), nullable=True),
        sa.Column("generated_image_url", sa.String(500), nullable=True),
        sa.Column("colab_task_id", sa.String(100), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(datetime('now'))"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(datetime('now'))"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("id", "garment_id", name="uq_img_fit_session_garment"),
        sa.CheckConstraint(
            "status IN ('pending', 'analyzing', 'generating', 'completed', 'failed')",
            name="ck_img_fit_session_status",
        ),
        sa.CheckConstraint(
            "accuracy_grade IS NULL OR accuracy_grade IN ('premium', 'standard', 'estimate')",
            name="ck_img_fit_session_accuracy",
        ),
        sa.CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0",
            name="ck_img_fit_session_duration",
        ),
    )

    # ── image_fit_analyses ──
    op.create_table(
        "image_fit_analyses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("garment_size_id", sa.Uuid(), nullable=False),
        sa.Column("is_wearable", sa.Boolean(), nullable=False),
        sa.Column("overall_fit_label", sa.String(30), nullable=True),
        sa.Column("shoulder_ease_cm", sa.Float(), nullable=True),
        sa.Column("chest_ease_cm", sa.Float(), nullable=True),
        sa.Column("waist_ease_cm", sa.Float(), nullable=True),
        sa.Column("hip_ease_cm", sa.Float(), nullable=True),
        sa.Column("thigh_ease_cm", sa.Float(), nullable=True),
        sa.Column("shoulder_fit_label", sa.String(30), nullable=True),
        sa.Column("chest_fit_label", sa.String(30), nullable=True),
        sa.Column("waist_fit_label", sa.String(30), nullable=True),
        sa.Column("hip_fit_label", sa.String(30), nullable=True),
        sa.Column("sleeve_length_label", sa.String(30), nullable=True),
        sa.Column("garment_length_label", sa.String(30), nullable=True),
        sa.Column("unwearable_reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(datetime('now'))"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["session_id"], ["image_fitting_sessions.id"], ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["garment_id"], ["garments.id"], ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["garment_size_id"], ["garment_sizes.id"], ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("image_fit_analyses")
    op.drop_table("image_fitting_sessions")
    op.drop_table("garment_attributes")
