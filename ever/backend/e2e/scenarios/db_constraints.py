"""DB 시나리오: 직접 SQL로 CHECK/UNIQUE 제약 검증."""

from __future__ import annotations

from e2e.context import RunContext, ScenarioResult, ScenarioStatus
from e2e.registry import scenario


def _db_available(ctx: RunContext, result: ScenarioResult):
    """DBClient import + 접속 시도. 성공 시 client 반환, 실패 시 None."""
    try:
        from e2e.db_client import DBClient
        db = DBClient(ctx.config)
        db.connect()
        return db
    except ImportError:
        result.status = ScenarioStatus.SKIPPED
        result.message = "psycopg2 미설치"
        return None
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = f"DB 접속 실패: {exc}"
        return None


@scenario(
    id="DB-001",
    name="generated_avatars user_id UNIQUE 제약",
    phase="P7",
    depends_on=["ENV-001"],
    tags=["db", "constraint"],
)
def test_avatar_user_unique(ctx: RunContext) -> ScenarioResult:
    """동일 user_id로 generated_avatars 2행 INSERT → UNIQUE 위반."""
    result = ScenarioResult(scenario_id="DB-001", status=ScenarioStatus.PASSED)
    db = _db_available(ctx, result)
    if db is None:
        return result

    try:
        # 테스트용 user 찾기
        user = db.query_one("SELECT id FROM users LIMIT 1")
        if not user:
            result.status = ScenarioStatus.SKIPPED
            result.message = "users 테이블 비어있음"
            return result
        user_id = str(user["id"])

        # 기존 avatar row 삭제 (클린 상태)
        db.execute("DELETE FROM generated_avatars WHERE user_id = %s::uuid", (user_id,))

        # 첫 번째 INSERT
        db.execute(
            "INSERT INTO generated_avatars (id, user_id, status, source_photo_url, created_at, updated_at) "
            "VALUES (gen_random_uuid(), %s::uuid, 'pending', '/test/dummy.jpg', now(), now())",
            (user_id,),
        )
        result.add_checkpoint("첫 번째 INSERT 성공")

        # 두 번째 INSERT → UNIQUE 위반 기대
        try:
            db.execute(
                "INSERT INTO generated_avatars (id, user_id, status, source_photo_url, created_at, updated_at) "
                "VALUES (gen_random_uuid(), %s::uuid, 'pending', '/test/dummy2.jpg', now(), now())",
                (user_id,),
            )
            result.status = ScenarioStatus.FAILED
            result.message = "UNIQUE 위반이 발생하지 않음!"
        except Exception as exc:
            if "unique" in str(exc).lower() or "duplicate" in str(exc).lower():
                result.add_checkpoint("UNIQUE 위반 확인")
                result.message = "user_id UNIQUE 제약 정상"
            else:
                result.status = ScenarioStatus.FAILED
                result.message = f"예상치 못한 에러: {exc}"

        # 정리
        db.execute("DELETE FROM generated_avatars WHERE user_id = %s::uuid", (user_id,))

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        db.close()

    return result


@scenario(
    id="DB-004",
    name="failed without error_message CHECK 제약",
    phase="P7",
    depends_on=["ENV-001"],
    tags=["db", "constraint"],
)
def test_failed_requires_error_message(ctx: RunContext) -> ScenarioResult:
    """status='failed', error_message=NULL INSERT → CHECK 위반."""
    result = ScenarioResult(scenario_id="DB-004", status=ScenarioStatus.PASSED)
    db = _db_available(ctx, result)
    if db is None:
        return result

    try:
        user = db.query_one("SELECT id FROM users LIMIT 1")
        if not user:
            result.status = ScenarioStatus.SKIPPED
            result.message = "users 비어있음"
            return result
        user_id = str(user["id"])

        # 기존 row 정리
        db.execute("DELETE FROM generated_avatars WHERE user_id = %s::uuid", (user_id,))

        # failed + error_message=NULL → CHECK 위반 기대
        try:
            db.execute(
                "INSERT INTO generated_avatars (id, user_id, status, error_message) "
                "VALUES (gen_random_uuid(), %s::uuid, 'failed', NULL)",
                (user_id,),
            )
            result.status = ScenarioStatus.FAILED
            result.message = "CHECK 위반이 발생하지 않음!"
        except Exception as exc:
            err = str(exc).lower()
            if "check" in err or "constraint" in err or "violates" in err:
                result.add_checkpoint("CHECK 위반 확인")
                result.message = "failed+NULL error_message CHECK 정상"
            else:
                result.status = ScenarioStatus.FAILED
                result.message = f"예상치 못한 에러: {exc}"

        # 정리
        db.execute("DELETE FROM generated_avatars WHERE user_id = %s::uuid", (user_id,))

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        db.close()

    return result
