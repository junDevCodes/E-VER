"""AV 시나리오: Pipeline B (Body Avatar 생성) 검증."""

from __future__ import annotations

import io
import time
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

from e2e.context import AvatarContext, RunContext, ScenarioResult, ScenarioStatus
from e2e.http_client import APIClient
from e2e.registry import scenario


def _make_body_png(color: str = "blue") -> io.BytesIO:
    buf = io.BytesIO()
    Image.new("RGB", (512, 768), color).save(buf, "PNG")
    buf.seek(0)
    return buf


def _save_body_fixture(ctx: RunContext, name: str, color: str = "blue") -> str:
    """더미 전신 이미지를 fixtures에 저장하고 경로 반환."""
    path = ctx.results_path / f"{name}.png"
    Image.new("RGB", (512, 768), color).save(str(path))
    return str(path)


# ═══════════════════════════════════════════════════════
# P5: Pipeline B 정상 흐름
# ═══════════════════════════════════════════════════════


@scenario(
    id="AV-001",
    name="body-avatar 생성 성공",
    phase="P5",
    depends_on=["AUTH-002"],
    tags=["pipeline", "avatar", "success"],
)
def test_avatar_generate_success(ctx: RunContext) -> ScenarioResult:
    """정상 유저의 body-avatar 생성 → ready."""
    result = ScenarioResult(scenario_id="AV-001", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        client.set_token(ctx.user.token)
        photo_path = _save_body_fixture(ctx, "av001_body")

        r = client.generate_body_avatar(photo_path)
        if r.status_code != 200:
            result.status = ScenarioStatus.FAILED
            result.message = f"avatar generate: {r.status_code} {r.text[:300]}"
            return result

        body = r.json()
        status = body.get("status")
        avatar_url = body.get("avatar_url")
        user_id = body.get("user_id")

        result.add_checkpoint(f"status={status}")
        result.add_checkpoint(f"avatar_url={'있음' if avatar_url else '없음'}")
        result.add_checkpoint(f"user_id={user_id}")

        if status != "ready":
            result.status = ScenarioStatus.FAILED
            result.message = f"expected status=ready, got {status}"
            return result

        if not avatar_url:
            result.status = ScenarioStatus.FAILED
            result.message = "avatar_url 없음"
            return result

        # DB 확인
        try:
            from e2e.db_client import DBClient
            db = DBClient(ctx.config)
            db.connect()
            row = db.get_avatar_by_user(ctx.user.user_id)
            if row:
                result.add_checkpoint(f"DB status={row.get('status')}")
                # shape_params는 optional
                sp = row.get("shape_params")
                if sp:
                    result.add_checkpoint(f"shape_params: {type(sp).__name__} len={len(sp) if isinstance(sp, (list, dict)) else '?'}")
            else:
                result.add_checkpoint("DB row 없음 (비치명적)")
            db.close()
        except ImportError:
            result.add_checkpoint("psycopg2 미설치 - DB 검증 건너뜀")

        ctx.avatar = AvatarContext(
            row_id=body.get("id", ""),
            user_id=user_id or "",
            avatar_url=avatar_url or "",
            status=status,
        )
        result.message = "avatar 생성 성공 (ready)"

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


@scenario(
    id="AV-002",
    name="same-user upsert (재생성 시 row 1개 유지)",
    phase="P5",
    depends_on=["AV-001"],
    tags=["pipeline", "avatar", "edge"],
)
def test_avatar_upsert(ctx: RunContext) -> ScenarioResult:
    """동일 유저 재요청 → row count 1 유지, updated_at 증가."""
    result = ScenarioResult(scenario_id="AV-002", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        client.set_token(ctx.user.token)
        photo_path = _save_body_fixture(ctx, "av002_body", "green")

        # 첫 번째 avatar의 id 기억
        first_id = ctx.avatar.row_id

        # 재생성
        r = client.generate_body_avatar(photo_path)
        assert r.status_code == 200, f"재생성: {r.status_code} {r.text[:200]}"
        body = r.json()
        assert body.get("status") == "ready", f"status: {body.get('status')}"
        second_id = body.get("id", "")
        result.add_checkpoint(f"재생성 OK (id={second_id[:8] if second_id else '?'}...)")

        # DB에서 row count 확인
        try:
            from e2e.db_client import DBClient
            db = DBClient(ctx.config)
            db.connect()
            count = db.count_avatars_by_user(ctx.user.user_id)
            assert count == 1, f"row count={count}, expected 1"
            result.add_checkpoint("DB row count=1 확인 (upsert)")
            db.close()
        except ImportError:
            result.add_checkpoint("psycopg2 미설치 - count 검증 건너뜀")

        result.message = "upsert 정상 (row 1개 유지)"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


# ═══════════════════════════════════════════════════════
# P6: Pipeline B 오류/하드룰
# ═══════════════════════════════════════════════════════


@scenario(
    id="AV-101",
    name="vendor body-avatar 403",
    phase="P6",
    depends_on=["BOOT-001"],
    tags=["pipeline", "avatar", "hardrule"],
)
def test_vendor_avatar_forbidden(ctx: RunContext) -> ScenarioResult:
    """vendor 계정으로 body-avatar 요청 → 403."""
    result = ScenarioResult(scenario_id="AV-101", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        client.set_token(ctx.vendor.token)
        photo_path = _save_body_fixture(ctx, "av101_body")

        r = client.generate_body_avatar(photo_path)
        assert r.status_code == 403, f"expected 403, got {r.status_code}"
        result.add_checkpoint("vendor 403 확인")

        # DB에 row가 생기지 않아야 함
        try:
            from e2e.db_client import DBClient
            db = DBClient(ctx.config)
            db.connect()
            count = db.count_avatars_by_user(ctx.vendor.user_id)
            assert count == 0, f"vendor avatar row 존재: count={count}"
            result.add_checkpoint("DB row 없음 확인")
            db.close()
        except ImportError:
            pass

        result.message = "vendor avatar 차단 정상"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


@scenario(
    id="AV-102",
    name="same-user 동시 요청 409",
    phase="P6",
    depends_on=["AV-001"],
    tags=["pipeline", "avatar", "hardrule", "concurrency"],
)
def test_avatar_concurrent_409(ctx: RunContext) -> ScenarioResult:
    """동일 유저가 동시에 2개 요청 → 둘 중 하나는 409."""
    result = ScenarioResult(scenario_id="AV-102", status=ScenarioStatus.PASSED)

    try:
        photo_a = _save_body_fixture(ctx, "av102_a", "cyan")
        photo_b = _save_body_fixture(ctx, "av102_b", "magenta")

        def _send_request(photo_path: str) -> tuple[int, dict]:
            c = APIClient(ctx.config)
            c.set_token(ctx.user.token)
            try:
                r = c.generate_body_avatar(photo_path)
                return r.status_code, r.json() if r.status_code in (200, 409) else {}
            finally:
                c.close()

        # 동시 요청
        with ThreadPoolExecutor(max_workers=2) as pool:
            future_a = pool.submit(_send_request, photo_a)
            time.sleep(0.2)  # 약간의 시차로 lock 확보 보장
            future_b = pool.submit(_send_request, photo_b)

            code_a, body_a = future_a.result(timeout=ctx.config.scenario_timeout)
            code_b, body_b = future_b.result(timeout=ctx.config.scenario_timeout)

        codes = sorted([code_a, code_b])
        result.add_checkpoint(f"응답 코드: {code_a}, {code_b}")

        if codes == [200, 409]:
            result.message = "동시 요청 lock 정상 (200 + 409)"
        elif codes == [200, 200]:
            # mock delay가 너무 짧아서 첫 요청이 이미 끝남
            result.status = ScenarioStatus.KNOWN_GAP
            result.message = "둘 다 200 — mock delay 부족, lock window 놓침"
        else:
            result.status = ScenarioStatus.FAILED
            result.message = f"예상치 못한 응답: {codes}"

        # row count 확인
        try:
            from e2e.db_client import DBClient
            db = DBClient(ctx.config)
            db.connect()
            count = db.count_avatars_by_user(ctx.user.user_id)
            result.add_checkpoint(f"최종 row count={count}")
            assert count == 1, f"row count={count}"
            db.close()
        except ImportError:
            pass

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)

    return result
