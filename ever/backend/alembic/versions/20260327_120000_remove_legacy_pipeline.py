"""Remove legacy pipeline columns and tables.

- Drop garments.pipeline_mode column and constraint
- Backfill rigging_fallback -> rigging_failed
- Tighten asset_status check (remove rigging_fallback)
- Drop generated_avatars table (SAM3D avatar - removed feature)
"""

revision = "a1b2c3remove01"
down_revision = "20260326_120000"
branch_labels = None
depends_on = None

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    # Backfill rigging_fallback rows before tightening constraint
    op.execute(
        "UPDATE garments SET asset_status = 'rigging_failed' "
        "WHERE asset_status = 'rigging_fallback'"
    )

    # Drop garments.pipeline_mode
    with op.batch_alter_table("garments") as batch_op:
        batch_op.drop_constraint("ck_garments_pipeline_mode", type_="check")
        batch_op.drop_column("pipeline_mode")
        # Tighten asset_status check
        batch_op.drop_constraint("ck_garments_asset_status", type_="check")
        batch_op.create_check_constraint(
            "ck_garments_asset_status",
            "asset_status IN ("
            "'uploaded', 'trellis_pending', 'trellis_complete', "
            "'rigging_pending', 'rigging_in_progress', 'rigging_complete', "
            "'rigging_failed', 'ready')",
        )
        # Update failed_has_error constraint
        batch_op.drop_constraint("ck_garments_failed_has_error", type_="check")
        batch_op.create_check_constraint(
            "ck_garments_failed_has_error",
            "asset_status != 'rigging_failed' OR asset_error_message IS NOT NULL",
        )

    # Drop SAM3D avatar table (removed feature)
    op.drop_table("generated_avatars")


def downgrade() -> None:
    # Recreate generated_avatars table (minimal)
    op.create_table(
        "generated_avatars",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), unique=True, nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("source_photo_url", sa.String(500), nullable=False),
    )

    # Recreate pipeline_mode column
    with op.batch_alter_table("garments") as batch_op:
        batch_op.add_column(
            sa.Column("pipeline_mode", sa.String(32), nullable=False, server_default="legacy_split")
        )
        batch_op.create_check_constraint(
            "ck_garments_pipeline_mode",
            "pipeline_mode IN ('legacy_split', 'fullbody_uppermask')",
        )
        # Restore old asset_status check with rigging_fallback
        batch_op.drop_constraint("ck_garments_asset_status", type_="check")
        batch_op.create_check_constraint(
            "ck_garments_asset_status",
            "asset_status IN ("
            "'uploaded', 'trellis_pending', 'trellis_complete', "
            "'rigging_pending', 'rigging_in_progress', 'rigging_complete', "
            "'rigging_failed', 'rigging_fallback', 'ready')",
        )
