#!/usr/bin/env python3
"""MHR(Momentum Human Rig)을 사용하여 바디 프리셋 GLB 파일을 생성한다.

실행 방법:
    python backend/scripts/mhr/generate_presets.py [--force] [--lod 2] [--cpu]

전제 조건:
    1. MHR 패키지 설치: pip install git+https://github.com/facebookresearch/MHR.git
    2. MHR 에셋 다운로드: 스크립트가 자동으로 처리한다.
    3. NVIDIA GPU 권장 (--cpu 옵션으로 CPU 실행 가능)

출력:
    data/assets/body-presets/{preset_id}.glb (12개 파일)
"""

from __future__ import annotations

import argparse
import json
import logging
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np

logger = logging.getLogger(__name__)

# ── 경로 설정 ──────────────────────────────────────────────────────
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent
ASSETS_DIR = PROJECT_ROOT / "data" / "assets"
BODY_PRESET_DIR = ASSETS_DIR / "body-presets"
MHR_ASSETS_DIR = Path(__file__).resolve().parent / "mhr_assets"
MHR_ASSETS_ZIP = MHR_ASSETS_DIR / "assets.zip"

# MHR 에셋 다운로드 URL
MHR_ASSETS_URL = (
    "https://github.com/facebookresearch/MHR/releases/download/v1.0.0/assets.zip"
)

# ── 바디 프리셋 정의 ─────────────────────────────────────────────
# MHR shape 파라미터 45개 중 처음 20개가 체형 제어
# 값 범위: 대략 -2.0 ~ +2.0 (표준편차 단위)
# [0]: 전체 체격 크기, [1]: 어깨 너비, [2]: 가슴 둘레,
# [3]: 허리 둘레, [4]: 엉덩이 둘레, [5]: 신장 비율,
# [6]: 팔 길이, [7]: 다리 길이, [8]: 몸통 길이,
# [9]: 근육량, [10-19]: 세부 체형 조절
BODY_PRESETS = [
    # ── 남성 6종 ──
    {
        "preset_id": "male-xs-balanced-tapered",
        "gender": "male",
        "size_band": "XS",
        "height_cm": 165.0,
        "shape_params": [
            -1.2, -0.8, -1.0, -1.2, -0.8, -1.0,
            -0.6, -0.8, -0.7, -0.5,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "male-s-balanced-tapered",
        "gender": "male",
        "size_band": "S",
        "height_cm": 170.0,
        "shape_params": [
            -0.6, -0.4, -0.5, -0.6, -0.4, -0.5,
            -0.3, -0.4, -0.3, -0.2,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "male-m-balanced-balanced",
        "gender": "male",
        "size_band": "M",
        "height_cm": 175.0,
        "shape_params": [
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
            0.0, 0.0, 0.0, 0.0,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "male-l-broad-balanced",
        "gender": "male",
        "size_band": "L",
        "height_cm": 178.0,
        "shape_params": [
            0.5, 0.6, 0.5, 0.4, 0.3, 0.3,
            0.2, 0.3, 0.2, 0.3,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "male-xl-broad-full",
        "gender": "male",
        "size_band": "XL",
        "height_cm": 180.0,
        "shape_params": [
            0.9, 0.8, 0.9, 0.8, 0.7, 0.5,
            0.4, 0.4, 0.4, 0.5,
            0.2, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "male-xxl-broad-full",
        "gender": "male",
        "size_band": "XXL",
        "height_cm": 183.0,
        "shape_params": [
            1.3, 1.1, 1.3, 1.2, 1.0, 0.7,
            0.5, 0.5, 0.5, 0.6,
            0.3, 0.2, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    # ── 여성 6종 ──
    {
        "preset_id": "female-xs-narrow-tapered",
        "gender": "female",
        "size_band": "XS",
        "height_cm": 155.0,
        "shape_params": [
            -1.3, -1.0, -0.8, -1.0, -0.6, -1.2,
            -0.7, -0.9, -0.8, -0.6,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "female-s-narrow-balanced",
        "gender": "female",
        "size_band": "S",
        "height_cm": 160.0,
        "shape_params": [
            -0.7, -0.5, -0.4, -0.6, -0.2, -0.6,
            -0.3, -0.5, -0.4, -0.3,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "female-m-balanced-balanced",
        "gender": "female",
        "size_band": "M",
        "height_cm": 163.0,
        "shape_params": [
            0.0, -0.1, 0.0, 0.0, 0.2, -0.2,
            0.0, -0.1, 0.0, 0.0,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "female-l-balanced-full",
        "gender": "female",
        "size_band": "L",
        "height_cm": 165.0,
        "shape_params": [
            0.5, 0.3, 0.5, 0.4, 0.6, 0.1,
            0.2, 0.1, 0.2, 0.2,
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "female-xl-broad-full",
        "gender": "female",
        "size_band": "XL",
        "height_cm": 167.0,
        "shape_params": [
            0.9, 0.6, 0.9, 0.8, 0.9, 0.3,
            0.3, 0.2, 0.3, 0.3,
            0.2, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
    {
        "preset_id": "female-xxl-broad-full",
        "gender": "female",
        "size_band": "XXL",
        "height_cm": 170.0,
        "shape_params": [
            1.3, 0.9, 1.2, 1.1, 1.2, 0.5,
            0.4, 0.3, 0.4, 0.4,
            0.3, 0.2, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ],
    },
]


# ── GPU 검출 ───────────────────────────────────────────────────────
def detect_gpu() -> str:
    """NVIDIA GPU를 감지하고 디바이스 문자열을 반환한다.

    GPU가 없거나 CUDA가 설치되지 않았으면 'cpu'를 반환한다.
    """
    try:
        import torch

        if torch.cuda.is_available():
            gpu_name = torch.cuda.get_device_name(0)
            vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3)
            logger.info("NVIDIA GPU 감지: %s (VRAM %.1fGB)", gpu_name, vram_gb)
            return "cuda"
        logger.warning("CUDA 사용 불가 — CPU 모드로 전환합니다.")
    except ImportError:
        logger.warning("PyTorch가 설치되지 않았습니다 — CPU 모드로 전환합니다.")
    return "cpu"


# ── MHR 에셋 다운로드 ─────────────────────────────────────────────
def ensure_mhr_assets() -> Path:
    """MHR 에셋이 없으면 다운로드하고 압축을 해제한다."""
    # zip 해제 시 assets/ 하위에 풀릴 수 있다
    actual_assets = MHR_ASSETS_DIR / "assets"
    marker = actual_assets / "mhr_model.pt"
    if marker.exists():
        logger.info("MHR 에셋이 이미 존재합니다: %s", actual_assets)
        return actual_assets

    MHR_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("MHR 에셋을 다운로드합니다: %s", MHR_ASSETS_URL)

    # curl로 다운로드 (httpx/requests 없이 동작)
    try:
        subprocess.run(
            ["curl", "-L", "-o", str(MHR_ASSETS_ZIP), MHR_ASSETS_URL],
            check=True,
            timeout=300,
        )
    except (subprocess.CalledProcessError, FileNotFoundError) as exc:
        # curl 실패 시 Python urllib 폴백
        logger.warning("curl 다운로드 실패, urllib 폴백 사용: %s", exc)
        import urllib.request

        urllib.request.urlretrieve(MHR_ASSETS_URL, str(MHR_ASSETS_ZIP))

    # 압축 해제
    logger.info("MHR 에셋 압축 해제 중...")
    with zipfile.ZipFile(MHR_ASSETS_ZIP, "r") as zf:
        zf.extractall(MHR_ASSETS_DIR)
    MHR_ASSETS_ZIP.unlink(missing_ok=True)

    if not marker.exists():
        # assets/ 하위 폴더 없이 직접 풀렸을 수 있다
        alt_marker = MHR_ASSETS_DIR / "mhr_model.pt"
        if alt_marker.exists():
            logger.info("MHR 에셋 준비 완료 (루트): %s", MHR_ASSETS_DIR)
            return MHR_ASSETS_DIR
        raise FileNotFoundError(
            f"MHR 에셋 압축 해제 후 필수 파일이 없습니다: {marker}"
        )

    logger.info("MHR 에셋 준비 완료: %s", actual_assets)
    return actual_assets


# ── MHR 메쉬 생성 ─────────────────────────────────────────────────
def generate_body_mesh(
    preset: dict,
    device: str = "cuda",
    lod: int = 2,
    assets_dir: Path | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """MHR shape 파라미터로 바디 메쉬를 생성한다.

    Returns:
        (vertices, faces) 튜플. vertices shape: (V, 3), faces shape: (F, 3)
    """
    import torch

    # MHR 임포트 시도
    try:
        from mhr.mhr import MHR
    except ImportError:
        raise ImportError(
            "MHR 패키지가 설치되지 않았습니다.\n"
            "설치: pip install git+https://github.com/facebookresearch/MHR.git"
        )

    torch_device = torch.device(device)

    # MHR 모델 로드
    if assets_dir is not None:
        model = MHR.from_files(device=torch_device, lod=lod, assets_dir=str(assets_dir))
    else:
        model = MHR.from_files(device=torch_device, lod=lod)

    # shape 파라미터 45차원 구성 (처음 20개 바디 + 20개 헤드(0) + 5개 손(0))
    shape_20 = preset["shape_params"][:20]
    identity = torch.zeros(1, 45, device=torch_device, dtype=torch.float32)
    identity[0, :20] = torch.tensor(shape_20, dtype=torch.float32)

    # T-포즈 (모든 관절 기본값)
    pose = torch.zeros(1, 204, device=torch_device, dtype=torch.float32)
    # 표정 없음
    expression = torch.zeros(1, 72, device=torch_device, dtype=torch.float32)

    with torch.no_grad():
        vertices, _skeleton_state = model(identity, pose, expression)

    # numpy로 변환
    verts_np = vertices[0].cpu().numpy().astype(np.float32)

    # faces는 MHR 모델에서 가져온다
    faces_np = model.faces.cpu().numpy().astype(np.int32)

    # 높이 스케일링: MHR 기본 출력을 목표 신장에 맞춘다
    current_height = float(verts_np[:, 1].max() - verts_np[:, 1].min())
    target_height_m = preset["height_cm"] / 100.0
    if current_height > 0:
        scale = target_height_m / current_height
        verts_np *= scale

    # Y축 중심 정렬 (발이 y=0에 위치)
    y_min = verts_np[:, 1].min()
    verts_np[:, 1] -= y_min

    logger.info(
        "바디 메쉬 생성 완료: %s (정점=%d, 면=%d, 높이=%.1fcm)",
        preset["preset_id"],
        len(verts_np),
        len(faces_np),
        preset["height_cm"],
    )
    return verts_np, faces_np


def _capsule(
    center: np.ndarray,
    radius: float,
    half_height: float,
    segments: int = 12,
    rings: int = 8,
) -> tuple[np.ndarray, np.ndarray]:
    """캡슐 메쉬를 생성한다."""
    verts = []
    faces = []

    for i in range(rings + 1):
        phi = np.pi * i / rings
        for j in range(segments):
            theta = 2.0 * np.pi * j / segments
            if phi <= np.pi / 2:
                y = half_height + radius * np.cos(phi)
            else:
                y = -half_height + radius * np.cos(phi)
            r = radius * np.sin(phi)
            x = r * np.cos(theta)
            z = r * np.sin(theta)
            verts.append(center + np.array([x, y, z], dtype=np.float32))

    verts_arr = np.array(verts, dtype=np.float32)
    for i in range(rings):
        for j in range(segments):
            a = i * segments + j
            b = i * segments + (j + 1) % segments
            c = (i + 1) * segments + j
            d = (i + 1) * segments + (j + 1) % segments
            faces.append([a, c, b])
            faces.append([b, c, d])

    return verts_arr, np.array(faces, dtype=np.int32)


def generate_body_mesh_fallback(preset: dict) -> tuple[np.ndarray, np.ndarray]:
    """인체 비율 기반 11-파트 캡슐 바디 메쉬를 생성한다.

    MHR/pymomentum 설치 불가 시 충돌 감지용 인체 형상 메쉬를 제공한다.
    인체 비례: 머리 + 목 + 상체 + 복부 + 골반 + 양팔(상/하) + 양다리(상/하)
    """
    h = preset["height_cm"] / 100.0
    s = preset["shape_params"]
    # shape[0]: 전체 체격, shape[1]: 어깨 너비, shape[2]: 가슴,
    # shape[3]: 허리, shape[4]: 엉덩이
    body_scale = 1.0 + s[0] * 0.12
    shoulder_w = (0.20 + s[1] * 0.02) * body_scale
    chest_r = (0.14 + s[2] * 0.015) * body_scale
    waist_r = (0.12 + s[3] * 0.015) * body_scale
    hip_r = (0.13 + s[4] * 0.015) * body_scale
    arm_r = 0.04 * body_scale
    leg_r = 0.06 * body_scale
    seg = 14  # 원주 분할

    parts_verts = []
    parts_faces = []
    offset = 0

    def _add(center, radius, half_h, segs=seg, rings=8):
        nonlocal offset
        v, f = _capsule(center, radius, half_h, segs, rings)
        parts_verts.append(v)
        parts_faces.append(f + offset)
        offset += len(v)

    # 머리
    _add(np.array([0, h * 0.93, 0], dtype=np.float32), 0.09, 0.045, seg, 10)
    # 목
    _add(np.array([0, h * 0.85, 0], dtype=np.float32), 0.05, 0.03)
    # 상체 (가슴)
    _add(np.array([0, h * 0.72, 0], dtype=np.float32), chest_r, h * 0.08, seg, 10)
    # 복부
    _add(np.array([0, h * 0.58, 0], dtype=np.float32), waist_r, h * 0.06)
    # 골반
    _add(np.array([0, h * 0.48, 0], dtype=np.float32), hip_r, h * 0.04)
    # 왼쪽 상완
    _add(np.array([-shoulder_w, h * 0.72, 0], dtype=np.float32), arm_r, h * 0.08, 10, 6)
    # 왼쪽 전완
    _add(np.array([-shoulder_w - 0.02, h * 0.56, 0], dtype=np.float32), arm_r * 0.85, h * 0.07, 10, 6)
    # 오른쪽 상완
    _add(np.array([shoulder_w, h * 0.72, 0], dtype=np.float32), arm_r, h * 0.08, 10, 6)
    # 오른쪽 전완
    _add(np.array([shoulder_w + 0.02, h * 0.56, 0], dtype=np.float32), arm_r * 0.85, h * 0.07, 10, 6)
    # 왼쪽 허벅지
    _add(np.array([-0.08, h * 0.32, 0], dtype=np.float32), leg_r, h * 0.12, 10, 8)
    # 왼쪽 종아리
    _add(np.array([-0.08, h * 0.14, 0], dtype=np.float32), leg_r * 0.8, h * 0.10, 10, 6)
    # 오른쪽 허벅지
    _add(np.array([0.08, h * 0.32, 0], dtype=np.float32), leg_r, h * 0.12, 10, 8)
    # 오른쪽 종아리
    _add(np.array([0.08, h * 0.14, 0], dtype=np.float32), leg_r * 0.8, h * 0.10, 10, 6)

    all_verts = np.concatenate(parts_verts, axis=0)
    all_faces = np.concatenate(parts_faces, axis=0)

    # 발바닥을 y=0에 정렬
    all_verts[:, 1] -= all_verts[:, 1].min()

    logger.info(
        "인체 캡슐 메쉬 생성: %s (정점=%d, 면=%d, 높이=%.0fcm)",
        preset["preset_id"],
        len(all_verts),
        len(all_faces),
        preset["height_cm"],
    )
    return all_verts, all_faces


# ── GLB 내보내기 ──────────────────────────────────────────────────
def export_to_glb(
    vertices: np.ndarray,
    faces: np.ndarray,
    output_path: Path,
    preset_id: str,
) -> None:
    """메쉬를 GLB 파일로 내보낸다."""
    import trimesh

    mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    mesh.export(str(output_path), file_type="glb")

    size_kb = output_path.stat().st_size / 1024
    logger.info("GLB 내보내기 완료: %s (%.1fKB)", output_path.name, size_kb)


# ── 매니페스트 생성 ───────────────────────────────────────────────
def write_manifest(presets: list[dict], output_dir: Path) -> None:
    """생성된 프리셋 매니페스트 JSON을 작성한다."""
    manifest = []
    for p in presets:
        glb_path = output_dir / f"{p['preset_id']}.glb"
        manifest.append({
            "preset_id": p["preset_id"],
            "gender": p["gender"],
            "size_band": p["size_band"],
            "height_cm": p["height_cm"],
            "glb_file": glb_path.name,
            "glb_exists": glb_path.exists(),
            "glb_size_bytes": glb_path.stat().st_size if glb_path.exists() else 0,
            "model_url": f"/assets/body-presets/{p['preset_id']}.glb",
        })

    manifest_path = output_dir / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    logger.info("매니페스트 작성 완료: %s (%d개 프리셋)", manifest_path, len(manifest))


# ── 메인 실행 ─────────────────────────────────────────────────────
def main() -> None:
    """12개 바디 프리셋 GLB를 생성한다."""
    parser = argparse.ArgumentParser(description="MHR 바디 프리셋 GLB 생성기")
    parser.add_argument(
        "--force",
        action="store_true",
        help="기존 GLB 파일이 있어도 덮어쓴다",
    )
    parser.add_argument(
        "--lod",
        type=int,
        default=2,
        choices=range(7),
        help="MHR LOD 레벨 (0=최고, 6=최저, 기본=2)",
    )
    parser.add_argument(
        "--cpu",
        action="store_true",
        help="GPU 대신 CPU를 강제 사용한다",
    )
    parser.add_argument(
        "--fallback-only",
        action="store_true",
        help="MHR 없이 캡슐 폴백 메쉬만 생성한다",
    )
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
    )

    logger.info("=== MHR 바디 프리셋 생성 시작 ===")
    logger.info("출력 디렉토리: %s", BODY_PRESET_DIR)

    BODY_PRESET_DIR.mkdir(parents=True, exist_ok=True)

    # GPU 감지
    if args.cpu:
        device = "cpu"
        logger.info("CPU 모드가 강제 지정되었습니다.")
    else:
        device = detect_gpu()

    # MHR 사용 여부 결정
    use_mhr = not args.fallback_only
    mhr_assets_path = None

    if use_mhr:
        try:
            mhr_assets_path = ensure_mhr_assets()
            # MHR 임포트 테스트
            import torch
            from mhr.mhr import MHR as _MHR  # noqa: F401

            logger.info("MHR 모듈 확인 완료")
        except Exception as exc:
            logger.warning(
                "MHR을 사용할 수 없습니다 — 캡슐 폴백 모드로 전환: %s", exc
            )
            use_mhr = False

    # 프리셋 생성
    success_count = 0
    fail_count = 0

    for preset in BODY_PRESETS:
        preset_id = preset["preset_id"]
        output_path = BODY_PRESET_DIR / f"{preset_id}.glb"

        if output_path.exists() and not args.force:
            logger.info("이미 존재하여 건너뜁니다: %s", output_path.name)
            success_count += 1
            continue

        try:
            if use_mhr:
                vertices, faces = generate_body_mesh(
                    preset,
                    device=device,
                    lod=args.lod,
                    assets_dir=mhr_assets_path,
                )
            else:
                vertices, faces = generate_body_mesh_fallback(preset)

            export_to_glb(vertices, faces, output_path, preset_id)
            success_count += 1

        except Exception:
            logger.exception("프리셋 생성 실패: %s", preset_id)
            fail_count += 1

            # MHR 실패 시 폴백 시도
            if use_mhr:
                logger.info("폴백 캡슐 메쉬로 재시도: %s", preset_id)
                try:
                    vertices, faces = generate_body_mesh_fallback(preset)
                    export_to_glb(vertices, faces, output_path, preset_id)
                    success_count += 1
                    fail_count -= 1
                except Exception:
                    logger.exception("폴백 메쉬도 생성 실패: %s", preset_id)

    # 매니페스트 작성
    write_manifest(BODY_PRESETS, BODY_PRESET_DIR)

    logger.info(
        "=== 바디 프리셋 생성 완료: 성공=%d, 실패=%d, 전체=%d ===",
        success_count,
        fail_count,
        len(BODY_PRESETS),
    )

    if fail_count > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
