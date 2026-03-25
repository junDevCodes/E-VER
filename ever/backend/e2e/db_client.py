"""E2E 직접 DB 조회 helper.

psycopg2 sync 드라이버로 PostgreSQL에 직접 접근한다.
API로 확인 불가능한 내부 상태를 검증할 때 사용.
"""

from __future__ import annotations

from typing import Any

from e2e.config import E2EConfig


class DBClient:
    """PostgreSQL 직접 조회 클라이언트."""

    def __init__(self, config: E2EConfig) -> None:
        self.dsn = config.db_dsn
        self._conn = None

    def connect(self) -> None:
        import psycopg2
        self._conn = psycopg2.connect(self.dsn)
        self._conn.autocommit = True

    def close(self) -> None:
        if self._conn:
            self._conn.close()
            self._conn = None

    def query_one(self, sql: str, params: tuple = ()) -> dict[str, Any] | None:
        """단일 행 조회. 없으면 None."""
        with self._conn.cursor() as cur:
            cur.execute(sql, params)
            row = cur.fetchone()
            if row is None:
                return None
            cols = [desc[0] for desc in cur.description]
            return dict(zip(cols, row))

    def query_all(self, sql: str, params: tuple = ()) -> list[dict[str, Any]]:
        """전체 행 조회."""
        with self._conn.cursor() as cur:
            cur.execute(sql, params)
            cols = [desc[0] for desc in cur.description]
            return [dict(zip(cols, row)) for row in cur.fetchall()]

    def query_count(self, table: str, where: str = "1=1", params: tuple = ()) -> int:
        """조건부 행 수."""
        row = self.query_one(f"SELECT count(*) as cnt FROM {table} WHERE {where}", params)
        return row["cnt"] if row else 0

    def execute(self, sql: str, params: tuple = ()) -> None:
        """INSERT/UPDATE/DELETE 실행."""
        with self._conn.cursor() as cur:
            cur.execute(sql, params)

    # ── 편의 메서드 ──

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        return self.query_one("SELECT * FROM users WHERE email = %s", (email,))

    def get_credential(self, user_id: str) -> dict[str, Any] | None:
        return self.query_one(
            "SELECT * FROM user_credentials WHERE user_id = %s::uuid", (user_id,),
        )

    def get_garment(self, garment_id: str) -> dict[str, Any] | None:
        return self.query_one(
            "SELECT * FROM garments WHERE id = %s::uuid", (garment_id,),
        )

    def get_garment_images(self, garment_id: str) -> list[dict[str, Any]]:
        return self.query_all(
            "SELECT * FROM garment_images WHERE garment_id = %s::uuid", (garment_id,),
        )

    def get_avatar_by_user(self, user_id: str) -> dict[str, Any] | None:
        return self.query_one(
            "SELECT * FROM generated_avatars WHERE user_id = %s::uuid", (user_id,),
        )

    def count_avatars_by_user(self, user_id: str) -> int:
        return self.query_count(
            "generated_avatars", "user_id = %s::uuid", (user_id,),
        )

    def get_migration_version(self) -> str | None:
        row = self.query_one(
            "SELECT version_num FROM alembic_version LIMIT 1",
        )
        return row["version_num"] if row else None
