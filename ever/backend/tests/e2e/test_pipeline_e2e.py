"""E2E 파이프라인 오케스트레이션 테스트.

mock GPU 서비스(ASGI app)를 httpx로 직접 호출하여
colab_api.py 공통 클라이언트 전체 체인을 GPU 없이 검증한다.
"""

from __future__ import annotations

import struct
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from tests.e2e.mock_gpu_services import (
    API_KEY,
    trellis_app,
    unirig_app,
    masking_app,
    vton_app,
)


def _make_glb_bytes(size: int = 128) -> bytes:
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    return header + (b"\x00" * max(0, size - len(header)))


def _make_jpeg_bytes() -> bytes:
    return b"\xff\xd8\xff\xe0" + b"\x00" * 100 + b"\xff\xd9"


BASE_URL = "http://mock-service"


# ── 1. 서비스별 health check (직접 ASGI) ──────────────────────────


@pytest.mark.asyncio
async def test_trellis_health():
    """Trellis mock /health가 contract를 따르는지 확인한다."""
    transport = httpx.ASGITransport(app=trellis_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.get("/health", headers={"X-API-Key": API_KEY})
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["service"] == "trellis"
    assert data["model_ready"] is True
    assert "service_instance_id" in data


@pytest.mark.asyncio
async def test_unirig_health():
    transport = httpx.ASGITransport(app=unirig_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.get("/health", headers={"X-API-Key": API_KEY})
    data = resp.json()
    assert data["service"] == "unirig"
    assert data["model_ready"] is True


@pytest.mark.asyncio
async def test_masking_health():
    transport = httpx.ASGITransport(app=masking_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.get("/health", headers={"X-API-Key": API_KEY})
    data = resp.json()
    assert data["service"] == "masking"
    assert data["model_ready"] is True


@pytest.mark.asyncio
async def test_vton_health():
    transport = httpx.ASGITransport(app=vton_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.get("/health", headers={"X-API-Key": API_KEY})
    data = resp.json()
    assert data["service"] == "vton_flux"
    assert data["model_ready"] is True


# ── 2. 인증 실패 ──────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_health_rejects_bad_key():
    """잘못된 API key는 401을 반환한다."""
    transport = httpx.ASGITransport(app=trellis_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.get("/health", headers={"X-API-Key": "wrong"})
    assert resp.status_code == 401


# ── 3. Trellis submit → poll → download (직접 ASGI) ──────────────


@pytest.mark.asyncio
async def test_trellis_full_flow():
    """Trellis: 이미지 제출 → task 상태 조회 → 결과 다운로드."""
    transport = httpx.ASGITransport(app=trellis_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        # Submit
        resp = await client.post(
            "/generate",
            headers={"X-API-Key": API_KEY},
            files={"image": ("test.jpg", _make_jpeg_bytes(), "image/jpeg")},
        )
        assert resp.status_code == 202
        submit_data = resp.json()
        task_id = submit_data["task_id"]
        assert "status_url" in submit_data

        # Poll
        resp = await client.get(
            f"/tasks/{task_id}", headers={"X-API-Key": API_KEY}
        )
        assert resp.status_code == 200
        task_data = resp.json()
        assert task_data["status"] == "completed"
        assert "result" in task_data
        assert task_data["result"]["size_bytes"] > 0

        # Download
        resp = await client.get(
            f"/tasks/{task_id}/result", headers={"X-API-Key": API_KEY}
        )
        assert resp.status_code == 200
        assert resp.content[:4] == b"glTF"


# ── 4. UniRig submit → poll → download ───────────────────────────


@pytest.mark.asyncio
async def test_unirig_full_flow():
    """UniRig: GLB 제출 → 리깅된 GLB 다운로드."""
    transport = httpx.ASGITransport(app=unirig_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.post(
            "/auto_rig",
            headers={"X-API-Key": API_KEY},
            files={"input_glb": ("input.glb", _make_glb_bytes(), "model/gltf-binary")},
        )
        assert resp.status_code == 202
        task_id = resp.json()["task_id"]

        resp = await client.get(
            f"/tasks/{task_id}", headers={"X-API-Key": API_KEY}
        )
        assert resp.json()["status"] == "completed"

        resp = await client.get(
            f"/tasks/{task_id}/result", headers={"X-API-Key": API_KEY}
        )
        assert resp.content[:4] == b"glTF"


# ── 5. Masking submit → poll → download ──────────────────────────


@pytest.mark.asyncio
async def test_masking_full_flow():
    """Masking: 리깅된 GLB → 마스킹된 GLB."""
    transport = httpx.ASGITransport(app=masking_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.post(
            "/mask_clothing",
            headers={"X-API-Key": API_KEY},
            files={"input_glb": ("rigged.glb", _make_glb_bytes(), "model/gltf-binary")},
        )
        assert resp.status_code == 202
        task_id = resp.json()["task_id"]

        resp = await client.get(
            f"/tasks/{task_id}/result", headers={"X-API-Key": API_KEY}
        )
        assert resp.content[:4] == b"glTF"


# ── 6. VTON generate + analyze ───────────────────────────────────


@pytest.mark.asyncio
async def test_vton_generate_flow():
    """VTON: 사람 사진 → 착장 JPEG."""
    transport = httpx.ASGITransport(app=vton_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.post(
            "/generate",
            headers={"X-API-Key": API_KEY},
            files={"person_image": ("person.jpg", _make_jpeg_bytes(), "image/jpeg")},
        )
        assert resp.status_code == 202
        task_id = resp.json()["task_id"]

        resp = await client.get(
            f"/tasks/{task_id}/result", headers={"X-API-Key": API_KEY}
        )
        assert resp.content[:2] == b"\xff\xd8"


@pytest.mark.asyncio
async def test_vton_analyze_sync():
    """VTON /analyze 동기 엔드포인트."""
    transport = httpx.ASGITransport(app=vton_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.post(
            "/analyze",
            headers={"X-API-Key": API_KEY},
            files={"person_image": ("person.jpg", _make_jpeg_bytes(), "image/jpeg")},
        )
    assert resp.status_code == 200
    data = resp.json()
    assert "body_type" in data
    assert "fit_score" in data


# ── 7. 전체 체인: Trellis → UniRig → Masking (ASGI 직접) ─────────


@pytest.mark.asyncio
async def test_full_chain_trellis_unirig_masking():
    """Trellis→UniRig→Masking 전체 수동 체인을 검증한다."""

    # Step 1: Trellis — 이미지 → GLB
    t_transport = httpx.ASGITransport(app=trellis_app)
    async with httpx.AsyncClient(transport=t_transport, base_url=BASE_URL) as client:
        resp = await client.post(
            "/generate",
            headers={"X-API-Key": API_KEY},
            files={"image": ("test.jpg", _make_jpeg_bytes(), "image/jpeg")},
        )
        task_id = resp.json()["task_id"]
        resp = await client.get(
            f"/tasks/{task_id}/result", headers={"X-API-Key": API_KEY}
        )
        trellis_glb = resp.content
    assert trellis_glb[:4] == b"glTF"

    # Step 2: UniRig — GLB → rigged GLB
    u_transport = httpx.ASGITransport(app=unirig_app)
    async with httpx.AsyncClient(transport=u_transport, base_url=BASE_URL) as client:
        resp = await client.post(
            "/auto_rig",
            headers={"X-API-Key": API_KEY},
            files={"input_glb": ("trellis.glb", trellis_glb, "model/gltf-binary")},
        )
        task_id = resp.json()["task_id"]
        resp = await client.get(
            f"/tasks/{task_id}/result", headers={"X-API-Key": API_KEY}
        )
        rigged_glb = resp.content
    assert rigged_glb[:4] == b"glTF"

    # Step 3: Masking — rigged GLB → masked GLB
    m_transport = httpx.ASGITransport(app=masking_app)
    async with httpx.AsyncClient(transport=m_transport, base_url=BASE_URL) as client:
        resp = await client.post(
            "/mask_clothing",
            headers={"X-API-Key": API_KEY},
            files={"input_glb": ("rigged.glb", rigged_glb, "model/gltf-binary")},
        )
        task_id = resp.json()["task_id"]
        resp = await client.get(
            f"/tasks/{task_id}/result", headers={"X-API-Key": API_KEY}
        )
        masked_glb = resp.content
    assert masked_glb[:4] == b"glTF"
    assert len(masked_glb) > 0


# ── 8. colab_api.submit_and_wait 통합 (ASGI transport 패치) ──────


@pytest.mark.asyncio
async def test_colab_api_submit_and_wait_with_mock():
    """colab_api.submit_and_wait가 mock Trellis와 정상 동작하는지 검증한다."""
    from app.services import colab_api

    transport = httpx.ASGITransport(app=trellis_app)

    with tempfile.TemporaryDirectory() as tmpdir:
        dest = Path(tmpdir) / "output.glb"

        # colab_api 내부의 httpx.AsyncClient를 mock transport로 패치
        original_async_client = httpx.AsyncClient

        def patched_client(**kwargs):
            kwargs.pop("timeout", None)
            kwargs.pop("follow_redirects", None)
            return original_async_client(
                transport=transport, base_url=BASE_URL, **kwargs
            )

        with patch("app.services.colab_api.httpx.AsyncClient", side_effect=patched_client):
            result_path, task_resp = await colab_api.submit_and_wait(
                BASE_URL,
                API_KEY,
                "/generate",
                dest,
                files={"image": ("test.jpg", _make_jpeg_bytes(), "image/jpeg")},
                poll_interval_seconds=0.1,
                task_timeout_seconds=5,
            )

        assert result_path.exists()
        assert result_path.read_bytes()[:4] == b"glTF"
        assert task_resp["status"] == "completed"


# ── 9. task 404 ──────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_task_404():
    """존재하지 않는 task_id는 404를 반환한다."""
    transport = httpx.ASGITransport(app=trellis_app)
    async with httpx.AsyncClient(transport=transport, base_url=BASE_URL) as client:
        resp = await client.get(
            "/tasks/nonexistent-id", headers={"X-API-Key": API_KEY}
        )
    assert resp.status_code == 404


import tempfile
