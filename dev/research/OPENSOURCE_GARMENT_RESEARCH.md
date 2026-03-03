# 오픈소스 의류 3D/텍스처/물리 리서치 보고서

> **문서 버전**: 1.0
> **작성일**: 2026-03-03
> **범위**: 팀 리서치 오픈소스 평가 + 기존 아키텍처(TECH_STACK_AND_ARCHITECTURE.md)와의 적합성 분석

---

## 요약 (Executive Summary)

팀이 리서치한 7개 오픈소스 프로젝트를 기존 WebAR 아키텍처(Three.js + R3F + MediaPipe + Kalidokit + SkinnedMesh MVP)와의 적합성 관점에서 평가했다. 결론:

| 프로젝트 | 적합성 | 역할 | 비고 |
|----------|--------|------|------|
| TripoSR | **부적합** | - | 의류 특화 아닌 범용 3D, 유지보수 중단 |
| DreamGaussian | **부적합** | - | 2분/객체, 유지보수 중단 |
| InstantMesh | **부적합** | - | VRAM 22GB+, 유지보수 저조 |
| Design2Cloth | **제한적** | 오프라인 에셋 생성 (대안 있음) | 비상업 라이선스, 의존성 복잡 |
| TailorNet | **컨셉만 참고** | - | 의존성 깨짐, 2020년 코드 |
| Fabric Diffusion | **오프라인 활용 가능** | 텍스처 추출 전처리 | 5초/샘플, SIGGRAPH Asia 2024 |
| **DM-VTON (신규 발굴)** | **서버 모드 강력 후보** | 실시간 VTON 백엔드 | **23ms/40FPS**, T4 GPU |

**핵심 권장사항**: 기존 아키텍처(SkinnedMesh + NormalMap MVP)를 유지하되, 텍스처 품질 향상에 Fabric Diffusion을 오프라인 파이프라인으로 도입하고, 서버 모드 백엔드에 DM-VTON 통합을 검토한다.

---

## 1. 2D → 3D 변환 프로젝트 평가

### 1.1 TripoSR (VAST-AI / Stability AI)

| 항목 | 내용 |
|------|------|
| GitHub | [VAST-AI-Research/TripoSR](https://github.com/VAST-AI-Research/TripoSR) |
| 스타 | ~6,200 |
| 최종 커밋 | 2024-05-14 (**10개월 이상 방치**) |
| 미해결 이슈 | 90개 (메인테이너 응답 없음) |
| 라이선스 | MIT |
| 속도 | ~0.5초 (A100) |
| VRAM | ~6GB (half-precision 시 ~4GB) |

**기술 평가:**
- 단일 이미지 → 3D 메쉬 (LRM 기반, Triplane-NeRF → Marching Cubes)
- Objaverse(범용 객체) 학습 — **의류 데이터 학습 없음**
- Triplane 해상도 64x64로 얇은 천/주름/칼라 디테일 손실
- Marching Cubes는 watertight 메쉬 가정 → 의류(open surface)에 부적합

**후속 프로젝트:**
- **TripoSG / TripoSF** (2025.03, 같은 팀): 차세대 모델, 오픈소스
- **TRELLIS.2** (Microsoft, 2025.12): 4B 파라미터, MIT, open surface 명시 지원, ~3초@512³, 24GB VRAM
- **Hunyuan3D 2.x** (Tencent, 2025): 6-12GB VRAM, PBR 텍스처, 오픈소스

**결론: ❌ 부적합** — 의류 특화 아님, 유지보수 중단, 기존 에셋 파이프라인(Meshy AI → Blender → gltf-transform)이 더 적합

---

### 1.2 DreamGaussian

| 항목 | 내용 |
|------|------|
| GitHub | [dreamgaussian/dreamgaussian](https://github.com/dreamgaussian/dreamgaussian) |
| 스타 | ~4,300 |
| 최종 커밋 | 2024-01-02 (**2년 이상 방치**) |
| 미해결 이슈 | 127개 (응답 제로) |
| 라이선스 | MIT + Gaussian Splatting |
| 속도 | ~2분 (최적화 기반) |
| VRAM | ~8GB |

**기술 평가:**
- SDS(Score Distillation Sampling) + Gaussian Splatting 최적화 방식
- 2단계: Gaussian Splatting 최적화(1분) → 메쉬 추출 + 텍스처 리파인(1분)
- "Janus face" 아티팩트 (다중 얼굴 문제) — 의류 뒷면 생성 실패
- Gaussian Splatting은 볼륨 기반 → 얇은 천 표면 표현에 부적합
- 설치 복잡: 커스텀 CUDA 확장 컴파일 필요, Windows에서 빌드 문제 빈번

**결론: ❌ 부적합** — 너무 느림(2분), 의류 부적합, 유지보수 완전 중단

---

### 1.3 InstantMesh (TencentARC)

| 항목 | 내용 |
|------|------|
| GitHub | [TencentARC/InstantMesh](https://github.com/TencentARC/InstantMesh) |
| 스타 | ~4,300 |
| 최종 커밋 | 2025-01-03 (README 수정만) |
| 미해결 이슈 | 114개 |
| 라이선스 | Apache 2.0 |
| 속도 | ~10초 |
| VRAM | **22-24GB** (RTX 3090/4090에서도 OOM 보고) |

**기술 평가:**
- 2단계: Multi-view Diffusion → Sparse-view LRM 메쉬 예측
- 멀티뷰 일관성으로 뒷면 생성 품질이 TripoSR/DreamGaussian보다 우수
- FlexiCubes 메쉬 추출 — open surface 한계 있음
- Python 3.10+, CUDA 12.1+ 요구
- `huggingface_hub` API 변경으로 기존 코드 깨짐 (이슈 #193)
- `ninja` 빌드 실패 빈번 (이슈 #194)

**결론: ❌ 부적합** — VRAM 요구 과다, 의류 특화 아님, 의존성 깨짐

---

### 1.4 2D→3D 대안 권장

기존 에셋 파이프라인(`ASSET_PIPELINE.md`)에서 이미 결정한 **Meshy AI → Blender → gltf-transform** 워크플로우가 상기 프로젝트들보다 실용적이다. 의류 3D 에셋 생성이 필요한 경우:

| 우선순위 | 도구 | 용도 | VRAM | 속도 |
|---------|------|------|------|------|
| 1순위 | Meshy AI / CLO3D | 의류 특화 3D 생성 | 클라우드 | 즉시 |
| 2순위 | Hunyuan3D 2.x | 범용 사진→3D (PBR) | 6-12GB | 10-25초 |
| 3순위 | TRELLIS.2 | 고품질 open surface 지원 | 24GB | ~3초 |

---

## 2. 의류 특화 프로젝트 평가

### 2.1 Design2Cloth (CVPR 2024)

| 항목 | 내용 |
|------|------|
| GitHub | [jiali-zheng/Design2Cloth](https://github.com/jiali-zheng/Design2Cloth) |
| 스타 | 15 |
| 최종 커밋 | 2024-12-13 |
| 라이선스 | **비상업(Non-commercial research and education only)** |
| 속도 | 수 초 (비벤치마크) |
| VRAM | 추정 6-8GB |

**기술 평가:**
- 2D 실루엣/마스크 → 3D 의류 메쉬 (UDF + Triplane Generator)
- Chamfer Distance 0.12 (DrapeNet 1.14 대비 10배 우수)
- 주름/접힘 디테일 우수 (70% 사용자 선호)
- **단, 생성 모델이지 시뮬레이션 모델이 아님** — 포즈에 따른 변형 없음
- Python 3.8.12 + PyTorch 1.12 + CUDA 11.3 (구버전)
- pymesh2, MeshUDF 등 커스텀 CUDA 컴파일 필요
- 의존성 극도로 복잡: conda 150+ 패키지, pip 120+ 패키지

**기존 아키텍처와의 충돌:**
- **비상업 라이선스** → 상업적 사용 불가 (TECH_STACK.md 기준 MIT/Apache 2.0 우선)
- 정적 의류 메쉬 생성 → SkinnedMesh 본 바인딩(P0)과 결합하려면 추가 리깅 필요
- 런타임 아닌 오프라인 전용

**결론: ⚠️ 제한적** — 비상업 라이선스가 치명적. Meshy AI/CLO3D 대비 이점 불분명

---

### 2.2 TailorNet (CVPR 2020 Oral)

| 항목 | 내용 |
|------|------|
| GitHub | [chaitanya100100/TailorNet](https://github.com/chaitanya100100/TailorNet) |
| 스타 | 428 |
| 최종 코드 커밋 | 2020-06 (**6년 전**) |
| 라이선스 | 미명시 |
| 속도 | **~20ms/프레임 (50FPS)** |
| VRAM | GTX 1060 (3-6GB) 동작 확인 |

**기술 평가:**
- SMPL 포즈/체형/스타일 → 의류 버텍스 변위 예측
- 저주파(체형) + 고주파(주름) 분리 학습
- **의류 타입별 별도 모델**: T셔츠, 셔츠, 바지, 반바지, 치마
- 물리 시뮬레이션 대비 1,000배 빠름
- Per-vertex 에러: 4.8~11.2mm

**치명적 문제:**
- `psbody.mesh` (Max Planck 라이브러리) 설치 불가 — Python 3.9+ 비호환
- `chumpy` 의존성 깨짐
- 새 의류 타입 추가 불가 (재학습 필요, 학습 데이터 미공개)
- 텍스처 미지원 — 지오메트리만

**컨셉 가치:**
TailorNet의 "포즈 → 의류 변위" 컨셉은 우리 P0(SkinnedMesh 본 바인딩)과 유사하나, SkinnedMesh가 더 실용적이고 범용적이다. TailorNet의 고주파 주름 생성 아이디어는 P1(Normal Map Animation)에서 이미 반영되어 있다.

**후속 프로젝트:**

| 프로젝트 | 연도 | 특징 | FPS | 범용성 |
|----------|------|------|-----|--------|
| HOOD | CVPR 2023 | 계층적 GNN, 단일 모델 | 7 FPS | 모든 의류 |
| ContourCraft | SIGGRAPH 2024 | HOOD 확장, 다중 레이어 | ~7 FPS | 모든 의류 |
| GAPS | 3DV 2024 | 자기지도, 느슨한 의류 | 미벤치마크 | 모든 의류 |

- HOOD/ContourCraft: 7FPS → **30fps 렌더 타겟에 미달**, 서버 모드 15fps 전송 제한에도 부족
- 단일 모델로 모든 의류 처리 가능한 점은 TailorNet 대비 진보

**결론: ❌ 코드 사용 불가, 컨셉만 참고** — 기존 P0(SkinnedMesh) + P1(NormalMap) 전략이 TailorNet 컨셉을 이미 대체

---

## 3. 텍스처/질감 프로젝트 평가

### 3.1 Fabric Diffusion (SIGGRAPH Asia 2024)

| 항목 | 내용 |
|------|------|
| GitHub | [humansensinglab/fabric-diffusion](https://github.com/humansensinglab/fabric-diffusion) |
| 스타 | 101 |
| 최종 커밋 | 2025-01-02 |
| 라이선스 | X11 (MIT 변형) — **상업 이용 가능** |
| 속도 | ~5초/샘플 (A6000) |
| VRAM | 추정 4-8GB (SD 1.5 기반) |

**기술 평가:**
- 실제 옷 사진 → 왜곡 없는 tileable 텍스처 타일 추출
- Stable Diffusion v1.5 기반, circular padding으로 타일링 보장
- PBR 재질 생성 가능: diffuse, normal, roughness, metallic (MatFusion 파인튜닝)
- FID 12.44 (기존 최고 34.39 대비 64% 개선)

**기존 아키텍처와의 적합성:**
```
기존 에셋 파이프라인:
  Meshy AI → Blender → gltf-transform → GLB

Fabric Diffusion 통합 시:
  실제 옷 사진 → [Fabric Diffusion] → tileable 텍스처 + PBR 맵
                                         ↓
  Meshy AI → Blender → [텍스처 적용] → gltf-transform → GLB
```

- ASSET_PIPELINE.md의 텍스처 채널(Base Color, Normal, ORM)과 직접 매핑
- 오프라인 전처리 → 런타임 성능 영향 제로
- MIT 호환 라이선스 ✅

**한계:**
- 반복 패턴이 아닌 텍스처(로고, 비대칭 프린트)에 약함
- 가죽 텍스처 품질 저하
- 학습 코드 미공개 (추론만 가능)
- 복잡한 프린트 패턴 한계

**실행 환경 (uv 활용):**
```bash
# Python 3.10 환경 (SD 1.5 호환)
uv venv --python 3.10 .venv-fabric
source .venv-fabric/bin/activate
# conda environment.yml 기반 pip 변환 설치
pip install torch torchvision diffusers transformers
# HuggingFace 모델 다운로드
python download_models.py
```

**결론: ✅ 오프라인 파이프라인 도입 권장** — 에셋 파이프라인에 텍스처 추출 단계로 통합 가능

---

## 4. 신규 발굴: 실시간 VTON 모델

리서치 과정에서 기존 서버 모드(`vton_adapter.py`)에 통합 가능한 실시간 VTON 모델을 발굴했다.

### 4.1 DM-VTON (WACV 2024) ⭐ 강력 추천

| 항목 | 내용 |
|------|------|
| GitHub | [KiseKloset/DM-VTON](https://github.com/KiseKloset/DM-VTON) |
| 스타 | 141 |
| 최종 업데이트 | 2024-06 |
| 라이선스 | 확인 필요 |
| 속도 | **23ms / 40 FPS (Tesla T4)** |
| 모델 크기 | **37.8 MB** |
| VRAM | T4 (16GB) — 실제 사용량 낮을 것으로 추정 |

**왜 주목해야 하는가:**
- 유일하게 **실시간 가능**한 VTON 모델 (23ms → 15fps 전송 제한에 여유)
- Knowledge Distillation: 고품질 teacher 모델 → 경량 student 모델
- GAN 기반 워핑 + 생성 (Diffusion이 아님 → 빠름)
- FID 28.2 (teacher 26.5 대비 약간 하락, 속도 100배+ 개선)

**서버 모드 통합 시나리오:**
```
현재 서버 모드 (vton_adapter.py):
  process_frame() → 입력 프레임 그대로 반환 (echo mock)

DM-VTON 통합 시:
  process_frame(frame, garment, meta) →
    1. frame에서 인체 파싱/포즈 추출
    2. garment 워핑 (thin-plate spline)
    3. 워핑된 garment + frame 블렌딩
    4. 결과 프레임 반환

  레이턴시: ~23ms (추론) + ~10ms (전/후처리) ≈ 33ms
  → 서버 모드 15fps 전송 제한 내 충분
```

**의존성 (uv 설치 가능):**
```bash
uv venv --python 3.10 .venv-dmvton
# PyTorch + torchvision (CUDA 11.8 or 12.1)
# 가벼운 의존성 — 대규모 diffusion 모델 불필요
```

### 4.2 CatVTON (ICLR 2025) — 고품질 대안

| 항목 | 내용 |
|------|------|
| GitHub | [Zheng-Chong/CatVTON](https://github.com/Zheng-Chong/CatVTON) |
| 속도 | ~11초/이미지 |
| VRAM | <8GB |
| 특징 | 학습 파라미터 49M만 (899M 중), 소비자 GPU 동작 |

- Diffusion 기반이라 품질 우수하나 **실시간 불가**
- 비디오 변형(CatV2TON) 존재
- 오프라인 배치 처리나 고품질 결과물 필요 시 대안

### 4.3 VTON 모델 비교표

| 모델 | 속도 | VRAM | 품질(FID↓) | 실시간? | 웹 통합 |
|------|------|------|-----------|---------|---------|
| **DM-VTON** | **23ms** | T4(16GB) | 28.2 | **✅ YES** | vton_adapter.py |
| CatVTON | ~11초 | <8GB | 우수 | ❌ | 배치 전용 |
| IDM-VTON | ~17초 | A100급 | 최고 | ❌ | 배치 전용 |
| StableVITON | ~7초 | 높음 | 우수 | ❌ | 배치 전용 |
| OOTDiffusion | ~46초 | L40S급 | 우수 | ❌ | 배치 전용 |

---

## 5. 웹 기반 실시간 천 물리/렌더링

### 5.1 WebGPU Cloth Simulation

기존 `CLOTH_SIMULATION.md`에서 P3(스코프 아웃)으로 분류한 WebGPU XPBD의 최신 현황:

| 프로젝트 | 성능 | 특징 | 비고 |
|----------|------|------|------|
| [nakjun/Cloth-Simulation-WebGPU](https://github.com/nakjun/Cloth-Simulation-WebGPU) | 640K 노드 60FPS | Mass-Spring + BVH 충돌 | 2024.11, 스타 20 |
| [three-simplecloth](https://github.com/bandinopla/three-simplecloth) | 실시간 | **Three.js 모듈**, SkinnedMesh 지원 | **2026.02**, 스타 30 |
| [ccincotti3/webgpu_cloth_simulator](https://github.com/ccincotti3/webgpu_cloth_simulator) | 실시간 | XPBD, 교육용 | 스타 낮음 |

**three-simplecloth 주목:**
- Three.js 모듈 → R3F와 직접 통합 가능
- SkinnedMesh의 특정 버텍스를 cloth physics로 전환 (vertex painting 방식)
- 골격 애니메이션 + 천 물리 하이브리드
- 구체 충돌체, 중력, 바람, 감쇠 파라미터
- WebGPU compute shader 사용
- **2026년 2월 생성** — 가장 최신

이 라이브러리는 기존 P0(SkinnedMesh 본 바인딩)과 P3(런타임 물리) 사이의 **중간 계층**으로 활용 가능:
```
P0: SkinnedMesh 본 바인딩 (전체 메쉬)
  ↓
P0.5 (신규): three-simplecloth (치맛단, 소매 끝단 등 자유 노드만 물리 적용)
  ↓
P1: Normal Map Animation (주름 시각 보완)
```

### 5.2 Gaussian Splatting 브라우저 렌더링

| 렌더러 | 기반 | FPS | 특징 |
|--------|------|-----|------|
| [antimatter15/splat](https://github.com/antimatter15/splat) | WebGL 1.0 | ~60fps 렌더 / ~4fps 소팅 | 정적 씬만, 호환성 높음 |
| [Visionary](https://github.com/Visionary-Laboratory/visionary) | WebGPU + ONNX | 60-135x WebGL 대비 | 3DGS, 4DGS, 뉴럴 아바타 |

- 현 단계에서 Gaussian Splatting은 의류 렌더링에 적용하기엔 **파이프라인 미성숙**
- "의류 사진 → Gaussian Splat 학습 → 실시간 AR 오버레이" 엔드투엔드 시스템 없음
- **로드맵 P4** 수준으로 분류 (2년+ 전망)

### 5.3 ONNX Runtime Web + WebGPU

- ONNX Runtime Web v1.17+에서 WebGPU 백엔드 지원
- 트랜스포머 모델 WebGL 대비 **10배 빠름**
- DM-VTON을 ONNX로 변환하면 **브라우저에서 직접 추론 가능성** 있음
- 현실적으로는 서버 모드가 더 안정적

---

## 6. 통합 권장사항

### 6.1 즉시 적용 가능 (MVP 범위)

#### A. Fabric Diffusion → 에셋 파이프라인 통합

```
ASSET_PIPELINE.md 업데이트:

Step 0 (신규): 텍스처 추출
  실제 옷 사진 → Fabric Diffusion → tileable 텍스처 타일
                                      → PBR 맵 (normal, roughness, metallic)

Step 1: AI 의류 생성 (Meshy AI / CLO3D)
Step 2: Blender 후처리 (리토폴로지 + Step 0 텍스처 적용)
Step 3: gltf-transform 최적화
```

**필요 리소스:**
- Python 3.10 환경 (uv)
- GPU: 4-8GB VRAM (RTX 3060 이상)
- 시간: 설치 1시간, 실행 5초/샘플

#### B. DM-VTON → 서버 모드 백엔드

```python
# services/inference/vton_adapter.py 확장
def process_frame(frame_bytes, garment_bytes, meta=None) -> bytes:
    # MVP: echo 대신 DM-VTON 추론
    result = dm_vton_model.infer(frame_bytes, garment_bytes)
    return result
```

**필요 리소스:**
- Python 3.10 환경 (uv)
- GPU: T4 16GB (AWS g4dn.xlarge ~$0.53/hr)
- 레이턴시: ~33ms (15fps 전송 제한 내)

### 6.2 단기 확장 (P0.5)

#### C. three-simplecloth → 부분 물리

- SkinnedMesh의 치맛단/소매 끝단에만 cloth physics 적용
- WebGPU 지원 브라우저에서 활성화, 미지원 시 P0(본 바인딩)만 폴백
- 기존 `CLOTH_SIMULATION.md` P3에서 분리하여 **경량화된 중간 단계**로 편입

### 6.3 장기 로드맵

| 시점 | 항목 | 도구 |
|------|------|------|
| 즉시 | 텍스처 품질 향상 | Fabric Diffusion |
| 즉시 | 서버 모드 실시간 VTON | DM-VTON |
| 1-2개월 | 부분 천 물리 | three-simplecloth |
| 3-6개월 | 브라우저 내 VTON 추론 | DM-VTON → ONNX → WebGPU |
| 6개월+ | Gaussian Splatting 의류 | Visionary + 커스텀 파이프라인 |

---

## 7. 의존성 충돌 체크리스트

### 7.1 Python 환경 분리 (uv)

```bash
# 환경 1: Fabric Diffusion (텍스처 추출)
uv venv --python 3.10 .venv-fabric
# PyTorch 2.x + diffusers + transformers

# 환경 2: DM-VTON (서버 모드 백엔드)
uv venv --python 3.10 .venv-dmvton
# PyTorch 2.x + torchvision

# 환경 3: 기존 FastAPI 백엔드
# services/inference/requirements.txt (FastAPI + Pillow, PyTorch 불필요)
```

### 7.2 주요 의존성 호환성

| 패키지 | Fabric Diffusion | DM-VTON | 충돌? |
|--------|------------------|---------|-------|
| Python | 3.10 | 3.10 | ✅ 호환 |
| PyTorch | 2.x (CUDA 11.8/12.1) | 2.x 호환 | ✅ |
| torchvision | 필요 | 필요 | ✅ |
| diffusers | 필요 | 불필요 | ✅ 충돌 없음 |
| CUDA | 11.8 or 12.1 | 11.8 or 12.1 | ✅ |

동일 Python 3.10 + CUDA 12.1 환경에서 두 모델 공존 가능하나, **격리된 venv 권장**.

### 7.3 알려진 이슈 및 회피책

| 프로젝트 | 이슈 | 해결책 |
|----------|------|--------|
| Fabric Diffusion | HuggingFace 모델 다운로드 속도 | `HF_HUB_ENABLE_HF_TRANSFER=1` 설정 |
| DM-VTON | 학습 데이터 VITON-HD 필요 | 추론 전용 가중치만 사용 시 불필요 |
| three-simplecloth | WebGPU 브라우저 지원 | Chrome 113+, 폴백 로직 필수 |
| MediaPipe | WASM 초기 로드 지연 | CDN 캐싱 + 프리로드 |

---

## 8. 결론

### 팀 리서치 오픈소스 최종 판정

| 프로젝트 | 판정 | 사유 |
|----------|------|------|
| TripoSR | ❌ 불채택 | 의류 부적합, 유지보수 중단, 에셋 파이프라인 대체 존재 |
| DreamGaussian | ❌ 불채택 | 느림(2분), 설치 복잡, 유지보수 중단 |
| InstantMesh | ❌ 불채택 | VRAM 과다(22GB+), 의존성 깨짐 |
| Design2Cloth | ❌ 불채택 | **비상업 라이선스**, 정적 생성만, 의존성 복잡 |
| TailorNet | ❌ 불채택 | 의존성 완전 깨짐, 6년 전 코드, 컨셉은 P0에서 이미 반영 |
| Fabric Diffusion | ✅ **오프라인 채택** | MIT 호환, PBR 텍스처 추출, 에셋 파이프라인 통합 |

### 신규 발굴 추가 권장

| 프로젝트 | 판정 | 사유 |
|----------|------|------|
| DM-VTON | ✅ **서버 모드 채택 후보** | 23ms 실시간, 37.8MB 경량, vton_adapter.py 직접 통합 |
| three-simplecloth | ✅ **P0.5 후보** | Three.js 네이티브, SkinnedMesh 하이브리드, 2026년 최신 |
| TRELLIS.2 | 📋 에셋 파이프라인 대안 | MIT, open surface 지원, 고품질 3D 생성 |
| Hunyuan3D 2.x | 📋 에셋 파이프라인 대안 | 저VRAM(6GB), PBR, 오픈소스 |
