# Context: Pose-Garment Overlay

## Current State (Session 16: 2026-03-06)

### Colab 2mv 멀티뷰 테스트 + 3D 모델 품질 리서치

#### Session 16 추가 발견
- **Hunyuan3D-2mv는 1.1B** (3.3B가 아님!) — 2.1(3.3B)보다 작은 모델
- **Hunyuan3D-2.1(3.3B)은 멀티뷰 미지원** (GitHub issue #143 확인)
- **Hunyuan3D-2mv는 text prompt 미지원** (소스코드 `__call__` 시그니처 확인 — image only)
- **Dream-Hunyuan3D-2.1-Pro**: 낚시. 공식 모델 복사 + SaaS 인프라 씌운 것, 품질 동일
- **LATTICE 10B**: 논문만 있고 코드/가중치 미공개 (회사 정책으로 보류)
- **UltraShape 1.0**: Colab 2026 환경과 deps 호환 안 됨 (PyTorch 2.5 vs 2.10, transformers 4.37 vs 5.0, flash_attn wheel 없음)
- **rembg 배경 제거 추가**: 문어전병 현상(배경이 형상으로 인식)의 원인 → rembg로 해결 예정
- **4뷰 입력 지원 추가**: front(필수) + back/left/right(선택) 업로드

#### Colab 테스트 결과 (RTX PRO 6000 Blackwell 94GB)
- **Hunyuan3D-2.1 single-view**: depth ratio 11% (납작)
- **Hunyuan3D-2.1 + octree 512, steps 50**: depth ratio 8.6% (오히려 감소)
- **Hunyuan3D-2mv front-only (no rembg)**: depth 18.8% (불룩, 팔 아티팩트)
- **Hunyuan3D-2mv front+back (no rembg)**: 문어전병 (배경이 네모판으로 생성)
- **Hunyuan3D-2mv + rembg + 4뷰**: 테스트 예정

#### 모델 크기 정리
| 모델 | 파라미터 | 멀티뷰 | Text prompt |
|------|----------|--------|-------------|
| 2mini-Turbo | 0.6B | X | X |
| 2mv | 1.1B | O (4뷰) | X |
| 2.1 | 3.3B+2B | X | ? (별도 파이프라인) |
| LATTICE | 10B | ? | ? (미공개) |

#### Colab 환경
- GPU: NVIDIA RTX PRO 6000 Blackwell 94GB, CUDA 13.0, PyTorch 2.10.0+cu128
- `hy3dgen` 패키지: `pip install git+Hunyuan3D-2.git` (base repo)
- **주의**: `use_safetensors=False` 필수
- **주의**: 2mv image dict: `{'front': img, 'back': img, 'left': img, 'right': img}`
- **주의**: rembg 배경 제거 필수 (없으면 배경이 형상으로 생성됨)

#### Colab 노트북 구조 (`colab_hunyuan3d_21.ipynb`)
- Step 1: GPU 확인 + hy3dgen + rembg 설치
- Step 2: 2mv Pipeline 로드 (bfloat16, use_safetensors=False)
- Step 3: 1~4뷰 업로드 → rembg 배경제거 → 3D 메시 생성
- Step 4: Gradio API 서버 (auto rembg)
- Step 5: [Optional] FlashVDM / torch.compile 최적화

#### 로컬 API 클라이언트 (`colab_api_client.py`)
- `gradio_client`로 Colab Gradio 서버에 이미지 전송 → OBJ 수신
- 기존 파이프라인과 동일 출력 경로: `test_output/mesh/hunyuan3d_*.obj`

### 메시 품질 비교 요약

| 모델 | Vertices | Depth ratio | 비고 |
|------|----------|-------------|------|
| mini-Turbo (로컬, 기존) | 43K | 5% | 종이처럼 납작 |
| 2.1 single (Colab) | 20K | 11% | 약간 개선 |
| 2.1 single octree=512 (Colab) | 166K | 8.6% | 해상도 높이면 오히려 감소 |
| 2mv front-only (Colab, no rembg) | 166K | 18.8% | 불룩, 팔 아티팩트 |
| 2mv front+back (Colab, no rembg) | ? | ? | 문어전병 (배경 문제) |
| 2mv + rembg + 4뷰 | ? | ? | 테스트 예정 |
| inflate_mesh.py (후처리) | - | ~15-30% | 품질 불만족 |

### 핵심 발견
- 단일뷰 3D 생성은 모델 크기(0.6B→3.3B)와 무관하게 depth collapse 발생
- 2mv는 1.1B로 작지만 멀티뷰 덕에 depth가 나음 (품질/디테일은 부족)
- rembg 배경 제거 안 하면 배경이 네모판 형상으로 생성됨 (필수!)
- 3.3B+멀티뷰 조합은 현재 존재하지 않음
- UltraShape, LATTICE 등 차세대 모델은 Colab 2026 호환 문제
- **Colab deps 충돌이 심각** — PyTorch 2.10, transformers 5.0, flash_attn wheel 부재 등

### 3D 모델 대안 리서치 결과 (Session 16)

#### TRELLIS.2 (Microsoft) — 최유력 대안
- **4B 파라미터**, PBR 지원, 1536³ 해상도, mesh topology 깨끗
- 품질: 현존 최고 수준 (Hunyuan, TripoSR 대비 우위)
- **H100 벤치마크**: 512³=3초, 1024³=17초, 1536³=60초
- **VRAM**: 공식 24GB 최소, **12GB에서도 동작 확인** (RTX 4070, torch.cuda.empty_cache 필요)
- **WSL2에서 out-of-the-box 동작** (Windows Issue #4 참고)
- 설치: `./setup.sh` (conda env, CUDA 12.4, PyTorch 2.6)
- 가중치: `microsoft/TRELLIS.2-4B` (HuggingFace)
- GitHub: https://github.com/microsoft/TRELLIS.2
- **Colab은 deps 충돌로 어려움** → 로컬 설치가 현실적

#### TripoSG (VAST-AI) — 2순위 대안
- 1.5B 파라미터, sharp geometry, Colab 공식 지원
- VRAM 6GB, 10-15초 생성
- GitHub: https://github.com/VAST-AI-Research/TripoSG
- 품질은 TRELLIS.2보다 한 단계 낮음

#### 속도 비교 (TRELLIS.2, 1024³ 기준)
| GPU | VRAM | 예상 시간 | Blackwell 대비 |
|-----|------|-----------|---------------|
| RTX PRO 6000 Blackwell | 94GB | ~15초 | 1x |
| H100 | 80GB | ~17초 | ~1.1x |
| RTX 4070 Super 12GB | 12GB | ~60-90초 | ~4-6x |

#### 전략적 결론
- **Colab 한계**: 2026 Colab 환경(PyTorch 2.10+cu128)과 대부분의 3D 모델(UltraShape, TRELLIS.2)은 deps 충돌. 이전 세대 CUDA/PyTorch 필요.
- **로컬 TRELLIS.2 추천**: 4070 Super 12GB에서 로컬 설치가 가장 현실적. 속도는 Blackwell 대비 4-6x 느리지만 품질 동일. 대량 배치 생성 목적이므로 시간 무관.
- **Hunyuan3D-2mv는 fallback**: rembg + 4뷰 테스트 후에도 품질 부족하면 TRELLIS.2로 전환.
- **Colab은 Hunyuan3D-2mv 전용으로 유지** (이미 동작하는 파이프라인)

## Key Files (Session 16 수정/신규)

| File | Purpose |
|------|---------|
| `services/inference/colab_hunyuan3d_21.ipynb` | **수정**: rembg 추가, 4뷰 입력, prompt 제거 |
| `services/inference/colab_ultrashape.ipynb` | **신규**: UltraShape 2단계 노트북 (Colab 호환 문제로 보류) |
| `services/inference/colab_api_client.py` | 로컬 → Colab API 클라이언트 |
| `research/2Dto3DmodelResearch` | 3D 모델 비교 리서치 요약 보고서 |

### 기존 Key Files (변경 없음)
| File | Purpose |
|------|---------|
| `apps/web/src/components/ar/GarmentModel.tsx` | GLB 로드 + 포즈 기반 위치/스케일/회전 |
| `apps/web/src/stores/arStore.ts` | defaultGarment.glbUrl = "/garment.glb" |
| `services/inference/preprocess_garment.py` | rembg + LAB logo mask + cv2 inpaint |
| `services/inference/test_hunyuan3d.py` | 로컬 Hunyuan3D-2mini-Turbo (대체 예정) |
| `services/inference/inflate_mesh.py` | 메시 팽창 후처리 |
| `services/inference/test_composite_texture.py` | xatlas UV + PBR + 로고 projection |
| `services/inference/blender_rig_tpose.py` | T-pose 리깅 |

## Environment Notes
- **Colab**: RTX PRO 6000 Blackwell 94GB, CUDA 13.0, PyTorch 2.10+cu128 (deps 충돌 주의)
- **로컬 노트북**: RTX 4050 Laptop 6GB, WSL2 Ubuntu 22.04 (텍스처/리깅/프론트엔드)
- **로컬 데스크탑**: RTX 4070 Super 12GB (TRELLIS.2 로컬 설치 후보)
- Colab: Hunyuan3D-2mv 전용 / 로컬 데스크탑: TRELLIS.2 전용 (예정)

## Recent Changes (Session 16)
```
modified:   services/inference/colab_hunyuan3d_21.ipynb  (rembg, 4뷰, prompt 제거)
new file:   services/inference/colab_ultrashape.ipynb    (UltraShape — 호환 문제 보류)
```
