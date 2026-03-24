"""Colab Gradio 공통 호출 래퍼를 제공한다.

Client 생성부터 predict 종료까지 통째로 asyncio.to_thread()로 오프로드하고,
asyncio.wait_for()로 timeout을 관리한다.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
from pathlib import Path

logger = logging.getLogger(__name__)


def _predict_sync(
    url: str,
    *args: object,
    api_name: str,
) -> tuple:
    """동기 환경에서 Gradio Client 생성 + predict를 실행한다.

    Client(url) 자체가 blocking이므로 이 함수 전체를 thread에서 실행해야 한다.
    """
    from gradio_client import Client

    client = Client(url)
    return client.predict(*args, api_name=api_name)


async def predict_in_thread(
    url: str,
    *args: object,
    api_name: str,
    timeout_seconds: float,
) -> tuple:
    """Gradio predict를 별도 스레드에서 실행하고 timeout을 적용한다.

    Args:
        url: Gradio 서버 URL.
        *args: predict에 전달할 positional 인자 (handle_file 적용 완료 상태).
        api_name: Gradio endpoint 이름 (e.g. "/convert", "/generate").
        timeout_seconds: 전체 타임아웃(초).

    Returns:
        predict 결과 tuple.

    Raises:
        asyncio.TimeoutError: timeout 초과 시.
        Exception: Gradio 호출 중 발생한 예외.
    """
    return await asyncio.wait_for(
        asyncio.to_thread(_predict_sync, url, *args, api_name=api_name),
        timeout=timeout_seconds,
    )


def materialize_gradio_file_result(
    gradio_path: str | dict | list | None,
    dest: Path,
) -> Path | None:
    """Gradio가 반환한 임시 파일을 지정 경로로 복사한다.

    Args:
        gradio_path: Gradio predict가 반환한 파일 경로.
            str, dict({"name": "..."}), list([{"name": "..."}]), 또는 None.
        dest: 복사할 대상 경로.

    Returns:
        복사된 파일의 Path, 또는 입력이 None/빈 문자열이면 None.
    """
    if not gradio_path:
        return None

    # list 형태: 첫 번째 요소에서 파일 경로 추출
    if isinstance(gradio_path, list):
        if not gradio_path:
            return None
        gradio_path = gradio_path[0]

    # Gradio FileData dict 형태 처리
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
