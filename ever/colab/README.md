# Colab Notebook Assets

Colab GPU 서비스 노트북과 recipe를 관리한다. 각 디렉터리는 독립적으로 Colab에서 실행 가능하다.

## Active Notebooks

| Directory | Purpose | Runtime |
|---|---|---|
| `vton-flux/` | 사람 사진 + 의류 → 착장 전신 이미지 (VTON FLUX) | Colab A100 |
| `trellis2/` | Image → 3D GLB 생성 (TRELLIS.2) | Colab A100 |
| `unirig/` | Static GLB → rigged GLB (UniRig 52-joint) | Colab A100 |

## Local GPU Services

| Service | Purpose | Location |
|---|---|---|
| Masking | Rigged GLB → 상의만 visible (clothing mask) | `ever/backend/scripts/masking_server.py` |

## Archived (git history only)

`sam3d-body-avatar/`, `flux2-tpose/` — 현재 파이프라인에서 제거됨.

## Directory Structure

```
{service}/
├── {service}.ipynb           # 메인 노트북
└── recipe/
    ├── recipe.yaml           # GPU/Python/디스크 요구사항
    ├── notebook_manifest.yaml # 셀별 설명
    ├── docs/
    │   ├── context.md        # 포팅 이슈, 알려진 문제
    │   ├── plan.md           # 구현 계획
    │   └── tasks.md          # 작업 체크리스트
    └── requirements*.txt     # pip 의존성
```
