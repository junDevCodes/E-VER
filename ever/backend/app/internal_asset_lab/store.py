"""내부 에셋 랩 파일 저장소를 관리한다.

workspace 생성, JSON atomic write, bundle 생성, retention cleanup을 담당한다.
DB를 사용하지 않는다.
"""

from __future__ import annotations

import json
import logging
import shutil
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core import config as app_config
from app.internal_asset_lab.schemas import (
    InternalLabJobRecord,
    InternalLabJobStatusValue,
)

logger = logging.getLogger(__name__)

_TERMINAL_STATUSES = {
    InternalLabJobStatusValue.SUCCEEDED,
    InternalLabJobStatusValue.PARTIAL,
    InternalLabJobStatusValue.FAILED,
}

_BUNDLE_INCLUDE_DIRS = {"input", "intermediate", "output", "logs"}
_BUNDLE_INCLUDE_FILES = {"request.json", "status.json"}


# ── 경로 helper ──────────────────────────────────────────────


def get_jobs_root() -> Path:
    return app_config.INTERNAL_ASSET_LAB_JOBS_DIR


def get_job_dir(job_id: uuid.UUID) -> Path:
    return get_jobs_root() / str(job_id)


def get_job_input_dir(job_id: uuid.UUID) -> Path:
    return get_job_dir(job_id) / "input"


def get_job_intermediate_dir(job_id: uuid.UUID) -> Path:
    return get_job_dir(job_id) / "intermediate"


def get_job_output_dir(job_id: uuid.UUID) -> Path:
    return get_job_dir(job_id) / "output"


def get_job_logs_dir(job_id: uuid.UUID) -> Path:
    return get_job_dir(job_id) / "logs"


def get_job_bundle_dir(job_id: uuid.UUID) -> Path:
    return get_job_dir(job_id) / "bundle"


def get_request_path(job_id: uuid.UUID) -> Path:
    return get_job_dir(job_id) / "request.json"


def get_status_path(job_id: uuid.UUID) -> Path:
    return get_job_dir(job_id) / "status.json"


# ── workspace 생성 ───────────────────────────────────────────


def create_job_workspace(job_id: uuid.UUID) -> Path:
    """job workspace 디렉토리 구조를 생성한다."""
    job_dir = get_job_dir(job_id)
    for sub in ("input", "intermediate", "output", "logs", "bundle"):
        (job_dir / sub).mkdir(parents=True, exist_ok=True)
    return job_dir


# ── atomic write ─────────────────────────────────────────────


def write_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    """JSON을 tmp에 먼저 쓰고 atomic replace한다."""
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2, sort_keys=True, default=str)
        f.flush()
    tmp_path.replace(path)


def write_request_payload(job_id: uuid.UUID, payload: dict[str, Any]) -> None:
    """request.json을 atomic write한다."""
    write_json_atomic(get_request_path(job_id), payload)


def write_status_atomic(job_id: uuid.UUID, status: InternalLabJobRecord) -> None:
    """status.json을 atomic write한다."""
    write_json_atomic(get_status_path(job_id), status.model_dump(mode="json"))


def read_status(job_id: uuid.UUID) -> InternalLabJobRecord:
    """status.json을 읽고 InternalLabJobRecord로 반환한다.

    Raises:
        FileNotFoundError: status.json이 없는 경우.
    """
    status_path = get_status_path(job_id)
    if not status_path.exists():
        raise FileNotFoundError(f"status.json을 찾을 수 없습니다: {status_path}")
    with open(status_path, encoding="utf-8") as f:
        data = json.load(f)
    return InternalLabJobRecord.model_validate(data)


# ── 파일 저장 helper ─────────────────────────────────────────


def save_binary_file(path: Path, data: bytes) -> Path:
    """바이너리 데이터를 파일로 저장한다."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path


def write_text_log(path: Path, text: str) -> Path:
    """텍스트 로그를 파일로 저장한다."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def write_json_log(path: Path, payload: dict[str, Any]) -> Path:
    """JSON 로그를 파일로 저장한다."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2, default=str)
    return path


# ── bundle 생성 ──────────────────────────────────────────────


def build_workspace_bundle(job_id: uuid.UUID) -> Path:
    """workspace를 zip으로 묶는다."""
    job_dir = get_job_dir(job_id)
    bundle_dir = get_job_bundle_dir(job_id)
    bundle_dir.mkdir(parents=True, exist_ok=True)
    zip_path = bundle_dir / "workspace.zip"

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for item in sorted(job_dir.iterdir()):
            if item.name in _BUNDLE_INCLUDE_FILES and item.is_file():
                zf.write(item, item.name)
            elif item.name in _BUNDLE_INCLUDE_DIRS and item.is_dir():
                for child in sorted(item.rglob("*")):
                    if child.is_file():
                        zf.write(child, str(child.relative_to(job_dir)))

    logger.info("workspace bundle 생성: %s (%d bytes)", zip_path, zip_path.stat().st_size)
    return zip_path


# ── retention cleanup ────────────────────────────────────────


def list_job_directories() -> list[Path]:
    """jobs root 아래 모든 job 디렉토리를 반환한다."""
    root = get_jobs_root()
    if not root.exists():
        return []
    return [d for d in sorted(root.iterdir()) if d.is_dir()]


def purge_expired_jobs(retention_hours: int) -> int:
    """만료된 terminal job workspace를 삭제한다."""
    now = datetime.now(timezone.utc)
    purged = 0

    for job_dir in list_job_directories():
        status_path = job_dir / "status.json"
        if not status_path.exists():
            continue

        try:
            with open(status_path, encoding="utf-8") as f:
                data = json.load(f)
            status = data.get("status", "")
            finished_at_str = data.get("finished_at")

            if status not in {s.value for s in _TERMINAL_STATUSES}:
                continue
            if finished_at_str is None:
                continue

            finished_at = datetime.fromisoformat(finished_at_str)
            age_hours = (now - finished_at).total_seconds() / 3600
            if age_hours >= retention_hours:
                shutil.rmtree(job_dir, ignore_errors=True)
                purged += 1
                logger.info("만료 job 삭제: %s (%.1f시간)", job_dir.name, age_hours)
        except Exception:
            logger.warning("purge 중 오류 (건너뜀): %s", job_dir.name, exc_info=True)

    return purged
