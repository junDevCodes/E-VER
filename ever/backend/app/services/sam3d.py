"""SAM3D Body Avatar Colab Gradio 클라이언트를 제공한다.

전신 사진 1장 → rigged avatar GLB를 생성한다.
"""

from __future__ import annotations

import logging
from pathlib import Path

from app.core.config import get_settings
from app.core.exceptions import ServiceUnavailableError, UnprocessableEntityError

logger = logging.getLogger(__name__)


def ensure_sam3d_available() -> None:
    """SAM3D API가 사용 가능한지 확인한다. 불가능하면 503."""
    settings = get_settings()
    if not settings.sam3d_api_url:
        raise ServiceUnavailableError("SAM3D 아바타 서비스가 설정되지 않았습니다.")


async def generate_avatar(photo_path: Path) -> tuple[Path, dict]:
    """전신 사진으로 rigged avatar GLB를 생성한다.

    Args:
        photo_path: 전신 사진 파일 경로.

    Returns:
        (glb_path, metadata_dict)

    Raises:
        ServiceUnavailableError: URL 없음, 연결 실패, timeout.
        UnprocessableEntityError: 사람이 감지되지 않음.
        RuntimeError: 기타 에러.
    """
    from gradio_client import handle_file

    from app.services.colab_gradio import materialize_gradio_file_result, predict_in_thread

    settings = get_settings()
    url = settings.sam3d_api_url

    if not url:
        raise ServiceUnavailableError("SAM3D_API_URL이 설정되지 않았습니다.")

    try:
        result = await predict_in_thread(
            url,
            handle_file(str(photo_path)),
            api_name="/generate",
            timeout_seconds=settings.sam3d_timeout_seconds,
        )
    except TimeoutError as exc:
        raise ServiceUnavailableError(
            "SAM3D 아바타 생성이 시간 초과되었습니다."
        ) from exc
    except Exception as exc:
        error_str = str(exc)
        if "Colab session inactive" in error_str or "connect" in error_str.lower():
            raise ServiceUnavailableError(
                f"SAM3D 서비스에 연결할 수 없습니다: {error_str}"
            ) from exc
        raise

    # result = (glb_file|None, metadata_dict|None, status_text)
    glb_raw = result[0] if len(result) > 0 else None
    metadata = result[1] if len(result) > 1 else None
    status_text = result[2] if len(result) > 2 else ""

    # 에러 응답 해석
    if glb_raw is None:
        if "No person detected" in (status_text or ""):
            raise UnprocessableEntityError(
                "사진에서 사람을 감지할 수 없습니다. 전신이 보이는 사진을 사용해 주세요."
            )
        if "Colab session inactive" in (status_text or ""):
            raise ServiceUnavailableError("SAM3D Colab 세션이 비활성 상태입니다.")
        raise RuntimeError(f"SAM3D 아바타 생성 실패: {status_text}")

    # GLB 파일 정규화
    dest = photo_path.parent / "avatar_result.glb"
    materialized = materialize_gradio_file_result(glb_raw, dest)
    if materialized is None:
        raise RuntimeError("SAM3D: GLB 결과 파일을 가져올 수 없습니다.")

    logger.info("SAM3D 아바타 생성 완료: %s", materialized)
    return materialized, metadata or {}
