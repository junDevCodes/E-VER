"""인증 스키마를 users/user_credentials/user_oauth_accounts 구조로 정규화한다.

Revision ID: 20260322_120000
Revises: 20260322_110000
Create Date: 2026-03-22 12:00:00.000000
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20260322_120000"
down_revision: Union[str, None] = "20260322_110000"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """인증 스키마 정규화를 적용한다."""
    op.create_table(
        "user_credentials",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column(
            "email_verified",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )

    op.create_table(
        "user_oauth_accounts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("provider", sa.String(length=20), nullable=False),
        sa.Column("provider_user_id", sa.String(length=255), nullable=False),
        sa.Column("provider_email", sa.String(length=255), nullable=True),
        sa.Column("provider_display_name", sa.String(length=200), nullable=True),
        sa.Column("provider_avatar_url", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "provider IN ('google')",
            name="ck_user_oauth_accounts_provider",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "provider",
            "provider_user_id",
            name="uq_oauth_provider_user",
        ),
        sa.UniqueConstraint(
            "user_id",
            "provider",
            name="uq_oauth_user_provider",
        ),
    )
    op.create_index(
        "idx_user_oauth_accounts_user_id",
        "user_oauth_accounts",
        ["user_id"],
    )
    op.create_index(
        "idx_user_oauth_accounts_provider",
        "user_oauth_accounts",
        ["provider"],
    )

    bind = op.get_bind()
    inspector = sa.inspect(bind)
    user_columns = {column["name"] for column in inspector.get_columns("users")}

    if "password_hash" in user_columns:
        users = sa.table(
            "users",
            sa.column("id", sa.Uuid()),
            sa.column("password_hash", sa.String()),
        )
        user_credentials = sa.table(
            "user_credentials",
            sa.column("id", sa.Uuid()),
            sa.column("user_id", sa.Uuid()),
            sa.column("password_hash", sa.String()),
            sa.column("email_verified", sa.Boolean()),
            sa.column("email_verified_at", sa.DateTime(timezone=True)),
            sa.column("created_at", sa.DateTime(timezone=True)),
            sa.column("updated_at", sa.DateTime(timezone=True)),
        )

        rows = bind.execute(
            sa.select(users.c.id, users.c.password_hash).where(
                users.c.password_hash.is_not(None),
                users.c.password_hash != "",
            )
        ).all()
        if rows:
            now = datetime.now(timezone.utc)
            bind.execute(
                sa.insert(user_credentials),
                [
                    {
                        "id": uuid.uuid4(),
                        "user_id": row.id,
                        "password_hash": row.password_hash,
                        "email_verified": True,
                        "email_verified_at": now,
                        "created_at": now,
                        "updated_at": now,
                    }
                    for row in rows
                ],
            )

        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_column("password_hash")


def downgrade() -> None:
    """정규화 이전의 users.password_hash 구조로 롤백한다."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    user_columns = {column["name"] for column in inspector.get_columns("users")}

    if "password_hash" not in user_columns:
        with op.batch_alter_table("users") as batch_op:
            batch_op.add_column(sa.Column("password_hash", sa.String(length=255), nullable=True))

        users = sa.table(
            "users",
            sa.column("id", sa.Uuid()),
            sa.column("password_hash", sa.String()),
        )
        user_credentials = sa.table(
            "user_credentials",
            sa.column("user_id", sa.Uuid()),
            sa.column("password_hash", sa.String()),
        )
        rows = bind.execute(
            sa.select(user_credentials.c.user_id, user_credentials.c.password_hash)
        ).all()
        for row in rows:
            bind.execute(
                sa.update(users)
                .where(users.c.id == row.user_id)
                .values(password_hash=row.password_hash)
            )

        with op.batch_alter_table("users") as batch_op:
            batch_op.alter_column("password_hash", nullable=False)

    op.drop_index("idx_user_oauth_accounts_provider", table_name="user_oauth_accounts")
    op.drop_index("idx_user_oauth_accounts_user_id", table_name="user_oauth_accounts")
    op.drop_table("user_oauth_accounts")
    op.drop_table("user_credentials")
