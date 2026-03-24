"""AI 파이프라인 수동 테스트 스크립트.

Colab Gradio URL을 넣고 실행하면 3개 파이프라인을 순서대로 테스트한다.
dev 머지용이 아닌 개인 검증용.

사용법:
    python scripts/test_pipeline_manual.py

환경변수 또는 아래 URL을 직접 수정해서 사용:
    FLUX_TPOSE_URL=https://xxx.gradio.live
    TRELLIS_GRADIO_URL=https://yyy.gradio.live
    SAM3D_URL=https://zzz.gradio.live
"""

import os
import sys
import time
import json
from pathlib import Path

# ── 설정 (여기에 Colab URL을 넣어라) ──────────────────────────

FLUX_TPOSE_URL = os.getenv("FLUX_TPOSE_URL", "")
TRELLIS_GRADIO_URL = os.getenv("TRELLIS_GRADIO_URL", "")
SAM3D_URL = os.getenv("SAM3D_URL", "")

# 테스트용 이미지 경로 (없으면 건너뜀)
TEST_GARMENT_IMAGE = os.getenv("TEST_GARMENT_IMAGE", "")  # 의류 정면 사진
TEST_BODY_PHOTO = os.getenv("TEST_BODY_PHOTO", "")        # 전신 사진

# ── 유틸 ──────────────────────────────────────────────────────

def _header(title: str) -> None:
    print(f"\n{'='*60}")
    print(f"  {title}")
    print(f"{'='*60}\n")


def _ok(msg: str) -> None:
    print(f"  [OK] {msg}")


def _fail(msg: str) -> None:
    print(f"  [FAIL] {msg}")


def _skip(msg: str) -> None:
    print(f"  [SKIP] {msg}")


def _elapsed(start: float) -> str:
    return f"{time.time() - start:.1f}s"


# ── 테스트 1: flux2-tpose ────────────────────────────────────

def test_flux_tpose():
    _header("1. flux2-tpose (/convert)")

    if not FLUX_TPOSE_URL:
        _skip("FLUX_TPOSE_URL 미설정")
        return False

    if not TEST_GARMENT_IMAGE or not Path(TEST_GARMENT_IMAGE).exists():
        _skip(f"TEST_GARMENT_IMAGE 없음: {TEST_GARMENT_IMAGE}")
        return False

    from gradio_client import Client, handle_file

    print(f"  URL: {FLUX_TPOSE_URL}")
    print(f"  입력: {TEST_GARMENT_IMAGE}")

    start = time.time()
    try:
        client = Client(FLUX_TPOSE_URL)
        result = client.predict(
            front_image=handle_file(TEST_GARMENT_IMAGE),
            back_image=None,
            api_name="/convert",
        )

        front_tpose = result[0]
        back_tpose = result[1]
        info = result[2] if len(result) > 2 else ""

        _ok(f"front_tpose: {front_tpose}")
        _ok(f"back_tpose: {back_tpose}")
        _ok(f"info: {info}")
        _ok(f"소요 시간: {_elapsed(start)}")

        if front_tpose and Path(str(front_tpose)).exists():
            size = Path(str(front_tpose)).stat().st_size
            _ok(f"front 파일 크기: {size:,} bytes")
        else:
            _fail("front_tpose 파일이 없음")
            return False

        return True

    except Exception as e:
        _fail(f"예외 발생: {e}")
        return False


# ── 테스트 2: TRELLIS.2 ─────────────────────────────────────

def test_trellis():
    _header("2. TRELLIS.2 (/generate)")

    if not TRELLIS_GRADIO_URL:
        _skip("TRELLIS_GRADIO_URL 미설정")
        return False

    if not TEST_GARMENT_IMAGE or not Path(TEST_GARMENT_IMAGE).exists():
        _skip(f"TEST_GARMENT_IMAGE 없음: {TEST_GARMENT_IMAGE}")
        return False

    from gradio_client import Client, handle_file

    print(f"  URL: {TRELLIS_GRADIO_URL}")
    print(f"  입력: {TEST_GARMENT_IMAGE}")

    start = time.time()
    try:
        client = Client(TRELLIS_GRADIO_URL)
        result = client.predict(
            handle_file(TEST_GARMENT_IMAGE),  # 0: input_image
            0,                                 # 1: seed
            True,                              # 2: randomize_seed
            12,                                # 3: steps
            7.5,                               # 4: ss_guidance
            7.5,                               # 5: slat_guidance
            1.0,                               # 6: tex_guidance
            300000,                            # 7: decimation_target
            2048,                              # 8: texture_size
            api_name="/generate",
        )

        glb_path = result[0]
        metadata = result[1] if len(result) > 1 else {}

        _ok(f"GLB: {glb_path}")
        _ok(f"metadata: {json.dumps(metadata, indent=2, ensure_ascii=False)}")
        _ok(f"소요 시간: {_elapsed(start)}")

        if glb_path and Path(str(glb_path)).exists():
            size = Path(str(glb_path)).stat().st_size
            _ok(f"GLB 파일 크기: {size:,} bytes ({size/1024:.0f} KB)")
        else:
            _fail("GLB 파일이 없음")
            return False

        return True

    except Exception as e:
        _fail(f"예외 발생: {e}")
        return False


# ── 테스트 3: SAM3D body-avatar ──────────────────────────────

def test_sam3d():
    _header("3. SAM3D body-avatar (/generate)")

    if not SAM3D_URL:
        _skip("SAM3D_URL 미설정")
        return False

    if not TEST_BODY_PHOTO or not Path(TEST_BODY_PHOTO).exists():
        _skip(f"TEST_BODY_PHOTO 없음: {TEST_BODY_PHOTO}")
        return False

    from gradio_client import Client, handle_file

    print(f"  URL: {SAM3D_URL}")
    print(f"  입력: {TEST_BODY_PHOTO}")

    start = time.time()
    try:
        client = Client(SAM3D_URL)
        result = client.predict(
            handle_file(TEST_BODY_PHOTO),
            api_name="/generate",
        )

        glb_file = result[0]
        metadata = result[1] if len(result) > 1 else None
        status_text = result[2] if len(result) > 2 else ""

        if glb_file is None:
            _fail(f"GLB None — status: {status_text}")
            return False

        _ok(f"GLB: {glb_file}")
        _ok(f"status: {status_text}")
        _ok(f"소요 시간: {_elapsed(start)}")

        if metadata:
            _ok(f"metadata: {json.dumps(metadata, indent=2, ensure_ascii=False)}")

        if Path(str(glb_file)).exists():
            size = Path(str(glb_file)).stat().st_size
            _ok(f"GLB 파일 크기: {size:,} bytes ({size/1024:.0f} KB)")
        else:
            _fail("GLB 파일이 없음")
            return False

        return True

    except Exception as e:
        _fail(f"예외 발생: {e}")
        return False


# ── 테스트 4: FastAPI 파이프라인 (서버가 돌아가고 있을 때) ───

def test_fastapi_generate_3d():
    _header("4. FastAPI generate-3d 통합 (선택)")

    api_base = os.getenv("API_BASE", "http://localhost:8000")
    token = os.getenv("API_TOKEN", "")

    if not token:
        _skip("API_TOKEN 미설정 — FastAPI 서버 테스트 건너뜀")
        return False

    if not TEST_GARMENT_IMAGE or not Path(TEST_GARMENT_IMAGE).exists():
        _skip("TEST_GARMENT_IMAGE 없음")
        return False

    import httpx

    headers = {"Authorization": f"Bearer {token}"}

    print(f"  API: {api_base}")

    # 1) garment 생성
    try:
        r = httpx.post(
            f"{api_base}/api/v1/garment/",
            headers=headers,
            json={"name": "파이프라인 테스트", "category": "top"},
        )
        if r.status_code != 201:
            _fail(f"garment 생성 실패: {r.status_code} {r.text[:200]}")
            return False

        garment_id = r.json()["id"]
        _ok(f"garment 생성: {garment_id}")

    except Exception as e:
        _fail(f"garment 생성 예외: {e}")
        return False

    # 2) front 이미지 업로드
    try:
        with open(TEST_GARMENT_IMAGE, "rb") as f:
            r = httpx.post(
                f"{api_base}/api/v1/garment/{garment_id}/images",
                headers=headers,
                data={"image_type": "front"},
                files={"files": ("front.png", f, "image/png")},
            )
        if r.status_code != 201:
            _fail(f"이미지 업로드 실패: {r.status_code} {r.text[:200]}")
            return False

        _ok(f"front 이미지 업로드 완료")

    except Exception as e:
        _fail(f"이미지 업로드 예외: {e}")
        return False

    # 3) generate-3d 요청
    try:
        r = httpx.post(
            f"{api_base}/api/v1/garment/{garment_id}/generate-3d",
            headers=headers,
            json={},
        )
        _ok(f"generate-3d 응답: {r.status_code}")
        print(f"  {json.dumps(r.json(), indent=2, ensure_ascii=False)}")
        return r.status_code == 202

    except Exception as e:
        _fail(f"generate-3d 예외: {e}")
        return False


def test_fastapi_body_avatar():
    _header("5. FastAPI body-avatar 통합 (선택)")

    api_base = os.getenv("API_BASE", "http://localhost:8000")
    token = os.getenv("API_TOKEN", "")

    if not token:
        _skip("API_TOKEN 미설정")
        return False

    if not TEST_BODY_PHOTO or not Path(TEST_BODY_PHOTO).exists():
        _skip("TEST_BODY_PHOTO 없음")
        return False

    import httpx

    headers = {"Authorization": f"Bearer {token}"}

    try:
        with open(TEST_BODY_PHOTO, "rb") as f:
            r = httpx.post(
                f"{api_base}/api/v1/body-avatars/generate",
                headers=headers,
                files={"photo": ("body.png", f, "image/png")},
                timeout=300,
            )
        _ok(f"body-avatar 응답: {r.status_code}")
        print(f"  {json.dumps(r.json(), indent=2, ensure_ascii=False)}")
        return r.status_code == 200

    except Exception as e:
        _fail(f"body-avatar 예외: {e}")
        return False


# ── 메인 ─────────────────────────────────────────────────────

def main():
    print("AI 파이프라인 수동 테스트")
    print(f"시각: {time.strftime('%Y-%m-%d %H:%M:%S')}")
    print()
    print("설정:")
    print(f"  FLUX_TPOSE_URL:    {FLUX_TPOSE_URL or '(미설정)'}")
    print(f"  TRELLIS_GRADIO_URL: {TRELLIS_GRADIO_URL or '(미설정)'}")
    print(f"  SAM3D_URL:         {SAM3D_URL or '(미설정)'}")
    print(f"  TEST_GARMENT_IMAGE: {TEST_GARMENT_IMAGE or '(미설정)'}")
    print(f"  TEST_BODY_PHOTO:   {TEST_BODY_PHOTO or '(미설정)'}")

    results = {}

    # Gradio 직접 테스트
    results["flux2-tpose"] = test_flux_tpose()
    results["trellis2"] = test_trellis()
    results["sam3d"] = test_sam3d()

    # FastAPI 통합 테스트 (서버 + 토큰 있을 때만)
    results["fastapi-generate-3d"] = test_fastapi_generate_3d()
    results["fastapi-body-avatar"] = test_fastapi_body_avatar()

    # 결과 요약
    _header("결과 요약")
    for name, ok in results.items():
        status = "PASS" if ok else ("SKIP" if ok is False and not any([
            FLUX_TPOSE_URL, TRELLIS_GRADIO_URL, SAM3D_URL
        ]) else "FAIL")
        print(f"  {name}: {status}")

    passed = sum(1 for v in results.values() if v is True)
    total = len(results)
    print(f"\n  {passed}/{total} passed")


if __name__ == "__main__":
    main()
