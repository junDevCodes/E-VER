"""initial schema

Revision ID: 3f0d9ca7357f
Revises:
Create Date: 2026-03-10 05:50:04.011061

ERD v3.2 기준 전체 스키마를 생성한다.
테이블 생성 순서는 FK 의존성을 따른다:
  brands → users → refresh_tokens → garments → garment_images
  → garment_sizes → garment_variants → tags → garment_tags
  → favorites → body_presets → fitting_sessions → body_measurements
  → fit_evaluations → (ALTER TABLE: measurement_id FK 후추가)
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "3f0d9ca7357f"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """마이그레이션 업그레이드를 실행한다."""

    # 1. brands
    op.create_table(
        "brands",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("logo_url", sa.String(500), nullable=True),
        sa.Column("website_url", sa.String(500), nullable=True),
        sa.Column("contact_email", sa.String(255), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )

    # 2. users
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(20), nullable=False, server_default="user"),
        sa.Column("brand_id", sa.Uuid(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
        sa.ForeignKeyConstraint(["brand_id"], ["brands.id"], ondelete="SET NULL"),
        sa.CheckConstraint(
            "role IN ('user', 'vendor', 'manager', 'admin')",
            name="ck_users_role",
        ),
        sa.CheckConstraint(
            "(role <> 'vendor' AND brand_id IS NULL) "
            "OR (role = 'vendor' AND brand_id IS NOT NULL)",
            name="ck_users_vendor_brand",
        ),
    )

    # 3. refresh_tokens
    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.String(255), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("replaced_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["replaced_by"], ["refresh_tokens.id"], ondelete="SET NULL"),
        sa.CheckConstraint("expires_at > created_at", name="ck_refresh_tokens_expires_after_created"),
        sa.CheckConstraint(
            "revoked_at IS NULL OR revoked_at >= created_at",
            name="ck_refresh_tokens_revoked_valid",
        ),
        sa.CheckConstraint(
            "replaced_by IS NULL OR replaced_by <> id",
            name="ck_refresh_tokens_no_self_replace",
        ),
    )

    # 4. garments
    op.create_table(
        "garments",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("brand_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("category", sa.String(50), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("material", sa.String(100), nullable=True),
        sa.Column("price", sa.Numeric(10, 2), nullable=True),
        sa.Column("external_url", sa.String(500), nullable=True),
        sa.Column("thumbnail_url", sa.String(500), nullable=True),
        sa.Column("model_url", sa.String(500), nullable=True),
        sa.Column("asset_status", sa.String(30), nullable=False, server_default="uploaded"),
        sa.Column("asset_error_message", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["brand_id"], ["brands.id"], ondelete="RESTRICT"),
        sa.CheckConstraint(
            "category IN ('top', 'bottom', 'dress', 'outer', 'accessory')",
            name="ck_garments_category",
        ),
        sa.CheckConstraint(
            "asset_status IN ("
            "'uploaded', 'trellis_pending', 'trellis_complete', "
            "'rigging_pending', 'rigging_in_progress', 'rigging_complete', "
            "'rigging_failed', 'rigging_fallback', 'ready')",
            name="ck_garments_asset_status",
        ),
        sa.CheckConstraint("price IS NULL OR price >= 0", name="ck_garments_price_positive"),
        sa.CheckConstraint(
            "asset_status NOT IN ('rigging_failed', 'rigging_fallback') "
            "OR asset_error_message IS NOT NULL",
            name="ck_garments_failed_has_error",
        ),
    )
    op.create_index("idx_garments_brand_id", "garments", ["brand_id"])
    op.create_index("idx_garments_category", "garments", ["category"])
    op.create_index("idx_garments_asset_status", "garments", ["asset_status"])

    # 5. garment_images
    op.create_table(
        "garment_images",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("image_url", sa.String(500), nullable=False),
        sa.Column("image_type", sa.String(30), nullable=False, server_default="front"),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="CASCADE"),
    )
    op.create_index("idx_garment_images_garment_id", "garment_images", ["garment_id"])

    # 6. garment_sizes
    op.create_table(
        "garment_sizes",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("size", sa.String(10), nullable=False),
        sa.Column("fit_type", sa.String(20), nullable=False, server_default="regular"),
        sa.Column("shoulder_width_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("chest_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("total_length_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("waist_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("hip_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("sleeve_length_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("inseam_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("rise_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("garment_id", "size", "fit_type", name="uq_garment_size"),
        # Composite FK 참조 대상
        sa.UniqueConstraint("garment_id", "id", name="uq_garment_sizes_garment_id"),
    )
    op.create_index("idx_garment_sizes_garment_id", "garment_sizes", ["garment_id"])

    # 7. garment_variants
    op.create_table(
        "garment_variants",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("garment_size_id", sa.Uuid(), nullable=False),
        sa.Column("color", sa.String(50), nullable=False),
        sa.Column("pattern", sa.String(50), nullable=False, server_default="solid"),
        sa.Column("model_url", sa.String(500), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["garment_size_id"], ["garment_sizes.id"], ondelete="CASCADE"),
        # Composite FK: variant이 같은 garment의 size만 참조
        sa.ForeignKeyConstraint(
            ["garment_id", "garment_size_id"],
            ["garment_sizes.garment_id", "garment_sizes.id"],
            name="fk_variants_garment_size_composite",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("garment_size_id", "color", "pattern", name="uq_variant"),
        # Composite FK 참조 대상: fitting_sessions에서 참조
        sa.UniqueConstraint("garment_id", "id", name="uq_garment_variants_garment_id"),
    )
    op.create_index("idx_garment_variants_garment_id", "garment_variants", ["garment_id"])
    op.create_index("idx_garment_variants_garment_size_id", "garment_variants", ["garment_size_id"])

    # 8. tags
    op.create_table(
        "tags",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(50), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )

    # 9. garment_tags (N:M 연결 테이블)
    op.create_table(
        "garment_tags",
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("tag_id", sa.Uuid(), nullable=False),
        sa.PrimaryKeyConstraint("garment_id", "tag_id"),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tag_id"], ["tags.id"], ondelete="CASCADE"),
    )
    op.create_index("idx_garment_tags_tag_id", "garment_tags", ["tag_id"])

    # 10. favorites (N:M 연결 테이블)
    op.create_table(
        "favorites",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("garment_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("user_id", "garment_id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="CASCADE"),
    )
    op.create_index("idx_favorites_garment_id", "favorites", ["garment_id"])

    # 11. body_presets
    op.create_table(
        "body_presets",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("preset_id", sa.String(80), nullable=False),
        sa.Column("base_gender", sa.String(10), nullable=False),
        sa.Column("size_band", sa.String(10), nullable=False),
        sa.Column("upper_body_silhouette", sa.String(20), nullable=False),
        sa.Column("torso_or_pelvis_profile", sa.String(20), nullable=False),
        sa.Column("model_url", sa.String(500), nullable=False),
        sa.Column("height_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("chest_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("waist_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("hip_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("shoulder_width_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("arm_length_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("inseam_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("torso_length_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("neck_to_hip_cm", sa.Numeric(5, 1), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("preset_id"),
        sa.UniqueConstraint(
            "base_gender", "size_band", "upper_body_silhouette",
            "torso_or_pelvis_profile",
            name="uq_body_preset_taxonomy",
        ),
        sa.CheckConstraint("base_gender IN ('male', 'female')", name="ck_body_presets_gender"),
        sa.CheckConstraint(
            "size_band IN ('XS', 'S', 'M', 'L', 'XL', 'XXL')",
            name="ck_body_presets_size_band",
        ),
        sa.CheckConstraint(
            "upper_body_silhouette IN ('narrow', 'balanced', 'broad')",
            name="ck_body_presets_upper_silhouette",
        ),
        sa.CheckConstraint(
            "torso_or_pelvis_profile IN ('tapered', 'balanced', 'full')",
            name="ck_body_presets_torso_profile",
        ),
    )

    # 12. fitting_sessions (measurement_id FK는 body_measurements 생성 후 추가)
    op.create_table(
        "fitting_sessions",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("garment_id", sa.Uuid(), nullable=True),
        sa.Column("variant_id", sa.Uuid(), nullable=True),
        sa.Column("body_preset_id", sa.Uuid(), nullable=True),
        sa.Column("measurement_id", sa.Uuid(), nullable=True),
        sa.Column("depth_distance_m", sa.Float(), nullable=True),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column("screenshot_url", sa.String(500), nullable=True),
        sa.Column("body_data_consent", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("body_data_consented_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["garment_id"], ["garments.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["variant_id"], ["garment_variants.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["body_preset_id"], ["body_presets.id"], ondelete="SET NULL"),
        sa.CheckConstraint(
            "variant_id IS NULL OR garment_id IS NOT NULL",
            name="ck_fitting_sessions_variant_needs_garment",
        ),
        sa.CheckConstraint(
            "body_data_consent = false OR user_id IS NOT NULL",
            name="ck_fitting_sessions_consent_needs_user",
        ),
        sa.CheckConstraint(
            "body_data_consented_at IS NULL OR body_data_consent = true",
            name="ck_fitting_sessions_consent_at_needs_consent",
        ),
        sa.CheckConstraint(
            "depth_distance_m IS NULL OR depth_distance_m > 0",
            name="ck_fitting_sessions_depth_positive",
        ),
        sa.CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0",
            name="ck_fitting_sessions_duration_positive",
        ),
    )
    op.create_index("idx_fitting_sessions_user_id", "fitting_sessions", ["user_id"])
    op.create_index("idx_fitting_sessions_garment_id", "fitting_sessions", ["garment_id"])
    op.create_index("idx_fitting_sessions_created_at", "fitting_sessions", ["created_at"])

    # 13. body_measurements
    op.create_table(
        "body_measurements",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column(
            "measurement_method", sa.String(20), nullable=False,
            server_default="silhouette_bmi",
        ),
        sa.Column("camera_distance_m", sa.Float(), nullable=True),
        # 11개 치수 (좌우 분리)
        sa.Column("shoulder_width_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("chest_circumference_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("waist_circumference_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("hip_circumference_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("height_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("arm_length_left_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("arm_length_right_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("inseam_left_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("inseam_right_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("torso_length_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("neck_to_hip_cm", sa.Numeric(5, 1), nullable=True),
        # 측정 품질
        sa.Column("accuracy_grade", sa.String(20), nullable=False, server_default="estimate"),
        sa.Column("confidence_score", sa.Float(), nullable=True),
        sa.Column("depth_model_version", sa.String(50), nullable=True, server_default="v2-metric-small"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["session_id"], ["fitting_sessions.id"], ondelete="CASCADE"),
        # Composite FK 참조 대상
        sa.UniqueConstraint("session_id", "id", name="uq_body_measurements_session_id"),
        sa.CheckConstraint(
            "measurement_method IN "
            "('silhouette_depth', 'silhouette_bmi', 'keypoint', 'user_input')",
            name="ck_body_measurements_method",
        ),
        sa.CheckConstraint(
            "accuracy_grade IN ('premium', 'standard', 'estimate')",
            name="ck_body_measurements_accuracy_grade",
        ),
        sa.CheckConstraint(
            "confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)",
            name="ck_body_measurements_confidence",
        ),
        sa.CheckConstraint(
            "camera_distance_m IS NULL OR camera_distance_m > 0",
            name="ck_body_measurements_camera_distance",
        ),
        sa.CheckConstraint(
            "measurement_method <> 'silhouette_depth' OR camera_distance_m IS NOT NULL",
            name="ck_body_measurements_depth_needs_distance",
        ),
    )
    op.create_index(
        "idx_body_measurements_session_created",
        "body_measurements",
        ["session_id", "created_at"],
    )

    # 14. fit_evaluations
    op.create_table(
        "fit_evaluations",
        sa.Column("id", sa.Uuid(), nullable=False, default=sa.text("gen_random_uuid()")),
        sa.Column("measurement_id", sa.Uuid(), nullable=False),
        sa.Column("garment_size_id", sa.Uuid(), nullable=False),
        sa.Column("fit_type", sa.String(20), nullable=False),
        sa.Column("suitability_pct", sa.Float(), nullable=False),
        sa.Column("accuracy_grade", sa.String(20), nullable=False),
        sa.Column("shoulder_diff_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("chest_diff_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("waist_diff_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("hip_diff_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("evaluation_details", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["measurement_id"], ["body_measurements.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["garment_size_id"], ["garment_sizes.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("measurement_id", "garment_size_id", name="uq_fit_eval_measurement_size"),
        sa.CheckConstraint(
            "fit_type IN ('slim', 'regular', 'oversize')",
            name="ck_fit_evaluations_fit_type",
        ),
        sa.CheckConstraint(
            "suitability_pct >= 0 AND suitability_pct <= 100",
            name="ck_fit_evaluations_suitability_range",
        ),
        sa.CheckConstraint(
            "accuracy_grade IN ('premium', 'standard', 'estimate')",
            name="ck_fit_evaluations_accuracy_grade",
        ),
    )
    op.create_index("idx_fit_evaluations_measurement_id", "fit_evaluations", ["measurement_id"])
    op.create_index("idx_fit_evaluations_garment_size_id", "fit_evaluations", ["garment_size_id"])

    # 15. 순환 참조 해결: fitting_sessions.measurement_id → body_measurements FK 후추가
    op.create_foreign_key(
        "fk_fitting_sessions_measurement_id",
        "fitting_sessions",
        "body_measurements",
        ["measurement_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("idx_fitting_sessions_measurement_id", "fitting_sessions", ["measurement_id"])


def downgrade() -> None:
    """마이그레이션 다운그레이드를 실행한다."""
    # 역순으로 삭제
    op.drop_index("idx_fitting_sessions_measurement_id", table_name="fitting_sessions")
    op.drop_constraint("fk_fitting_sessions_measurement_id", "fitting_sessions", type_="foreignkey")

    op.drop_index("idx_fit_evaluations_garment_size_id", table_name="fit_evaluations")
    op.drop_index("idx_fit_evaluations_measurement_id", table_name="fit_evaluations")
    op.drop_table("fit_evaluations")

    op.drop_index("idx_body_measurements_session_created", table_name="body_measurements")
    op.drop_table("body_measurements")

    op.drop_index("idx_fitting_sessions_created_at", table_name="fitting_sessions")
    op.drop_index("idx_fitting_sessions_garment_id", table_name="fitting_sessions")
    op.drop_index("idx_fitting_sessions_user_id", table_name="fitting_sessions")
    op.drop_table("fitting_sessions")

    op.drop_table("body_presets")

    op.drop_index("idx_favorites_garment_id", table_name="favorites")
    op.drop_table("favorites")

    op.drop_index("idx_garment_tags_tag_id", table_name="garment_tags")
    op.drop_table("garment_tags")

    op.drop_table("tags")

    op.drop_index("idx_garment_variants_garment_size_id", table_name="garment_variants")
    op.drop_index("idx_garment_variants_garment_id", table_name="garment_variants")
    op.drop_table("garment_variants")

    op.drop_index("idx_garment_sizes_garment_id", table_name="garment_sizes")
    op.drop_table("garment_sizes")

    op.drop_index("idx_garment_images_garment_id", table_name="garment_images")
    op.drop_table("garment_images")

    op.drop_index("idx_garments_asset_status", table_name="garments")
    op.drop_index("idx_garments_category", table_name="garments")
    op.drop_index("idx_garments_brand_id", table_name="garments")
    op.drop_table("garments")

    op.drop_table("refresh_tokens")
    op.drop_table("users")
    op.drop_table("brands")
