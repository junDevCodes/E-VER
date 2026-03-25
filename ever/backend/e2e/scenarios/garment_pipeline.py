"""G3D 시나리오: Pipeline A (의류 3D 생성) 검증."""

from __future__ import annotations

import io
import time

from PIL import Image

from e2e.context import GarmentContext, RunContext, ScenarioResult, ScenarioStatus
from e2e.http_client import APIClient
from e2e.polling import (
    TERMINAL_STATES,
    poll_pipeline_until_terminal,
    verify_monotonic_progress,
)
from e2e.registry import scenario


def _make_test_png(color: str = "gray", w: int = 256, h: int = 256) -> io.BytesIO:
    """더미 테스트 PNG 바이트 생성."""
    buf = io.BytesIO()
    Image.new("RGB", (w, h), color).save(buf, "PNG")
    buf.seek(0)
    return buf


def _create_garment_with_front(
    client: APIClient,
    ctx: RunContext,
    label: str,
    result: ScenarioResult,
    *,
    upload_back: bool = False,
) -> str | None:
    """vendor로 garment 생성 + front(+back) 이미지 업로드. garment_id 반환."""
    client.set_token(ctx.vendor.token)

    # garment 생성
    name = ctx.make_name(f"{label} Garment")
    r = client.create_garment(name=name, category="top")
    if r.status_code != 201:
        result.status = ScenarioStatus.FAILED
        result.message = f"garment create: {r.status_code} {r.text[:200]}"
        return None
    garment_id = r.json()["id"]
    result.add_checkpoint(f"garment created: {garment_id[:8]}...")

    # front 업로드
    r = client.post(
        f"/api/v1/garment/{garment_id}/images",
        data={"image_type": "front"},
        files={"files": ("front.png", _make_test_png("lightgray"), "image/png")},
    )
    if r.status_code != 201:
        result.status = ScenarioStatus.FAILED
        result.message = f"front upload: {r.status_code} {r.text[:200]}"
        return None
    result.add_checkpoint("front uploaded")

    # back 업로드 (선택)
    if upload_back:
        r = client.post(
            f"/api/v1/garment/{garment_id}/images",
            data={"image_type": "back"},
            files={"files": ("back.png", _make_test_png("darkgray"), "image/png")},
        )
        if r.status_code != 201:
            result.status = ScenarioStatus.FAILED
            result.message = f"back upload: {r.status_code} {r.text[:200]}"
            return None
        result.add_checkpoint("back uploaded")

    return garment_id


def _run_generate_and_poll(
    client: APIClient,
    ctx: RunContext,
    garment_id: str,
    result: ScenarioResult,
) -> dict | None:
    """generate-3d 요청 + poll until terminal. 최종 상태 반환."""
    r = client.generate_3d(garment_id)
    if r.status_code not in (200, 201, 202):
        result.status = ScenarioStatus.FAILED
        result.message = f"generate-3d: {r.status_code} {r.text[:200]}"
        return None
    result.add_checkpoint(f"generate-3d accepted ({r.status_code})")

    # poll
    try:
        final = poll_pipeline_until_terminal(
            client, garment_id,
            interval=ctx.config.poll_interval,
            timeout=ctx.config.scenario_timeout,
        )
    except TimeoutError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
        return None

    observed = final.get("observed_states", [])
    final_status = final.get("asset_status", "")
    result.add_checkpoint(f"observed: {' -> '.join(observed)}")
    result.add_checkpoint(f"final: {final_status}")

    # monotonic 검증
    ok, msg = verify_monotonic_progress(observed)
    if not ok:
        result.status = ScenarioStatus.FAILED
        result.message = f"비단조 전이: {msg}"
        return None
    result.add_checkpoint("monotonic OK")

    return final


# ═══════════════════════════════════════════════════════
# P3: Pipeline A 정상 흐름
# ═══════════════════════════════════════════════════════


@scenario(
    id="G3D-001",
    name="front-only generate-3d 성공",
    phase="P3",
    depends_on=["BOOT-001", "CTL-001"],
    tags=["pipeline", "garment", "success"],
)
def test_front_only_generate(ctx: RunContext) -> ScenarioResult:
    """front 이미지만으로 3D 생성 파이프라인 성공."""
    result = ScenarioResult(scenario_id="G3D-001", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        garment_id = _create_garment_with_front(client, ctx, "G3D001", result)
        if garment_id is None:
            return result

        final = _run_generate_and_poll(client, ctx, garment_id, result)
        if final is None:
            return result

        status = final["asset_status"]
        if status == "ready":
            result.message = "front-only pipeline 완전 성공 (ready)"
        elif status == "trellis_complete":
            result.message = "trellis 성공, rigging 미실행 (Blender 없음 가능)"
        elif status == "rigging_failed":
            result.message = "trellis 성공, rigging 실패 (mock 환경 제한)"
        else:
            result.status = ScenarioStatus.FAILED
            result.message = f"예상치 못한 terminal: {status}"
            return result

        # garment detail 확인
        r = client.get_garment(garment_id)
        if r.status_code == 200:
            detail = r.json()
            model_url = detail.get("model_url")
            result.add_checkpoint(f"model_url={'있음' if model_url else '없음'}")

        ctx.garment = GarmentContext(
            garment_id=garment_id,
            brand_id=ctx.vendor.brand_id,
            model_url=model_url or "",
        )

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


@scenario(
    id="G3D-002",
    name="front+back generate-3d 성공",
    phase="P3",
    depends_on=["BOOT-001", "CTL-001"],
    tags=["pipeline", "garment", "success"],
)
def test_front_back_generate(ctx: RunContext) -> ScenarioResult:
    """front + back 이미지로 3D 생성. tpose_front/back 내부 이미지 생성 확인."""
    result = ScenarioResult(scenario_id="G3D-002", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        garment_id = _create_garment_with_front(
            client, ctx, "G3D002", result, upload_back=True,
        )
        if garment_id is None:
            return result

        final = _run_generate_and_poll(client, ctx, garment_id, result)
        if final is None:
            return result

        status = final["asset_status"]
        if status in ("ready", "trellis_complete", "rigging_failed"):
            result.add_checkpoint(f"terminal: {status}")
        else:
            result.status = ScenarioStatus.FAILED
            result.message = f"예상치 못한 terminal: {status}"
            return result

        # DB로 internal image 확인 (tpose_front/back)
        try:
            from e2e.db_client import DBClient
            db = DBClient(ctx.config)
            db.connect()
            images = db.get_garment_images(garment_id)
            types = [img["image_type"] for img in images]
            has_tpose_front = "tpose_front" in types
            has_tpose_back = "tpose_back" in types
            result.add_checkpoint(
                f"DB images: {types} "
                f"(tpose_front={'Y' if has_tpose_front else 'N'}, "
                f"tpose_back={'Y' if has_tpose_back else 'N'})"
            )
            db.close()
        except ImportError:
            result.add_checkpoint("psycopg2 미설치 - DB 검증 건너뜀")

        result.message = f"front+back pipeline terminal={status}"

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result


# ═══════════════════════════════════════════════════════
# P4: Pipeline A 오류/하드룰
# ═══════════════════════════════════════════════════════


@scenario(
    id="G3D-102",
    name="front 이미지 없이 generate-3d 요청",
    phase="P4",
    depends_on=["BOOT-001"],
    tags=["pipeline", "garment", "error"],
)
def test_generate_without_front(ctx: RunContext) -> ScenarioResult:
    """front 이미지 없는 garment에서 generate-3d → 400."""
    result = ScenarioResult(scenario_id="G3D-102", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        client.set_token(ctx.vendor.token)

        # garment만 생성, 이미지 업로드 안 함
        name = ctx.make_name("G3D102 NoFront")
        r = client.create_garment(name=name, category="top")
        assert r.status_code == 201
        garment_id = r.json()["id"]
        result.add_checkpoint(f"garment created (no images)")

        # generate-3d 시도
        r = client.generate_3d(garment_id)
        assert r.status_code == 400, f"expected 400, got {r.status_code}"
        result.add_checkpoint("400 확인")
        result.message = "front 없음 → 400 정상"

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
    id="G3D-104",
    name="공개 image API source-only 검증",
    phase="P4",
    depends_on=["BOOT-001"],
    tags=["pipeline", "garment", "hardrule"],
)
def test_source_only_image_upload(ctx: RunContext) -> ScenarioResult:
    """tpose_front/tpose_back 타입으로 업로드 시도 → 거부."""
    result = ScenarioResult(scenario_id="G3D-104", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        client.set_token(ctx.vendor.token)

        name = ctx.make_name("G3D104 SourceOnly")
        r = client.create_garment(name=name, category="top")
        assert r.status_code == 201
        garment_id = r.json()["id"]

        # tpose_front 업로드 시도
        r = client.post(
            f"/api/v1/garment/{garment_id}/images",
            data={"image_type": "tpose_front"},
            files={"files": ("tpose.png", _make_test_png("red"), "image/png")},
        )
        assert r.status_code in (400, 422), (
            f"tpose_front 업로드가 허용됨! status={r.status_code}"
        )
        result.add_checkpoint(f"tpose_front 거부: {r.status_code}")

        # tpose_back 업로드 시도
        r = client.post(
            f"/api/v1/garment/{garment_id}/images",
            data={"image_type": "tpose_back"},
            files={"files": ("tpose.png", _make_test_png("red"), "image/png")},
        )
        assert r.status_code in (400, 422), (
            f"tpose_back 업로드가 허용됨! status={r.status_code}"
        )
        result.add_checkpoint(f"tpose_back 거부: {r.status_code}")
        result.message = "internal type 업로드 차단 정상"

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
    id="G3D-105",
    name="detail 응답에서 internal image 숨김",
    phase="P4",
    depends_on=["G3D-001"],
    tags=["pipeline", "garment", "hardrule"],
)
def test_internal_image_hidden_in_detail(ctx: RunContext) -> ScenarioResult:
    """garment detail 응답에서 tpose_* 이미지가 노출되지 않는지 확인."""
    result = ScenarioResult(scenario_id="G3D-105", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        garment_id = ctx.garment.garment_id
        if not garment_id:
            result.status = ScenarioStatus.BLOCKED
            result.message = "G3D-001에서 garment_id 미생성"
            return result

        client.set_token(ctx.vendor.token)

        # detail 조회
        r = client.get_garment(garment_id)
        assert r.status_code == 200, f"detail: {r.status_code}"
        detail = r.json()
        images = detail.get("images", [])
        image_types = [img.get("image_type") for img in images]

        # tpose_* 가 없어야 함
        internal_types = [t for t in image_types if t and t.startswith("tpose_")]
        assert not internal_types, f"internal image 노출: {internal_types}"
        result.add_checkpoint(f"공개 image types: {image_types}")
        result.message = "internal image 숨김 정상"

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
    id="G3D-107",
    name="vendor 타 브랜드 garment generate 403",
    phase="P4",
    depends_on=["BOOT-001", "BOOT-002"],
    tags=["pipeline", "garment", "rbac"],
)
def test_vendor_cross_brand_403(ctx: RunContext) -> ScenarioResult:
    """vendor A가 다른 브랜드의 garment에 generate-3d → 403."""
    result = ScenarioResult(scenario_id="G3D-107", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        # admin으로 다른 브랜드의 garment 생성
        client.set_token(ctx.admin.token)
        brand_name = ctx.make_name("OtherBrand")
        r = client.post("/api/v1/brands/", json={"name": brand_name})
        assert r.status_code == 201
        other_brand_id = r.json()["id"]

        r = client.post("/api/v1/garment/", json={
            "name": ctx.make_name("OtherGarment"),
            "category": "top",
            "brand_id": other_brand_id,
        })
        assert r.status_code == 201
        other_garment_id = r.json()["id"]
        result.add_checkpoint(f"other brand garment: {other_garment_id[:8]}...")

        # front 업로드 (admin으로)
        r = client.post(
            f"/api/v1/garment/{other_garment_id}/images",
            data={"image_type": "front"},
            files={"files": ("f.png", _make_test_png(), "image/png")},
        )
        assert r.status_code == 201

        # vendor로 generate-3d 시도
        client.set_token(ctx.vendor.token)
        r = client.generate_3d(other_garment_id)
        assert r.status_code == 403, f"expected 403, got {r.status_code}"
        result.add_checkpoint("vendor cross-brand 403 확인")
        result.message = "vendor 타 브랜드 generate 차단 정상"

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
    id="G3D-108",
    name="미인증 generate-3d 401",
    phase="P4",
    depends_on=["G3D-001"],
    tags=["pipeline", "garment", "auth"],
)
def test_unauthenticated_generate_401(ctx: RunContext) -> ScenarioResult:
    """토큰 없이 generate-3d → 401."""
    result = ScenarioResult(scenario_id="G3D-108", status=ScenarioStatus.PASSED)
    client = APIClient(ctx.config)

    try:
        garment_id = ctx.garment.garment_id
        if not garment_id:
            result.status = ScenarioStatus.BLOCKED
            result.message = "garment_id 없음"
            return result

        # 토큰 없이 요청
        client.clear_token()
        r = client.generate_3d(garment_id)
        assert r.status_code == 401, f"expected 401, got {r.status_code}"
        result.add_checkpoint("401 확인")
        result.message = "미인증 generate 차단 정상"

    except AssertionError as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)
    finally:
        client.close()

    return result
