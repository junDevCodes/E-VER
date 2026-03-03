# Context: 3D Mesh AR VTON

## Current State

**세션 6: Design2Cloth + Fabric Diffusion 백엔드 통합 코드 작성 완료**

- 백엔드: Design2Cloth 추론 연결, Fabric Diffusion 텍스처 추출, CORS 와일드카드, setup_laptop.sh 생성
- 프론트엔드: vite.config.ts 원격 백엔드 URL 지원, arStore vrmUrl 기본값 복원, public/models/ 디렉토리 생성
- **빌드 통과 ✅** (`npm run build` 성공)
- **다음**: 4050 랩탑에서 setup_laptop.sh 실행 → 모델 다운로드 → E2E 테스트

### 세션 6에서 변경한 파일

| # | 파일 | 변경 |
|---|------|------|
| 1 | `services/inference/garment_converter/config.py` | vendor dir, Fabric Diffusion config, `_detect_device()` auto GPU, `MESH_INPUT_SIZE` |
| 2 | `services/inference/garment_converter/converter.py` | Design2Cloth: MeshUDF 로드, 실루엣 마스크, UDF→marching cubes, Laplacian smoothing+decimation, planar UV |
| 3 | `services/inference/garment_converter/texture_extractor.py` | Fabric Diffusion: SD 1.5 img2img pipeline, tileable diffuse, Sobel normal map, variance roughness map, singleton pipe |
| 4 | `services/inference/main.py` | CORS `["*"]`, `_log_network_info()` startup, version 0.3.0 |
| 5 | `services/inference/requirements.txt` | ML deps 활성화 (torch, torchvision, opencv-python, trimesh, diffusers, transformers) |
| 6 | `services/inference/setup_laptop.sh` | **신규**: WSL2 원클릭 설치 (uv, PyTorch CUDA 11.8, D2C+FD clone, 방화벽 안내) |
| 7 | `apps/web/vite.config.ts` | `VITE_BACKEND_URL` env var → proxy target (http+ws) |
| 8 | `apps/web/.env.local.example` | **신규**: 환경변수 템플릿 |
| 9 | `apps/web/src/stores/arStore.ts` | `vrmUrl` default: `null` → `"/models/avatar.vrm"` |
| 10 | `apps/web/public/models/.gitkeep` | **신규**: VRM 모델 배치 디렉토리 |

### 유저 핵심 피드백 (중요!)

- **"포켓몬고처럼 AR"** — 카메라 위에 3D 오브젝트 렌더링. Diffusion VTON(이미지 합성) 절대 안 됨
- **"Design2Cloth + Fabric Diffusion 써라"** — 리서치 문서에 정리한 것 활용
- **"비상업 라이선스 OK"** — Design2Cloth 사용 가능
- **"GPU는 RTX 4050 랩탑"** — 이 PC(Intel Arc)는 프론트엔드만
- **"uv 설치되어 있다"** — Python 3.10 사용 가능

## Key Files

### 백엔드 (services/inference/) — 4050 랩탑에서 실행
| 파일 | 상태 | 설명 |
|------|------|------|
| `garment_converter/config.py` | ✅ 수정 | 모델 경로, vendor dir, GPU auto-detect |
| `garment_converter/converter.py` | ✅ 수정 | Design2Cloth 실제 추론 + placeholder fallback |
| `garment_converter/texture_extractor.py` | ✅ 수정 | Fabric Diffusion SD 1.5 pipeline + fallback |
| `garment_converter/auto_rigger.py` | ✅ 이전 구현 | KD-Tree 본 가중치 전이 |
| `garment_converter/glb_exporter.py` | ✅ 이전 구현 | glTF 2.0 GLB 생성 |
| `main.py` | ✅ 수정 | CORS wildcard, network info log |
| `requirements.txt` | ✅ 수정 | ML deps 활성화 |
| `setup_laptop.sh` | ✅ 신규 | WSL2 원클릭 설치 |

### 프론트엔드 (apps/web/) — 이 PC에서 실행
| 파일 | 상태 | 설명 |
|------|------|------|
| `vite.config.ts` | ✅ 수정 | VITE_BACKEND_URL env var proxy |
| `.env.local.example` | ✅ 신규 | 환경변수 템플릿 |
| `public/models/.gitkeep` | ✅ 신규 | VRM 모델 디렉토리 |
| `src/stores/arStore.ts` | ✅ 수정 | vrmUrl default → "/models/avatar.vrm" |
| `src/components/ar/PoseDriver.tsx` | ✅ 이전 구현 | 독립 포즈 감지 |
| `src/components/ar/GarmentMesh3D.tsx` | ✅ 이전 구현 | 3D 토르소 메시 (placeholder) |
| `src/components/TryOnView.tsx` | ✅ 이전 수정 | PoseDriver + GarmentMesh3D 오케스트레이션 |
| `src/hooks/useGarmentConverter.ts` | ✅ 이전 수정 | 이미지 즉시 done, 백엔드 optional |

## Dependencies

### npm (설치 완료, 변경 없음)
- three, @react-three/fiber, @react-three/drei, @types/three
- @pixiv/three-vrm, @mediapipe/tasks-vision, kalidokit, zustand

### pip (requirements.txt, 4050 랩탑에서 설치)
- torch>=2.0.0, torchvision>=0.15.0
- diffusers>=0.25.0, transformers>=4.36.0
- opencv-python>=4.7.0, trimesh>=4.0.0
- fastapi, uvicorn, Pillow, numpy, scipy

## Environment Notes

- Node v24 + npm
- Python: **uv로 3.10~3.14 사용 가능** (이 PC)
- GPU: **Intel Arc 140V** (이 PC, no CUDA) / **RTX 4050** (4050 랩탑, CUDA)
- 4050 랩탑: Windows → WSL2(Ubuntu) 필요 (Design2Cloth pymesh2, MeshUDF CUDA 확장)
- TypeScript strict mode (`noUncheckedIndexedAccess: true`)
- 빌드: `tsc -b && vite build` 통과 필수

## Recent Changes (세션 6 — 2026-03-03)

### git diff --stat (unstaged)
```
.claude/CLAUDE.md                        |   5 +
apps/web/package-lock.json               | 798 +
apps/web/package.json                    |  14 +-
apps/web/src/App.tsx                     | 112 +-
apps/web/src/components/DebugOverlay.tsx |  13 +-
apps/web/src/components/TryOnView.tsx    | 227 +---
apps/web/src/types.ts                    |  58 +
apps/web/tsconfig.tsbuildinfo            |   2 +-
apps/web/vite.config.ts                  |  11 +-
services/inference/main.py               | 128 +-
services/inference/requirements.txt      |   8 +
11 files changed, 1209 insertions(+), 167 deletions(-)
```

### untracked (신규 파일)
```
apps/web/.env.local.example
apps/web/public/models/.gitkeep
apps/web/src/components/TryOnViewLegacy.tsx
apps/web/src/components/ar/  (PoseDriver, GarmentMesh3D, GarmentOverlay2D, ...)
apps/web/src/hooks/ (useBoneMapping, useGarmentBinding, useGarmentConverter, useGpuTier, usePoseEstimation, useVRM)
apps/web/src/lib/  (torsoMesh, coordinateTransform, emaFilter, ...)
apps/web/src/stores/arStore.ts
services/inference/garment_converter/  (converter.py, texture_extractor.py, auto_rigger.py, glb_exporter.py, config.py)
services/inference/setup_laptop.sh
```

### 세션 히스토리
```
세션 6: Design2Cloth + Fabric Diffusion 백엔드 통합 코드, 프론트엔드 원격 연결 설정
세션 5: 런타임 수정 1차 + 유저 피드백 → AR 3D 파이프라인 플랜 작성
세션 4: 런타임 오디트 (19개 파일 리뷰, 버그 15개 발견)
세션 3: Phase 0~11 전체 구현 (30개 파일 생성/수정)
세션 2: 플랜 확정 (Design2Cloth 1순위, 라이선스 제약 없음)
세션 1: 리서치 + 12 Phase 구현 계획 수립
```
