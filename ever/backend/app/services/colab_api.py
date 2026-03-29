"""Colab GPU 서비스 공통 HTTP 클라이언트를 제공한다.

모든 Colab 서비스(Trellis, UniRig, Masking, VTON FLUX)가
docs/COLAB_HTTP_CONTRACT.md의 계약을 따른다고 가정한다.

핵심 흐름: health check → submit task → poll → download result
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


def _build_auth_headers(api_key: str) -> dict[str, str]:
    """X-API-Key 인증 헤더를 생성한다."""
    return {"X-API-Key": api_key}


def _join_url(base: str, path: str) -> str:
    """base URL과 상대/절대 path를 결합한다."""
    if path.startswith("http"):
        return path
    return f"{base.rstrip('/')}/{path.lstrip('/')}"


async def check_health(
    base_url: str,
    api_key: str,
    *,
    timeout_seconds: float = 10,
) -> dict[str, Any]:
    """서비스 health를 확인한다.

    Returns:
        health 응답 dict. model_ready, service_instance_id 등 포함.

    Raises:
        RuntimeError: 서비스 접근 불가 또는 model_ready=false.
    """
    headers = _build_auth_headers(api_key)
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            resp = await client.get(f"{base_url.rstrip('/')}/health", headers=headers)
            resp.raise_for_status()
            data = resp.json()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"서비스 health check 실패: {base_url} — {exc}") from exc

    # model_ready 필드가 명시적으로 false인 경우만 거부.
    # 필드가 없으면 status=="ok"로 판단한다 (레거시 호환).
    model_ready = data.get("model_ready")
    if model_ready is False:
        raise RuntimeError(
            f"서비스 모델 로딩 미완료: {base_url} (status={data.get('status')})"
        )
    return data


async def submit_task(
    base_url: str,
    api_key: str,
    endpoint: str,
    *,
    files: dict[str, tuple[str, bytes, str]] | None = None,
    data: dict[str, Any] | None = None,
    timeout_seconds: float = 30,
) -> dict[str, Any]:
    """비동기 task를 제출한다.

    Args:
        base_url: 서비스 base URL.
        api_key: X-API-Key.
        endpoint: submit endpoint (e.g., "/generate", "/auto_rig").
        files: multipart 파일 dict. key → (filename, bytes, content_type).
        data: form data dict.
        timeout_seconds: 제출 timeout.

    Returns:
        202 응답 dict (task_id, status, status_url, result_url).

    Raises:
        RuntimeError: 제출 실패.
    """
    url = _join_url(base_url, endpoint)
    headers = _build_auth_headers(api_key)

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            resp = await client.post(
                url,
                headers=headers,
                files=files,
                data=data,
            )
            if resp.status_code not in (200, 202):
                raise RuntimeError(
                    f"Task 제출 실패: {url} status={resp.status_code} body={resp.text[:300]}"
                )
            return resp.json()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Task 제출 중 네트워크 오류: {url} — {exc}") from exc


async def poll_task(
    base_url: str,
    api_key: str,
    task_id: str,
    *,
    poll_interval_seconds: float = 5,
    task_timeout_seconds: float = 300,
    initial_instance_id: str | None = None,
) -> dict[str, Any]:
    """task가 terminal state에 도달할 때까지 polling한다.

    Args:
        initial_instance_id: 제출 시점의 service_instance_id.
            polling 중 이 값이 바뀌면 노트북 재시작으로 판단하고 예외를 발생시킨다.

    Returns:
        terminal state의 task 응답 dict.

    Raises:
        RuntimeError: timeout, 실패, 또는 노트북 재시작 감지.
        asyncio.TimeoutError: task_timeout 초과.
    """
    url = _join_url(base_url, f"/tasks/{task_id}")
    headers = _build_auth_headers(api_key)
    terminal_states = {"completed", "failed"}
    elapsed = 0.0

    async with httpx.AsyncClient(timeout=30) as client:
        while elapsed < task_timeout_seconds:
            try:
                resp = await client.get(url, headers=headers)
                if resp.status_code == 404:
                    # task가 사라짐 → 노트북 재시작 가능성
                    raise RuntimeError(
                        f"Task를 찾을 수 없습니다: {task_id} (노트북 재시작 가능)"
                    )
                resp.raise_for_status()
                data = resp.json()
            except httpx.HTTPError as exc:
                logger.warning("Task poll 네트워크 오류: %s — %s", task_id, exc)
                await asyncio.sleep(poll_interval_seconds)
                elapsed += poll_interval_seconds
                continue

            # 노트북 재시작 감지
            current_instance = data.get("service_instance_id")
            if (
                initial_instance_id
                and current_instance
                and current_instance != initial_instance_id
            ):
                raise RuntimeError(
                    f"노트북 재시작 감지: instance {initial_instance_id} → {current_instance}"
                )

            status = data.get("status", "")
            if status in terminal_states:
                if status == "failed":
                    error = data.get("error", "알 수 없는 오류")
                    raise RuntimeError(f"Task 실패: {task_id} — {error}")
                return data

            await asyncio.sleep(poll_interval_seconds)
            elapsed += poll_interval_seconds

    raise asyncio.TimeoutError(
        f"Task가 {task_timeout_seconds}초 내에 완료되지 않았습니다: {task_id}"
    )


async def download_result(
    base_url: str,
    api_key: str,
    download_path: str,
    dest: Path,
    *,
    timeout_seconds: float = 300,
) -> Path:
    """task 결과 파일을 다운로드한다.

    Args:
        download_path: 상대 또는 절대 download URL.
        dest: 저장 경로.
        timeout_seconds: 다운로드 timeout.

    Returns:
        저장된 파일 경로.

    Raises:
        RuntimeError: 다운로드 실패 또는 빈 파일.
    """
    url = _join_url(base_url, download_path)
    headers = _build_auth_headers(api_key)
    dest.parent.mkdir(parents=True, exist_ok=True)

    timeout = httpx.Timeout(connect=30, read=min(timeout_seconds, 600), write=300, pool=300)

    tmp_fd, tmp_path_str = tempfile.mkstemp(suffix=".tmp", dir=str(dest.parent))
    tmp_path = Path(tmp_path_str)

    try:
        os.close(tmp_fd)
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            async with client.stream("GET", url, headers=headers) as response:
                response.raise_for_status()
                total = 0
                with open(tmp_path, "wb") as f:
                    async for chunk in response.aiter_bytes(chunk_size=65536):
                        f.write(chunk)
                        total += len(chunk)

        if total == 0:
            raise RuntimeError(f"다운로드된 파일이 비어있습니다: {url}")

        shutil.move(str(tmp_path), str(dest))
        logger.info("파일 다운로드 완료: %s (%d bytes) → %s", url[:80], total, dest)
        return dest

    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


async def call_sync_endpoint(
    base_url: str,
    api_key: str,
    endpoint: str,
    *,
    files: dict[str, tuple[str, bytes, str]] | None = None,
    data: dict[str, Any] | None = None,
    timeout_seconds: float = 60,
) -> dict[str, Any]:
    """동기 엔드포인트를 호출한다 (VTON /analyze, /recognize 등).

    Returns:
        응답 JSON dict.

    Raises:
        RuntimeError: 호출 실패.
    """
    url = _join_url(base_url, endpoint)
    headers = _build_auth_headers(api_key)

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            resp = await client.post(
                url,
                headers=headers,
                files=files,
                data=data,
            )
            resp.raise_for_status()
            return resp.json()
    except httpx.HTTPError as exc:
        raise RuntimeError(f"동기 엔드포인트 호출 실패: {url} — {exc}") from exc


async def submit_and_wait(
    base_url: str,
    api_key: str,
    endpoint: str,
    dest: Path,
    *,
    files: dict[str, tuple[str, bytes, str]] | None = None,
    data: dict[str, Any] | None = None,
    submit_timeout_seconds: float = 30,
    poll_interval_seconds: float = 5,
    task_timeout_seconds: float = 300,
    download_timeout_seconds: float = 300,
) -> tuple[Path, dict[str, Any]]:
    """Task 제출 → polling → 결과 다운로드를 한 번에 수행한다.

    Returns:
        (다운로드된 파일 경로, task 응답 dict)

    Raises:
        RuntimeError: 어느 단계에서든 실패.
    """
    # 1. Health check
    health = await check_health(base_url, api_key)
    instance_id = health.get("service_instance_id")

    # 2. Submit
    submit_resp = await submit_task(
        base_url, api_key, endpoint,
        files=files, data=data,
        timeout_seconds=submit_timeout_seconds,
    )
    task_id = submit_resp["task_id"]
    logger.info("Task 제출 완료: %s (service=%s)", task_id, health.get("service"))

    # 3. Poll
    task_resp = await poll_task(
        base_url, api_key, task_id,
        poll_interval_seconds=poll_interval_seconds,
        task_timeout_seconds=task_timeout_seconds,
        initial_instance_id=instance_id,
    )

    # 4. Download
    result = task_resp.get("result", {})
    download_path = (
        result.get("download_url")
        or task_resp.get("image_url")
        or f"/tasks/{task_id}/result"
    )
    await download_result(
        base_url, api_key, download_path, dest,
        timeout_seconds=download_timeout_seconds,
    )

    return dest, task_resp
