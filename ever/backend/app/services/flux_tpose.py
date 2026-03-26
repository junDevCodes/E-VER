"""flux2-tpose Colab Gradio 클라이언트를 제공한다.

의류 이미지를 T-pose로 정규화한다.
"""

from __future__ import annotations

import logging
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def is_flux_tpose_configured() -> bool:
    """flux2-tpose API URL이 설정되어 있는지 확인한다."""
    return bool(get_settings().flux_tpose_api_url)


async def convert_to_tpose(
    front_path: Path,
    back_path: Path | None = None,
) -> tuple[Path, Path | None, str]:
    """의류 이미지를 T-pose로 변환한다.

    Args:
        front_path: 정면 의류 이미지 경로 (필수).
        back_path: 후면 의류 이미지 경로 (선택).

    Returns:
        (front_tpose_path, back_tpose_path | None, info_text)

    Raises:
        RuntimeError: URL 미설정, front output empty, timeout, 호출 실패 시.
    """
    settings = get_settings()
    url = settings.flux_tpose_api_url

    if not url:
        raise RuntimeError("FLUX_TPOSE_API_URL이 설정되지 않았습니다.")

    from gradio_client import handle_file

    from app.services.colab_gradio import materialize_gradio_file_result, predict_in_thread

    # handle_file로 감싸서 Gradio 5.x 호환
    front_file = handle_file(str(front_path))
    back_file = handle_file(str(back_path)) if back_path else None

    try:
        result = await predict_in_thread(
            url,
            front_file,       # front_image (필수)
            back_file,         # back_image (선택, None 가능)
            2.5,               # guidance
            8,                 # num_steps
            42,                # seed
            1536,              # out_w
            1024,              # out_h
            api_name="/convert",
            timeout_seconds=settings.flux_tpose_timeout_seconds,
        )
    except Exception as exc:
        raise RuntimeError(f"flux2-tpose 호출 실패: {exc}") from exc

    # result = (front_tpose, back_tpose|None, info_str)
    front_tpose_raw = result[0]
    back_tpose_raw = result[1] if len(result) > 1 else None
    info_text = result[2] if len(result) > 2 else ""

    # front output 정규화
    front_dest = front_path.parent / f"{front_path.stem}_tpose{front_path.suffix}"
    front_tpose = materialize_gradio_file_result(front_tpose_raw, front_dest)

    if front_tpose is None:
        raise RuntimeError(
            "flux2-tpose: front T-pose 출력이 비어 있습니다. 원본으로 폴백하지 않습니다."
        )

    # back output 정규화 (없으면 None 허용)
    back_tpose: Path | None = None
    if back_tpose_raw:
        back_dest = front_path.parent / f"{front_path.stem}_tpose_back{front_path.suffix}"
        back_tpose = materialize_gradio_file_result(back_tpose_raw, back_dest)

    logger.info(
        "flux2-tpose 변환 완료: front=%s, back=%s, info=%s",
        front_tpose,
        back_tpose,
        info_text,
    )
    return front_tpose, back_tpose, info_text


async def convert_to_tpose_with_params(
    front_path: Path,
    *,
    back_path: Path | None = None,
    guidance: float = 2.5,
    num_steps: int = 8,
    seed: int = 42,
    out_w: int = 1536,
    out_h: int = 1024,
    front_output_path: Path | None = None,
    back_output_path: Path | None = None,
) -> tuple[Path, Path | None, str]:
    """파라미터를 지정하여 T-pose로 변환한다. 내부 에셋 랩용.

    front_output_path/back_output_path를 지정하면 해당 경로에 .png로 저장한다.
    """
    settings = get_settings()
    url = settings.flux_tpose_api_url

    if not url:
        raise RuntimeError("FLUX_TPOSE_API_URL이 설정되지 않았습니다.")

    from gradio_client import handle_file

    from app.services.colab_gradio import materialize_gradio_file_result, predict_in_thread

    front_file = handle_file(str(front_path))
    back_file = handle_file(str(back_path)) if back_path else None

    try:
        result = await predict_in_thread(
            url,
            front_file,
            back_file,
            guidance,
            num_steps,
            seed,
            out_w,
            out_h,
            api_name="/convert",
            timeout_seconds=settings.flux_tpose_timeout_seconds,
        )
    except Exception as exc:
        raise RuntimeError(f"flux2-tpose 호출 실패: {exc}") from exc

    front_tpose_raw = result[0]
    back_tpose_raw = result[1] if len(result) > 1 else None
    info_text = result[2] if len(result) > 2 else ""

    front_dest = front_output_path or (
        front_path.parent / f"{front_path.stem}_tpose.png"
    )
    front_tpose = materialize_gradio_file_result(front_tpose_raw, front_dest)

    if front_tpose is None:
        raise RuntimeError(
            "flux2-tpose: front T-pose 출력이 비어 있습니다."
        )

    back_tpose: Path | None = None
    if back_tpose_raw:
        back_dest = back_output_path or (
            front_path.parent / f"{front_path.stem}_tpose_back.png"
        )
        back_tpose = materialize_gradio_file_result(back_tpose_raw, back_dest)

    logger.info(
        "flux2-tpose (params) 완료: front=%s, back=%s, info=%s",
        front_tpose, back_tpose, info_text,
    )
    return front_tpose, back_tpose, info_text
