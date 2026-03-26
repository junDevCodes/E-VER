"""Colab Gradio 공통 호출 래퍼를 제공한다.

Client 생성부터 predict 종료까지 통째로 asyncio.to_thread()로 오프로드하고,
asyncio.wait_for()로 timeout을 관리한다.

download_files=False 옵션으로 raw FileData를 받아
백엔드가 직접 다운로드하는 경로도 지원한다.
"""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import tempfile
from pathlib import Path
from typing import Any

import httpx

logger = logging.getLogger(__name__)

# GLB 매직 바이트
_GLB_MAGIC = b"glTF"


def _predict_sync(
    url: str,
    *args: object,
    api_name: str,
    download_files: bool = True,
    httpx_kwargs: dict[str, Any] | None = None,
) -> tuple:
    """동기 환경에서 Gradio Client 생성 + predict를 실행한다.

    download_files=False이면 Gradio가 파일을 자동 다운로드하지 않고
    raw FileData dict를 반환한다.
    """
    from gradio_client import Client

    client = Client(url, download_files=download_files)
    return client.predict(*args, api_name=api_name)


async def predict_in_thread(
    url: str,
    *args: object,
    api_name: str,
    timeout_seconds: float,
    download_files: bool = True,
    httpx_kwargs: dict[str, Any] | None = None,
) -> tuple:
    """Gradio predict를 별도 스레드에서 실행하고 timeout을 적용한다.

    Args:
        url: Gradio 서버 URL.
        *args: predict에 전달할 positional 인자.
        api_name: Gradio endpoint 이름.
        timeout_seconds: 전체 타임아웃(초).
        download_files: False이면 raw FileData dict를 반환.
        httpx_kwargs: 미래 확장용.

    Returns:
        predict 결과 tuple.

    Raises:
        asyncio.TimeoutError: timeout 초과 시.
    """
    return await asyncio.wait_for(
        asyncio.to_thread(
            _predict_sync,
            url,
            *args,
            api_name=api_name,
            download_files=download_files,
            httpx_kwargs=httpx_kwargs,
        ),
        timeout=timeout_seconds,
    )


# ── raw FileData 처리 helper ────────────────────────────────────


def extract_gradio_file_url(
    file_data: Any,
    base_url: str,
) -> str | None:
    """Gradio raw FileData에서 다운로드 URL을 추출한다.

    Returns:
        완전한 다운로드 URL, 또는 추출 실패 시 None.
    """
    if file_data is None:
        return None

    # tuple/list → 첫 번째 요소
    if isinstance(file_data, (tuple, list)):
        if not file_data:
            return None
        return extract_gradio_file_url(file_data[0], base_url)

    # dict (FileData)
    if isinstance(file_data, dict):
        url = file_data.get("url")
        if url and isinstance(url, str) and url.startswith("http"):
            return url
        path = file_data.get("path") or file_data.get("name") or ""
        if path:
            return f"{base_url.rstrip('/')}/gradio_api/file={path}"
        return None

    # str
    if isinstance(file_data, str):
        if file_data.startswith("http"):
            return file_data
        if file_data:
            return f"{base_url.rstrip('/')}/gradio_api/file={file_data}"

    return None


async def download_gradio_file(
    url: str,
    dest: Path,
    *,
    timeout_seconds: float = 300,
) -> Path:
    """Gradio 서버에서 파일을 직접 다운로드한다.

    httpx.AsyncClient.stream()으로 대용량 파일을 안정적으로 받는다.
    tmp 파일에 저장 후 atomic move.

    Raises:
        RuntimeError: 다운로드 실패 시.
    """
    dest.parent.mkdir(parents=True, exist_ok=True)

    # timeout_seconds를 실제 httpx.Timeout에 반영
    read_timeout = max(timeout_seconds, 300) if timeout_seconds else None
    timeout = httpx.Timeout(connect=30, read=read_timeout, write=300, pool=300)

    tmp_fd, tmp_path_str = tempfile.mkstemp(
        suffix=".glb.tmp", dir=str(dest.parent)
    )
    tmp_path = Path(tmp_path_str)

    try:
        os.close(tmp_fd)
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            async with client.stream("GET", url) as response:
                response.raise_for_status()
                total = 0
                with open(tmp_path, "wb") as f:
                    async for chunk in response.aiter_bytes(chunk_size=65536):
                        f.write(chunk)
                        total += len(chunk)

        if total == 0:
            raise RuntimeError(f"다운로드된 파일이 비어있습니다: {url}")

        shutil.move(str(tmp_path), str(dest))
        logger.info(
            "Gradio 파일 직접 다운로드 완료: %s (%d bytes) -> %s",
            url[:80], total, dest,
        )
        return dest

    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def validate_glb_file(path: Path) -> None:
    """다운로드된 GLB 파일의 기본 무결성을 검증한다.

    Raises:
        RuntimeError: 파일이 없거나, 비어있거나, GLB 헤더가 아닌 경우.
    """
    if not path.exists():
        raise RuntimeError(f"GLB 파일이 존재하지 않습니다: {path}")
    size = path.stat().st_size
    if size == 0:
        raise RuntimeError(f"GLB 파일이 비어있습니다: {path}")
    if path.suffix.lower() != ".glb":
        raise RuntimeError(f"GLB 확장자가 아닙니다: {path}")
    with open(path, "rb") as f:
        header = f.read(4)
    if header != _GLB_MAGIC:
        raise RuntimeError(
            f"유효한 GLB 파일이 아닙니다 (매직 바이트 불일치): {path}"
        )
    logger.debug("GLB 파일 검증 통과: %s (%d bytes)", path, size)


def validate_rigged_glb_file(path: Path) -> None:
    """리깅된 GLB 파일의 semantic 무결성을 검증한다.

    GLB magic + skins 존재 + JOINTS_0/WEIGHTS_0 존재를 확인한다.

    Raises:
        RuntimeError: 유효한 rigged GLB가 아닌 경우.
    """
    import json as _json
    import struct as _struct

    validate_glb_file(path)  # basic checks first

    with open(path, "rb") as f:
        _magic, _ver, _length = _struct.unpack("<III", f.read(12))
        jlen, _jtype = _struct.unpack("<II", f.read(8))
        gltf = _json.loads(f.read(jlen).decode("utf-8"))

    # skins 존재 확인
    skins = gltf.get("skins", [])
    if not skins:
        raise RuntimeError(f"Rigged GLB에 skins가 없습니다: {path}")

    # JOINTS_0, WEIGHTS_0 확인
    meshes = gltf.get("meshes", [])
    has_joints = False
    has_weights = False
    for mesh in meshes:
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "JOINTS_0" in attrs:
                has_joints = True
            if "WEIGHTS_0" in attrs:
                has_weights = True

    if not has_joints:
        raise RuntimeError(f"Rigged GLB에 JOINTS_0가 없습니다: {path}")
    if not has_weights:
        raise RuntimeError(f"Rigged GLB에 WEIGHTS_0가 없습니다: {path}")

    joint_count = len(skins[0].get("joints", []))
    logger.debug(
        "Rigged GLB 검증 통과: %s (joints=%d)", path, joint_count
    )


# ── 기존 호환 helper (SAM3D/flux용) ─────────────────────────────


def materialize_gradio_file_result(
    gradio_path: str | dict | list | None,
    dest: Path,
) -> Path | None:
    """Gradio가 반환한 임시 파일을 지정 경로로 복사한다."""
    if not gradio_path:
        return None

    if isinstance(gradio_path, list):
        if not gradio_path:
            return None
        gradio_path = gradio_path[0]

    if isinstance(gradio_path, dict):
        gradio_path = gradio_path.get("name") or gradio_path.get("path") or ""
        if not gradio_path:
            return None

    src = Path(str(gradio_path))
    if not src.exists():
        logger.warning("Gradio 반환 파일이 존재하지 않습니다: %s", src)
        return None

    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)
    logger.info("Gradio 결과 파일 복사: %s -> %s", src, dest)
    return dest
