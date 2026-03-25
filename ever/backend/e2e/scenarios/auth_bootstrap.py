"""AUTH / BOOT 시나리오: 인증 및 부트스트랩 검증."""

from __future__ import annotations

from e2e.context import RunContext, ScenarioResult, ScenarioStatus, UserContext
from e2e.http_client import APIClient
from e2e.registry import scenario

# 공통 테스트 비밀번호 (정책: 8자 이상)
_TEST_PASSWORD = "E2eTestPass99!"

# Admin seed 크레덴셜
_ADMIN_EMAIL = "admin@ever.com"
_ADMIN_PASSWORD = "admin1234!"


def _register_verify_login(
    client: APIClient,
    email: str,
    password: str,
    name: str,
    result: ScenarioResult,
) -> str | None:
    """register → verify → login 공통 흐름. 성공 시 access_token 반환."""
    # register
    r = client.register(email=email, password=password, name=name)
    if r.status_code != 201:
        result.status = ScenarioStatus.FAILED
        result.message = f"register failed: {r.status_code} {r.text[:200]}"
        return None
    body = r.json()
    token = body.get("e2e_verify_token")
    if not token:
        result.status = ScenarioStatus.FAILED
        result.message = "e2e_verify_token 미노출"
        return None
    result.add_checkpoint("register OK")

    # verify
    r = client.verify_email(token)
    if r.status_code not in (200, 303, 307):
        result.status = ScenarioStatus.FAILED
        result.message = f"verify failed: {r.status_code}"
        return None
    result.add_checkpoint("verify OK")

    # login
    r = client.login(email=email, password=password)
    if r.status_code != 200:
        result.status = ScenarioStatus.FAILED
        result.message = f"login failed: {r.status_code} {r.text[:200]}"
        return None
    login_body = r.json()
    access_token = login_body.get("access_token")
    if not access_token:
        result.status = ScenarioStatus.FAILED
        result.message = "access_token 없음"
        return None
    result.add_checkpoint(f"login OK (role={login_body['user'].get('role')})")
    return access_token


# ── AUTH-001: 미인증 로그인 차단 ──


@scenario(
    id="AUTH-001",
    name="미인증 이메일 로그인 차단",
    phase="P2",
    depends_on=["ENV-001"],
    tags=["auth", "error"],
)
def test_unverified_login_blocked(ctx: RunContext) -> ScenarioResult:
    """이메일 인증 전 로그인 시도 → 403."""
    result = ScenarioResult(scenario_id="AUTH-001", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        email = ctx.make_email("auth001")

        # register만 하고 verify 안 함
        r = client.register(email=email, password=_TEST_PASSWORD, name="Auth001")
        assert r.status_code == 201, f"register: {r.status_code}"
        result.add_checkpoint("register OK (미인증 상태)")

        # 미인증 상태로 로그인 시도
        r = client.login(email=email, password=_TEST_PASSWORD)
        assert r.status_code == 403, f"expected 403, got {r.status_code}"
        result.add_checkpoint("미인증 로그인 403 확인")
        result.message = "미인증 로그인 차단 정상"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


# ── AUTH-002: register-verify-login 정상 흐름 ──


@scenario(
    id="AUTH-002",
    name="register-verify-login 성공",
    phase="P2",
    depends_on=["ENV-001"],
    tags=["auth"],
)
def test_register_verify_login(ctx: RunContext) -> ScenarioResult:
    """정상 유저 register → verify → login. ctx.user에 저장."""
    result = ScenarioResult(scenario_id="AUTH-002", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        email = ctx.make_email("user")
        name = ctx.make_name("User")

        access_token = _register_verify_login(
            client, email, _TEST_PASSWORD, name, result,
        )
        if access_token is None:
            return result  # 이미 FAILED 상태

        # ctx에 유저 정보 저장
        client.set_token(access_token)
        r = client.login(email=email, password=_TEST_PASSWORD)
        user_data = r.json()["user"]

        ctx.user = UserContext(
            email=email,
            password=_TEST_PASSWORD,
            user_id=user_data["id"],
            token=access_token,
            role=user_data.get("role", "user"),
        )
        result.add_checkpoint(f"user_id={ctx.user.user_id}")
        result.message = "유저 생성 + 인증 완료"

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


# ── BOOT-001: vendor 온보딩 ──


@scenario(
    id="BOOT-001",
    name="self-service vendor 온보딩",
    phase="P2",
    depends_on=["AUTH-002"],
    tags=["boot", "vendor"],
)
def test_vendor_onboarding(ctx: RunContext) -> ScenarioResult:
    """일반 유저 → vendor 전환 + brand 생성. ctx.vendor에 저장."""
    result = ScenarioResult(scenario_id="BOOT-001", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        # 새 유저 생성 (vendor 전용)
        email = ctx.make_email("vendor")
        name = ctx.make_name("Vendor")
        access_token = _register_verify_login(
            client, email, _TEST_PASSWORD, name, result,
        )
        if access_token is None:
            return result

        client.set_token(access_token)

        # vendor onboarding
        brand_name = ctx.make_name("Brand")
        r = client.vendor_onboarding(brand_name)
        assert r.status_code == 201, f"onboarding: {r.status_code} {r.text[:200]}"
        body = r.json()

        user_resp = body["user"]
        brand_resp = body["brand"]
        assert user_resp["role"] == "vendor", f"role: {user_resp['role']}"
        assert brand_resp["name"] == brand_name, f"brand_name mismatch"

        brand_id = brand_resp["id"]
        result.add_checkpoint(f"vendor role 확인, brand_id={brand_id}")

        # 로그인 갱신 (role이 바뀌었으므로 새 토큰)
        r = client.login(email=email, password=_TEST_PASSWORD)
        assert r.status_code == 200
        new_token = r.json()["access_token"]
        new_user = r.json()["user"]

        ctx.vendor = UserContext(
            email=email,
            password=_TEST_PASSWORD,
            user_id=new_user["id"],
            token=new_token,
            role="vendor",
            brand_id=brand_id,
        )
        result.add_checkpoint(f"vendor token 갱신 완료")
        result.message = f"vendor 온보딩 성공 (brand={brand_id[:8]}...)"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


# ── BOOT-002: admin 브랜드 생성 ──


@scenario(
    id="BOOT-002",
    name="admin 로그인 + 브랜드 생성",
    phase="P2",
    depends_on=["ENV-001"],
    tags=["boot", "admin"],
)
def test_admin_brand_create(ctx: RunContext) -> ScenarioResult:
    """admin seed 계정 로그인 + POST /brands 검증. ctx.admin에 저장."""
    result = ScenarioResult(scenario_id="BOOT-002", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        # admin 로그인
        r = client.login(email=_ADMIN_EMAIL, password=_ADMIN_PASSWORD)
        assert r.status_code == 200, f"admin login: {r.status_code} {r.text[:200]}"
        body = r.json()
        admin_token = body["access_token"]
        admin_user = body["user"]
        assert admin_user["role"] == "admin", f"role: {admin_user['role']}"

        ctx.admin = UserContext(
            email=_ADMIN_EMAIL,
            password=_ADMIN_PASSWORD,
            user_id=admin_user["id"],
            token=admin_token,
            role="admin",
        )
        result.add_checkpoint(f"admin login OK (id={admin_user['id'][:8]}...)")

        # admin으로 브랜드 직접 생성
        client.set_token(admin_token)
        brand_name = ctx.make_name("AdminBrand")
        r = client.post("/api/v1/brands/", json={"name": brand_name})
        assert r.status_code == 201, f"brand create: {r.status_code} {r.text[:200]}"
        brand = r.json()
        assert brand["name"] == brand_name
        result.add_checkpoint(f"admin brand 생성 OK (id={brand['id'][:8]}...)")

        result.message = "admin 인증 + 브랜드 생성 정상"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result
