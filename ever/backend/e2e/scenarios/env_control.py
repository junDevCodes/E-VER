"""ENV / CTL 시나리오: 환경 및 제어면 검증."""

from __future__ import annotations

from e2e.context import RunContext, ScenarioResult, ScenarioStatus
from e2e.http_client import APIClient
from e2e.registry import scenario


@scenario(
    id="ENV-001",
    name="기본 프리플라이트",
    phase="P0",
    tags=["env", "preflight"],
)
def test_preflight(ctx: RunContext) -> ScenarioResult:
    """backend health, DB migration, 파일 경로 가용성 확인."""
    result = ScenarioResult(scenario_id="ENV-001", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        # 1) backend health check
        health = client.health()
        assert health["status"] == "ok", f"health status: {health}"
        result.add_checkpoint(f"health OK (version={health.get('version')})")

        # 2) DB 접속 확인 (migration version)
        try:
            from e2e.db_client import DBClient
            db = DBClient(ctx.config)
            db.connect()
            version = db.get_migration_version()
            result.add_checkpoint(f"migration version: {version}")
            db.close()
        except ImportError:
            result.add_checkpoint("psycopg2 미설치 — DB 직접 확인 건너뜀")
        except Exception as exc:
            result.add_checkpoint(f"DB 접속 실패 (비치명적): {exc}")

        # 3) E2E verify token 노출 확인
        r = client.register(
            email=ctx.make_email("preflight"),
            password="TestPass123!",
            name="Preflight User",
        )
        if r.status_code == 201:
            body = r.json()
            has_token = body.get("e2e_verify_token") is not None
            result.add_checkpoint(f"e2e_verify_token 노출: {has_token}")
            if not has_token:
                result.status = ScenarioStatus.FAILED
                result.message = "E2E_EXPOSE_VERIFY_TOKEN=true인데 토큰 미노출"
        else:
            result.add_checkpoint(f"register: {r.status_code}")

        result.message = "preflight 통과"

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


@scenario(
    id="ENV-002",
    name="이메일 bypass 프리플라이트",
    phase="P0",
    depends_on=["ENV-001"],
    tags=["env", "preflight"],
)
def test_email_bypass(ctx: RunContext) -> ScenarioResult:
    """E2E verify token으로 이메일 인증이 실제로 완료되는지 확인."""
    result = ScenarioResult(scenario_id="ENV-002", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        email = ctx.make_email("email_bypass")
        password = "TestPass123!"

        # register
        r = client.register(email=email, password=password, name="Bypass Test")
        assert r.status_code == 201, f"register failed: {r.status_code}"
        body = r.json()
        token = body.get("e2e_verify_token")
        assert token, "e2e_verify_token이 없음"
        result.add_checkpoint("register OK + token 획득")

        # verify
        r = client.verify_email(token)
        assert r.status_code in (200, 307), f"verify failed: {r.status_code}"
        result.add_checkpoint("verify OK")

        # login
        r = client.login(email=email, password=password)
        assert r.status_code == 200, f"login failed: {r.status_code}"
        assert "access_token" in r.json(), "access_token 없음"
        result.add_checkpoint("login OK")

        result.message = "register→verify→login 전체 흐름 통과"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result
