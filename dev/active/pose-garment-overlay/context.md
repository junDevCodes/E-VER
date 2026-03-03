# Context: 3D Mesh AR VTON

## Current State

**세션 7: 4050 랩탑 WSL2 환경 설정 + 백엔드 서버 테스트**

- WSL2 Ubuntu 22.04 설치 완료
- `setup_laptop.sh` 성공적 실행 (모든 7단계 완료)
- **PyTorch 2.7.1+cu118, CUDA available: True** ✅
- **`/health` 엔드포인트 정상 응답** `{"status":"ok"}` ✅
- **`/api/convert-garment` 500 에러** — converter.py가 실제 Design2Cloth API와 불일치
- `requirements.txt`에 `python-multipart` 추가
- **다음**: converter.py를 실제 Design2Cloth API에 맞게 수정 + meshudf Cython 빌드 (gcc 필요)

### 세션 7 발견사항 (중요!)

1. **이 PC가 4050 랩탑** — 이전 세션의 "프론트엔드 전용 PC"가 아니라 4050 랩탑 자체
2. **converter.py의 Design2Cloth 연동 코드가 실제 API와 불일치**:
   - 잘못: `from models.network import MeshUDFNet` → 존재하지 않음
   - 올바른: `from models.D2C_Model import Design2Cloth_Model`
   - 모델 초기화: `Design2Cloth_Model(ckpt, latent_size=64)` — checkpoint dict를 생성자에 전달
   - 추론: `model(mask_tensor.cuda(), shape_tensor.cuda())` → latent codes
   - 메시 추출: `meshudf.get_mesh_from_udf(udf_func, ...)` — 자체 UDF 함수 정의 필요
   - shape 입력: (1, 10) float32 벡터 (기본값: `[4, 2.5, 0, 0, 0, 0, 0, 0, 0, 0]`)
3. **meshudf Cython 확장 빌드 필요**: `_marching_cubes_lewiner_cy.pyx` → gcc + python3.10-dev 필요
4. **WSL2에서 sudo 패스워드 필요** → build-essential 설치를 유저가 직접 해야 함

### 세션 7에서 변경한 파일

| # | 파일 | 변경 |
|---|------|------|
| 1 | `services/inference/requirements.txt` | `python-multipart>=0.0.20` 추가 |
| 2 | `services/inference/setup_laptop.sh` | CRLF→LF 변환 (WSL2 호환) |

### 유저 핵심 피드백 (중요!)

- **"포켓몬고처럼 AR"** — 카메라 위에 3D 오브젝트 렌더링. Diffusion VTON(이미지 합성) 절대 안 됨
- **"Design2Cloth + Fabric Diffusion 써라"** — 리서치 문서에 정리한 것 활용
- **"비상업 라이선스 OK"** — Design2Cloth 사용 가능
- **"GPU는 RTX 4050 랩탑"** — WSL2 Ubuntu에서 백엔드 실행
- **"다른 PC에서 다시 설치해서 테스트"** — 이 PC 환경은 참고용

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

## Recent Changes (세션 7 — 2026-03-03)

### git diff --stat
```
services/inference/requirements.txt | 1 +  (python-multipart 추가)
```

### WSL2 설치로 생성된 파일 (gitignore, 커밋 불필요)
```
services/inference/.venv/           — WSL2 Python 3.10 venv
services/inference/vendor/design2cloth/  — Design2Cloth 클론
services/inference/vendor/fabric-diffusion/ — Fabric Diffusion 클론
services/inference/models/design2cloth/D2C_ckpt.pt — 체크포인트 450MB
```

### 세션 히스토리
```
세션 7: WSL2 환경 설정, setup_laptop.sh 실행, 백엔드 health OK, converter.py API 불일치 발견
세션 6: Design2Cloth + Fabric Diffusion 백엔드 통합 코드, 프론트엔드 원격 연결 설정
세션 5: 런타임 수정 1차 + 유저 피드백 → AR 3D 파이프라인 플랜 작성
세션 4: 런타임 오디트 (19개 파일 리뷰, 버그 15개 발견)
세션 3: Phase 0~11 전체 구현 (30개 파일 생성/수정)
세션 2: 플랜 확정 (Design2Cloth 1순위, 라이선스 제약 없음)
세션 1: 리서치 + 12 Phase 구현 계획 수립
```
