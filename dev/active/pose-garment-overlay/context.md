# Context: Pose-Garment Overlay

## Current State (Session 15: 2026-03-06)

### Colab Hunyuan3D-2.1 / 2mv Gradio API 구축 중

#### 리서치 완료
- `research/2Dto3DmodelResearch` — NotebookLM으로 3개 보고서 요약 정리
- Top 3 추천: (1) Era3D+2mv 멀티뷰, (2) Hunyuan3D-2.1 단일, (3) TRELLIS.2
- TRELLIS.2는 Colab 이식 복잡 → 보류

#### Colab 테스트 결과 (RTX PRO 6000 Blackwell 94GB)
- **Hunyuan3D-2.1 single-view**: depth ratio 11% (여전히 납작, mini-Turbo 5% 대비 약간 개선)
- **Hunyuan3D-2.1 + octree 512, steps 50**: depth ratio 8.6% (오히려 줄어듦 — 높은 해상도가 보수적)
- **Hunyuan3D-2mv front-only**: depth ratio 18.8% (개선, 하지만 너무 불룩하고 팔에 아티팩트)
- **Hunyuan3D-2mv front+back**: 테스트 예정

#### Colab 환경
- GPU: NVIDIA RTX PRO 6000 Blackwell 94GB, CUDA 13.0, PyTorch 2.10.0+cu128
- `hy3dgen` 패키지: `pip install git+Hunyuan3D-2.git` (base repo)
- 모델 가중치: HuggingFace에서 자동 다운로드
- **주의**: `use_safetensors=False` 필수 (2.1 모델은 .ckpt만 존재)
- **주의**: `total_memory` 사용 (PyTorch 2.10에서 `total_mem` 없음)
- **주의**: 2mv는 image를 dict로 전달: `{'front': img, 'back': img}`

#### Colab 노트북 구조 (`colab_hunyuan3d_21.ipynb`)
- Step 1: GPU 확인 + hy3dgen 설치
- Step 2: 2mv Pipeline 로드 (bfloat16, use_safetensors=False)
- Step 3: Front+Back 2장 업로드 → 3D 메시 생성
- Step 4: Gradio API 서버 (share=True → public URL)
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
| 2mv front-only (Colab) | 166K | 18.8% | 불룩, 팔 아티팩트 |
| 2mv front+back (Colab) | ? | ? | 테스트 예정 |
| inflate_mesh.py (후처리) | - | ~15-30% | 품질 불만족 (사용자 피드백) |

### 핵심 발견
- 단일뷰 3D 생성은 모델 크기(0.6B→3.3B)와 무관하게 depth collapse 발생
- octree/steps 올리면 오히려 보수적으로 변해 depth 감소할 수 있음
- 2mv 멀티뷰가 근본 해결이지만 단일 front만으로는 아티팩트 발생
- Front+Back 2장 입력이 현실적 최적해 (쇼핑몰 이미지 활용 가능)

## Key Files (Session 15 신규/수정)

| File | Purpose |
|------|---------|
| `services/inference/colab_hunyuan3d_21.ipynb` | **신규**: Colab Gradio API 노트북 (2mv 지원) |
| `services/inference/colab_api_client.py` | **신규**: 로컬 → Colab API 클라이언트 |
| `research/2Dto3DmodelResearch` | **신규**: 3D 모델 비교 리서치 요약 보고서 |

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
- **Colab**: RTX PRO 6000 Blackwell 94GB, CUDA 13.0, PyTorch 2.10+cu128
- **로컬**: RTX 4050 Laptop 6GB, WSL2 Ubuntu 22.04
- Colab은 3D 생성 전용, 로컬은 텍스처/리깅/프론트엔드

## Recent Changes (Session 15)
```
new file:   services/inference/colab_hunyuan3d_21.ipynb
new file:   services/inference/colab_api_client.py
new file:   research/2Dto3DmodelResearch
```
