"""CTL 시나리오: auto-trigger / scanner 비활성 검증."""

from __future__ import annotations

import time

from e2e.context import RunContext, ScenarioResult, ScenarioStatus
from e2e.http_client import APIClient
from e2e.registry import scenario


@scenario(
    id="CTL-001",
    name="front 업로드 auto-trigger 비활성 확인",
    phase="P1",
    depends_on=["ENV-001"],
    tags=["control"],
)
def test_auto_trigger_disabled(ctx: RunContext) -> ScenarioResult:
    """front 이미지 업로드 후 asset_status가 uploaded로 유지되는지 확인.

    AUTO_PIPELINE_ON_FRONT_UPLOAD=false 환경에서 실행.
    """
    result = ScenarioResult(scenario_id="CTL-001", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        # vendor가 아직 없으면 이 시나리오는 P2 이후에 쓸 vendor가 필요.
        # 여기서는 admin으로 garment 생성 (brand_id 필요).
        # admin 로그인
        r = client.login(email="admin@ever.com", password="admin1234!")
        assert r.status_code == 200, f"admin login: {r.status_code}"
        admin_token = r.json()["access_token"]
        client.set_token(admin_token)
        result.add_checkpoint("admin login OK")

        # admin으로 브랜드 생성
        brand_name = ctx.make_name("CTL001Brand")
        r = client.post("/api/v1/brands/", json={"name": brand_name})
        assert r.status_code == 201, f"brand create: {r.status_code}"
        brand_id = r.json()["id"]
        result.add_checkpoint(f"brand created: {brand_id[:8]}...")

        # garment 생성
        garment_name = ctx.make_name("CTL001Garment")
        r = client.post("/api/v1/garment/", json={
            "name": garment_name,
            "category": "top",
            "brand_id": brand_id,
        })
        assert r.status_code == 201, f"garment create: {r.status_code}"
        garment_id = r.json()["id"]
        initial_status = r.json()["asset_status"]
        assert initial_status == "uploaded", f"initial status: {initial_status}"
        result.add_checkpoint(f"garment created: {garment_id[:8]}..., status=uploaded")

        # front 이미지 업로드 (더미 이미지)
        import io
        from PIL import Image
        buf = io.BytesIO()
        Image.new("RGB", (100, 100), "gray").save(buf, "PNG")
        buf.seek(0)

        r = client.post(
            f"/api/v1/garment/{garment_id}/images",
            data={"image_type": "front"},
            files={"files": ("test_front.png", buf, "image/png")},
        )
        assert r.status_code == 201, f"image upload: {r.status_code} {r.text[:200]}"
        result.add_checkpoint("front image uploaded")

        # 잠시 대기 후 상태 확인 — auto-trigger off이면 uploaded 유지
        time.sleep(2)
        r = client.get_pipeline_status(garment_id)
        assert r.status_code == 200, f"pipeline status: {r.status_code}"
        status_body = r.json()
        assert status_body["asset_status"] == "uploaded", (
            f"auto-trigger가 동작함! status={status_body['asset_status']}"
        )
        result.add_checkpoint(f"2초 후 status=uploaded 유지 확인")
        result.message = "auto-trigger 비활성 정상"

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
    id="CTL-002",
    name="background scanner 비활성 확인",
    phase="P1",
    depends_on=["CTL-001"],
    tags=["control"],
)
def test_scanner_disabled(ctx: RunContext) -> ScenarioResult:
    """uploaded 상태 garment가 scanner에 의해 자동 기동되지 않는지 확인.

    BACKGROUND_SCANNER_ENABLED=false 환경에서 실행.
    CTL-001보다 더 긴 대기 시간으로 검증.
    """
    result = ScenarioResult(scenario_id="CTL-002", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        # admin 로그인 + brand + garment + front 업로드 (CTL-001과 동일 패턴)
        r = client.login(email="admin@ever.com", password="admin1234!")
        assert r.status_code == 200
        client.set_token(r.json()["access_token"])

        brand_name = ctx.make_name("CTL002Brand")
        r = client.post("/api/v1/brands/", json={"name": brand_name})
        assert r.status_code == 201
        brand_id = r.json()["id"]

        garment_name = ctx.make_name("CTL002Garment")
        r = client.post("/api/v1/garment/", json={
            "name": garment_name, "category": "top", "brand_id": brand_id,
        })
        assert r.status_code == 201
        garment_id = r.json()["id"]
        result.add_checkpoint(f"garment: {garment_id[:8]}...")

        # front 업로드
        import io
        from PIL import Image
        buf = io.BytesIO()
        Image.new("RGB", (100, 100), "blue").save(buf, "PNG")
        buf.seek(0)

        r = client.post(
            f"/api/v1/garment/{garment_id}/images",
            data={"image_type": "front"},
            files={"files": ("test_front.png", buf, "image/png")},
        )
        assert r.status_code == 201
        result.add_checkpoint("front uploaded")

        # 스캐너 주기(기본 60초)보다 짧지만 의미있는 대기
        wait = 10
        result.add_checkpoint(f"{wait}초 대기 시작...")
        time.sleep(wait)

        r = client.get_pipeline_status(garment_id)
        assert r.status_code == 200
        status = r.json()["asset_status"]
        assert status == "uploaded", f"scanner가 동작함! status={status}"
        result.add_checkpoint(f"{wait}초 후 status=uploaded 유지")
        result.message = "scanner 비활성 정상"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result
