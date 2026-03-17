# 에셋 파이프라인 설계 문서

> AutoFit v2 WebAR — 3D 의류 에셋 생성부터 런타임 배포까지
> **문서 버전**: 1.3 | **최종 갱신**: 2026-03-17

## 1. 개요

AutoFit v2의 3D 에셋 문서는 세 경로를 함께 다룬다.
업로드된 `garment_images`는 3D 전용 자산이 아니라, 2D 이미지 시착(`image_fit_status`) 경로와 프론트 보조 패널이 함께 사용하는 공용 원본 에셋이다.

- **Launch 경로**: 사전 제작/검수된 GLB를 업로드해 카탈로그에 연결
- **Post-Launch/internal 의류 경로**: T-Pose + TRELLIS 기반 의류 3D 자동 생성 파이프라인
- **Post-Launch/internal 아바타 경로**: SAM 3D Body 기반 개인화 리깅 아바타 자동 생성 파이프라인

아래 도식은 내부 GPU 파이프라인을 설명하며, Launch 공식 사용자 경로는 이 파이프라인에 의존하지 않는다.

```
운영자 내부 에셋 생성 파이프라인 (Post-Launch/internal)
    │ Launch 카탈로그는 이 파이프라인 결과 또는 사전 제작 GLB를 사용
    ↓
업체 상품 등록 (관리 대시보드)
    │ 상품 사진 업로드 (정면/후면 필수, 디테일 선택)
    │ 사이즈별 실측 치수 입력
    │ 핏 타입별 변형 정의 (slim/regular/oversize)
    ↓
T-Pose 정규화 (FLUX.2 Klein 9B + Qwen2.5-VL, Google Colab + Gradio)
    │ VLM 자동 분석 (캡셔닝 + 방향 감지 + 로고 감지)
    │ In-context conditioned generation으로 T-Pose 변환
    │ 출력: 정면/후면 T-Pose 이미지 (1536×1024 PNG, 흰색 배경)
    ↓
Image-to-3D 생성 (TRELLIS.2 4B, Google Colab + Gradio)
    │ 입력: 정면 T-Pose 이미지 1장(주 shape 입력) + 후면 이미지 참조
    │ 출력: GLB with PBR (Albedo + Normal + Roughness + Metallic)
    │ [폴백] Hunyuan3D-2mini-Turbo — OBJ 형상만 출력 (품질 열위)
    ↓
후처리 자동화 (Blender 헤드리스 + Python)
    │ Quad Remesher / Instant Meshes 리메쉬 (모바일 3k~8k / 데스크톱 8k~15k tri)
    │ Robust Weight Transfer (VRM 바디 프리셋 → 의류 본 웨이트 전사)
    │ 사이즈 검증: 메쉬 치수 vs 입력 치수 ±2cm 이내
    │ 핏 타입 변형 생성: slim/regular/oversize 스케일링
    ↓
gltf-transform (자동화)
    │ Draco 압축 + KTX2 텍스처 + 최적화
    ↓
최종 GLB → CDN 서빙 → 브라우저 로드


바디 아바타 생성 파이프라인 (Post-Launch/internal)
    │
    ▼
사용자/운영자 전신 사진 업로드
    │ 정면, 서 있는 자세, 좋은 조명
    ↓
SAM 3D Body 추론 (Google Colab + Gradio)
    │ Meta SAM 3D Body DINOv3로 체형 파라미터 추출
    │ MHR TorchScript로 T-Pose 정점 생성
    ↓
Blender 헤드리스 리깅 + GLB 익스포트 (Colab 내)
    │ LOD FBX 정점 오버라이드 + 스켈레톤/스키닝 보존
    │ pygltflib 스키닝 검증
    ↓
리깅 GLB 아바타 → 에셋 스토리지 or 브라우저 직접 사용
```

**의류 에셋:**
- **입력**: 업체가 업로드한 실제 상품 사진 (정면/후면 필수, 디테일 선택, 단일 의류 사진만 허용)
- **출력**: Draco 압축된 GLB + KTX2 텍스처
- **목표**: 모바일 기기에서 60fps 렌더링 가능한 경량 에셋

**바디 아바타:**
- **입력**: 사용자 전신 사진 1장 (정면, 서 있는 자세)
- **출력**: 리깅된 GLB 아바타 (스켈레톤 + 스키닝 웨이트, 50~200KB)
- **목표**: 사용자 체형이 반영된 개인화 아바타로 피팅 정확도 향상

> **바디 아바타 상세 설계**: `docs/AI_VTON_PROTOTYPE.md` Section 4 참조

> 상태 분리 원칙:
> - `asset_status`: 3D GLB 가용 상태
> - `image_fit_status`: 2D 이미지 시착 가용 상태
> 같은 `garment_images`를 공유하되 두 상태는 독립적으로 관리한다.

---

## 2. 에셋 생성 워크플로우

### Step 0: 업체 상품 등록

업체가 관리 대시보드에서 상품을 등록하는 단계이다.

**상품 기본 정보 입력:**
- 상품명, 카테고리(top/bottom/dress/outer/accessory), 소재, 핏, 브랜드

**상품 이미지 업로드:**

| 구분 | 이미지 타입 | 설명 |
|------|-----------|------|
| 필수 | 정면(front) + 후면(back) | 각 1장 이상. 사람 착용샷 불가, 단일 의류 사진만 허용 |
| 선택 | 디테일(detail) | 로고, 버튼, 지퍼, 프린트, 스티치 등 특징 부위 클로즈업 |

> 동일한 업로드 이미지는 다음 세 경로에서 공용 사용한다:
> 1. 3D GLB 생성/검수 입력
> 2. 2D Fashionpedia 속성 인식 및 FLUX 참조 이미지
> 3. 프론트엔드 상품 상세/2D 보조 패널 미리보기

**촬영 방식 권장:**
- 상의는 소매를 좌우로 최대한 펼친 **T-pose 유사 실루엣**으로 배치
- 플랫레이 또는 행거샷 기준, 의류가 프레임의 70% 이상을 차지하도록 촬영
- 측면/다각도 이미지는 현재 공식 최소 입력 요구사항이 아니며, 품질 보조용 선택 입력으로만 취급

**사이즈별 실측 치수 입력:**

| 카테고리 | 필수 치수 항목 |
|---------|---------------|
| 상의 (top) | 어깨너비, 가슴둘레, 총장, 소매길이 |
| 하의 (bottom) | 허리둘레, 힙둘레, 총장, 인심, 밑위 |
| 원피스 (dress) | 어깨너비, 가슴둘레, 허리둘레, 총장 |
| 아우터 (outer) | 어깨너비, 가슴둘레, 총장, 소매길이 |
| 액세서리 (accessory) | 해당 치수만 |

**사이즈**: XS, S, M, L, XL, XXL, FREE

### Step 0.5: T-Pose 정규화 (FLUX.2 Klein 9B, Post-Launch/internal)

> **런타임**: Google Colab 또는 전용 GPU gateway (Post-Launch/internal)

업체가 업로드한 단일 의류 사진(플랫레이, 행거샷 등)을 **T-Pose 정규화 이미지**로 변환하는 전처리 단계이다.

**T-Pose 정규화가 필요한 이유:**
- 소매가 접히거나 몸통에 붙은 사진은 TRELLIS.2가 소매와 몸통을 하나의 덩어리로 인식하여 **소매가 몸통에 붙은 메쉬**를 생성한다
- 소매가 몸통에 붙은 메쉬는 리깅 시 **소매 본에 독립적인 웨이트를 할당할 수 없어** 팔 움직임이 몸통과 함께 뭉개진다
- T-Pose(양팔 수평 펼침)로 정규화하면 소매와 몸통이 분리된 메쉬가 생성되어, VRM Humanoid 본 구조(T-Pose 기준)와 일치하는 **정상적인 리깅이 가능**해진다

| 항목 | 설명 |
|------|------|
| 목적 | 다양한 촬영 조건의 의류 사진 → 표준 T-Pose 이미지 정규화 |
| 생성 모델 | FLUX.2 Klein 9B (Black Forest Labs, 증류 모델) |
| VLM 분석 모델 | Qwen2.5-VL-3B-Instruct (의류 캡셔닝 + 방향 감지 + 로고 감지) |
| 입력 | 단일 의류 사진 정면(front) + 후면(back). 상의는 소매를 최대한 펼친 T-pose 유사 배치 권장 |
| 출력 | T-Pose 정규화 이미지 2장 (정면 + 후면), 1536×1024 PNG, 흰색 배경 |
| 처리 방식 | In-context conditioned generation (8 스텝, bfloat16) |
| GPU 요구 | VRAM 35GB+ (FLUX.2 9B: ~29GB + Qwen2.5-VL: ~6GB) |
| 소요 시간 | 이미지 1장당 약 10~15초 (Blackwell 기준) |
| 상태 추적 | 공개 상태값은 `pending` → `processing` → `ready` / `failed` 4단계만 사용. 세부 단계는 내부 trace로 관리 |

**파이프라인 흐름:**

```
의류 원본 사진 (정면/후면)
    │
    ▼
[Phase 1] VLM 분석 (Qwen2.5-VL-3B-Instruct)
    │ ├── caption_garment() → "a black long-sleeve hooded jacket"
    │ ├── detect_orientation() → "front" / "back"
    │ └── detect_logo() → true / false
    │
    ▼
[Phase 2] 전처리
    │ └── 1536×1024 흰색 캔버스에 70% 채움 비율로 중앙 배치
    │
    ▼
[Phase 3] 조건부 프롬프트 생성 (Anchor-Delta 패턴)
    │ ├── 4분기: (정면/후면) × (로고 유/무)
    │ ├── 반소매 → T-Pose 변환 스킵 (패스스루)
    │ └── 후드 정규화: "laid flat behind neckline"
    │
    ▼
[Phase 4] In-Context Conditioned Generation (FLUX.2 Klein 9B)
    │ └── pipe(prompt=..., image=[preprocessed], steps=8, guidance=2.5)
    │
    ▼
T-Pose 정규화 이미지 (정면 + 후면, 1536×1024 PNG)
    │
    ▼
[다음 단계] → Step 1: Image-to-3D + PBR 생성 (TRELLIS.2)
```

**핵심 기술 결정사항:**

1. **In-context conditioning**: 기존 img2img (strength 파라미터)가 아닌, 입력 이미지를 시각적 토큰으로 전달하는 방식. `image=[preprocessed_img]`로 참조 이미지를 전달하고 텍스트 프롬프트로 변환 지시
2. **Anchor-Delta 프롬프트 패턴**: BFL 권장 패턴 — 변경하지 않을 속성(직물, 색상, 넥라인, 비율)을 앵커링한 후, 변경할 속성(양팔 수평 펼침)을 지시
3. **조건부 로고 프롬프트**: 로고 없는 의류에 "keep same logos" 프롬프트 사용 시 모델이 로고를 환각(hallucinate)하므로, 로고 감지 결과에 따라 프롬프트 분기
4. **독립 정면/후면 생성**: 정면 T-Pose를 후면 생성의 형태 템플릿으로 사용하는 2단계 방식 시도 후, 색상/소재 손실로 인해 독립 생성으로 확정
5. **반소매 패스스루**: 반소매 의류는 소매 수평 확장이 불필요하므로 T-Pose 변환을 건너뜀

> **VLM 교체 이력**: Florence-2 → Qwen2.5-VL-3B 교체. transformers 5.x에서 Florence-2의 `lm_head` 가중치 연결 버그로 캡션 품질 저하 발생.

> **알려진 제한사항**: 후드 상태를 프롬프트로 제어 불가 (in-context 시각 조건이 텍스트 지시를 오버라이드). 정면/후면 후드 불일치가 하류 3D 메쉬 생성에 영향을 줄 수 있음.

**서빙 인터페이스 (Post-Launch/internal 참고):**

| 항목 | 설계 |
|------|------|
| 서빙 방식 | Google Colab Gradio endpoint 또는 내부 GPU gateway |
| 입력 | 정면 이미지 1장 + 후면 이미지 1장 |
| 반환 | 정면 T-Pose 이미지 + 후면 T-Pose 이미지 + 처리 로그 |
| 호출 구조 | 운영자 트리거 또는 async job으로 실행 후 결과 파일 저장 |

**모델 상세:**

| 항목 | FLUX.2 Klein 9B | Qwen2.5-VL-3B-Instruct |
|------|----------------|------------------------|
| 제공처 | Black Forest Labs | Alibaba Qwen |
| 파라미터 | 9B (증류) | 3B |
| HuggingFace | `black-forest-labs/FLUX.2-klein-9B` | `Qwen/Qwen2.5-VL-3B-Instruct` |
| 파이프라인 | `Flux2KleinPipeline` (diffusers git HEAD) | `Qwen2_5_VLForConditionalGeneration` |
| 정밀도 | bfloat16 | bfloat16 |
| VRAM | ~29GB | ~6GB |
| 라이선스 | 확인 필요 | Apache 2.0 |

---

### Step 1: Image-to-3D 메쉬 생성

| 항목 | 설명 |
|------|------|
| 생성 방식 | Post-Launch/internal GPU pipeline 기반 TRELLIS.2 Image-to-3D |
| 입력 | cutout/RGBA 단일 이미지 1장. MVP에서는 **Step 0.5의 정면 T-Pose 이미지**를 주 shape 입력으로 사용하고, 후면 이미지는 texture/QA 참조로 유지 |
| 출력 포맷 | GLB with PBR (Albedo + Normal + Roughness + Metallic). 폴백 경로에서는 OBJ 메쉬 형상만 허용 |
| 처리 방식 | Launch 공식 사용자 경로에는 미노출. Post-Launch/internal async job 또는 운영자 트리거 파이프라인 |
| 상태 추적 | 공개 상태값은 `processing` → `ready` / `failed`만 사용 |

> **기본 모델**: TRELLIS.2 4B (Microsoft, MIT)
>
> | 항목 | 값 |
> |------|-----|
> | 모델 | HuggingFace `microsoft/TRELLIS.2-4B` |
> | 파이프라인 | `Trellis2ImageTo3DPipeline` |
> | VRAM | 24GB+ (A100 권장) |
> | CUDA 확장 | nvdiffrast, CuMesh, FlexGEMM, o-voxel, spconv 필수 빌드 |
> | 서빙 형태 | Google Colab A100 + Gradio endpoint |
> | 기본 출력 | GLB with PBR (Albedo + Normal + Roughness + Metallic) |
> | 추론 속도 | 요청당 수십 초 단위 (A100급 기준) |
>
> TRELLIS.2는 풀 PBR(Albedo + Normal + Roughness + Metallic)을 포함한 GLB를 직접 생성하며,
> 열린 표면(open surface)을 O-Voxel로 네이티브 처리하여 의류 메쉬에 유리하다.
> MVP에서는 이를 Google Colab Gradio endpoint로 서빙하고, 백엔드가 동일 요청 안에서 결과 GLB를 수신·저장한다.
>
> **폴백 모델**: Hunyuan3D-2mini-Turbo (Tencent) — 품질 열위, TRELLIS.2 장애 시 대안
>
> | 항목 | 값 |
> |------|-----|
> | 모델 | HuggingFace `tencent/Hunyuan3D-2mini` (서브폴더: `hunyuan3d-dit-v2-mini-turbo`) |
> | 파이프라인 | `hy3dgen.shapegen.Hunyuan3DDiTFlowMatchingPipeline` |
> | 정밀도 | float16 |
> | 추론 스텝 | 5 (turbo 모드) |
> | VRAM | ~5GB (형상 전용) |
> | 출력 | OBJ 메쉬 (형상만, 텍스처 미포함) |

**주의사항:**
- AI 생성 모델은 폴리곤이 불규칙하므로 반드시 리토폴로지(데시메이션) 수행
- Hunyuan3D 폴백 시 형상만 출력되므로 텍스처는 별도 파이프라인(Step 2-2)에서 처리
- 메쉬 방향(법선)이 뒤집힌 경우 `Recalculate Outside` 적용

**실측 치수 연동:**
- 의류 실측 치수(어깨너비, 가슴둘레, 총장 등)는 **TRELLIS.2 직접 입력값이 아니다**
- 실측 치수는 Step 2의 Blender 후처리에서 메쉬 스케일 보정과 QA 리포트 기준으로 사용된다
- 핏 타입별 변형(slim/regular/oversize)은 후처리 또는 런타임 스케일링에서 파생하며, MVP는 `regular` 기본 메쉬 1종을 우선 생성한다

### Step 2: Blender 후처리 (Image-to-3D 결과물 가공)

Blender 3.6+ 기준으로 Image-to-3D 결과물에 대해 다음 작업을 순차 수행한다.

#### 2-1. 데시메이션 (고폴리 → 저폴리)

> 본 설계에서는 데시메이션 안정성과 파이프라인 일관성을 기준으로 아래 방식을 채택한다.

- 목표 삼각형 수: 모바일 3,000~8,000 / 데스크톱 8,000~15,000

**후처리**: Open3D Laplacian smoothing (3 iterations, lambda=0.5) — 데시메이션 후 표면 정리

#### 2-2. UV 언랩 + 텍스처/PBR 폴백 생성

> 기존 계획(Fabric Diffusion)에서 변경됨. Fabric Diffusion은 원본 로고/프린트를 질감 노이즈로 흡수하여 로고 보존 품질이 떨어져 폐기했다.
> TRELLIS.2는 direct PBR 경로를 가지므로 기본 경로에서는 이 단계를 최소화하고,
> Hunyuan3D 등 형상 전용 폴백에서만 별도 텍스처 파이프라인을 적용한다.

**UV 언랩**: xatlas (`xa.parametrize(verts, faces)`)
- 자동 UV 생성 → UV 좌표 [0,1] 정규화
- **핵심**: xatlas 전에 Open3D Laplacian smoothing 선행 (UV seam 정점 분리 방지)
- 폴백: 정면 뷰 기준 평면 프로젝션 (XY plane)

**기본 경로 (TRELLIS.2 direct PBR 사용)**:
- TRELLIS.2 출력 GLB의 BaseColor / Normal / Roughness / Metallic을 그대로 유지
- 필요 시 KTX2 변환과 채널 정리만 수행

**폴백 경로 (형상 전용 모델용 별도 텍스처 생성)**:
- 전처리: `preprocess_garment.py`
  - `rembg` 배경 제거
  - LAB 색공간 기반 로고/프린트 마스크 검출
  - `cv2.inpaint`로 로고 영역을 메워 **형상 생성 입력**을 깨끗하게 정리
- Tier 1 PBR: `test_tier1_texture.py`
  - FashionCLIP / `open_clip` 기반 소재 분류
  - ambientCG 또는 로컬 PBR 텍스처 라이브러리 lookup
  - 의류 사진의 지배 색상 추출 후 diffuse/basecolor 색상 이동
- Tier 2 PBR: `test_tier2_texture.py`
  - StableMaterials 기반 custom PBR map 생성
  - 소재 프롬프트 생성 후 basecolor/normal/roughness/height/metallic 생성
  - 지배 색상 기준으로 basecolor 색상 이동
- 최종 선택: Tier 2 결과가 있으면 우선 사용, 없으면 Tier 1 사용

**로고 프로젝션** (`test_composite_texture.py`):
- rembg 배경 제거 → LAB 색공간 → 중앙값 대비 색차(threshold 30.0) → 로고 영역 검출
- 정면 3D → 2D 매핑으로 UV 공간에 로고를 투영하여 베이스 텍스처에 합성
- 최종 텍스처: 4096×4096

**PBR 머티리얼**: `metallicFactor=0.0`, `roughnessFactor=0.85`, 노멀맵은 UV 아일랜드 경계 아티팩트 방지를 위해 선택적 적용

#### 2-2b. 관절 주름 노멀맵 베이킹 (P1 Normal Map Animation용)

> CLOTH_SIMULATION.md P1과 연동. 의류 타입별 관절 각도 구간에 따른 주름 노멀맵 프리셋을 사전 베이킹한다.

| 관절 | 각도 구간 | 노멀맵 | 설명 |
|------|----------|--------|------|
| 팔꿈치 | 0°~30° | A | 주름 없음 (펴진 소매) |
| 팔꿈치 | 30°~90° | B | 약한 주름 |
| 팔꿈치 | 90°~150° | C | 강한 주름 |
| 무릎 | 0°~20° | A | 펴진 바지 |
| 무릎 | 20°~70° | B | 약한 주름 |
| 무릎 | 70°~120° | C | 강한 주름 |
| 허리 | 0°~30° | A | 펴진 상태 |
| 허리 | 30°~90° | B | 최대 주름 |

- **생성 방법**: Blender Cloth Sim으로 각 관절 포즈를 설정 → 안정화 → 노멀맵 베이킹
- **출력 경로**: `assets/optimized/wrinkle-maps/{garment_type}/`
- **포맷**: KTX2 (UASTC), 1024×1024 (모바일) / 2048×2048 (데스크톱)
- **의류 타입별 수량**: T셔츠 3장, 셔츠 4장, 바지 3장, 치마 2장, 재킷 4장

#### 2-3. 자동 리깅 (Robust Weight Transfer)

> **[블로커]** 리깅 실패는 VRM 런타임 본 바인딩 전체를 무효화한다. 아래 4-단계 프로세스와 검증 체크리스트를 반드시 준수한다.

- **Robust Weight Transfer** (SIGGRAPH Asia 2023, GPL-3.0) 알고리즘으로 VRM 바디 프리셋의 본 웨이트를 의류 메쉬에 자동 전사한다
- 2단계 알고리즘:
  1. **고신뢰 전사**: VRM 바디 메쉬와 의류 메쉬 간 최근접점 대응으로 신뢰도 높은 영역의 웨이트를 직접 복사
  2. **라플라시안 인페인팅**: 나머지 영역(겨드랑이, 사타구니 등 전사 실패 구간)을 라플라시안 스무딩으로 자동 보간
- GitHub: `https://github.com/sentfromspacevr/robust-weight-transfer`
- 의존성: numpy, scipy, libigl
- Blender 헤드리스에서 Python 스크립트로 완전 자동 실행

##### 4-단계 리깅 프로세스

| 단계 | 작업 | 자동화 수준 | 확인 기준 |
|-----|------|-----------|---------|
| **Step 1** | Robust Weight Transfer 실행 | 완전 자동 (CLI) | 종료 코드 0 + 경고 없음 |
| **Step 2** | 5-포즈 시각 검증 (아래 참조) | 반자동 (Blender 렌더) | 각 포즈 클리핑 없음 |
| **Step 3** | 폴백 트리거 판정 (Step 2 실패 시) | 자동 판정 + 수동 확인 | 폴백 적용 후 Step 2 재수행 |
| **Step 4** | VRM 익스포트 + 런타임 검증 | 반자동 | three-vrm T-포즈 로딩 확인 |

##### 5-포즈 검증 체크리스트

- [ ] **T-pose**: 팔 수평 — 겨드랑이 클리핑 없음
- [ ] **A-pose**: 팔 약 45° 하향 — 어깨 봉합선 유지
- [ ] **팔 굽힘 90°**: 팔꿈치 주름 자연스러움 — 역전 없음
- [ ] **앉기 포즈**: 엉덩이/무릎 굽힘 — 하의 클리핑 없음
- [ ] **걷기 스트라이드**: 다리 30° 벌림 — 허벅지 내측 클리핑 없음

##### 폴백 결정 트리

```
Robust Weight Transfer 실행
      │
      ├─ 성공 → 5-포즈 검증
      │           ├─ 전체 통과 → VRM 익스포트 ✓
      │           └─ 1개 이상 실패
      │                   ├─ 폴백 1: Armature Deform with Automatic Weights
      │                   │          → 5-포즈 재검증 → 통과 → VRM 익스포트 ✓
      │                   ├─ 폴백 2: UniRig (MIT, SIGGRAPH 2025) + VRM 본 리매핑
      │                   │          → 5-포즈 재검증 → 통과 → VRM 익스포트 ✓
      │                   └─ 폴백 3: CLO3D/Marvelous Designer 소스 파일 존재 시
      │                              → CLO3D FBX 익스포트 → Blender 재임포트
      │                              → Robust Weight Transfer 재시도
      └─ 실패 (의존성 오류) → 폴백 1 즉시 적용
```

> **CLO3D/MD 폴백 조건**: 의류 원본 소스 파일(.zprj/.zpac)이 존재하고, CLO3D FBX 익스포트 시 UV/솔기 정보가 보존되는 경우에만 적용. 소스 파일 없으면 폴백 1/2로만 처리.

**폴백별 라이선스 정보**:

| 폴백 | 도구 | 라이선스 | 비용 | 비고 |
|------|------|---------|------|------|
| 기본 | Robust Weight Transfer | GPL-3.0 | 무료 | 서버 측 헤드리스 실행, 배포 이슈 없음 |
| 폴백 1 | Blender Auto Weights | GPL-2+ | 무료 | Blender 내장 |
| 폴백 2 | UniRig | MIT | 무료 | SIGGRAPH 2025, 범용 리깅 |
| 폴백 3 | CLO3D/Marvelous Designer | 상업용 | 유료 (구독) | 소스 파일 필수, 선택적 |

- 의류 타입별 필수 본 구성 (VRM Humanoid 본 이름 기준, **PoseMapper MVP 13본 기준**):

| 의류 타입 | MVP 필수 본 | P1 확장 본 | P2 확장 본 |
|----------|-----------|----------|----------|
| **상의 (반소매)** | spine, chest, **neck**, leftUpperArm, rightUpperArm | upperChest | — |
| **상의 (긴소매)** | 위 + leftLowerArm, rightLowerArm | upperChest, leftHand, rightHand | — |
| **하의** | hips, leftUpperLeg, rightUpperLeg, leftLowerLeg, rightLowerLeg | — | leftFoot, rightFoot |
| **원피스** | 상의(긴소매) + 하의 전체 | 상의 + 하의 P1 | 하의 P2 |
| **아우터** | 상의(긴소매)와 동일 | upperChest (레이어링) | — |

> **주의**: `neck` 본은 상의/원피스/아우터의 네크라인 고정점으로 **MVP 필수**이다. 누락 시 카라/넥라인이 본 추종하지 않음.

#### 2-4. 물리 시뮬레이션 설정 (VAT 베이킹용)
- Cloth 시뮬레이션으로 자연스러운 주름 생성
- VAT(Vertex Animation Texture)로 베이킹하여 런타임 재생
- 프레임 수: 30~60 프레임 (걷기/회전 동작)

#### 2-5. 사이즈 검증 + 핏 타입 변형 생성

**사이즈 검증:**
Blender에서 후처리된 메쉬의 실제 치수를 측정하여 입력 실측 치수와 비교한다.

```python
# scripts/validate_garment_size.py
import bpy
import mathutils

def measure_garment_dimensions(obj):
    """의류 메쉬의 실제 치수를 측정한다."""
    bbox = [obj.matrix_world @ mathutils.Vector(corner) for corner in obj.bound_box]

    width = max(v.x for v in bbox) - min(v.x for v in bbox)   # 어깨너비 방향
    height = max(v.z for v in bbox) - min(v.z for v in bbox)   # 총장 방향
    depth = max(v.y for v in bbox) - min(v.y for v in bbox)    # 가슴둘레 방향

    # ⚠️ 제한사항: 바운딩 박스 기반 검증은 어깨너비, 총장 등 직선 치수에는 유효하나,
    # 가슴둘레/허리둘레 같은 둘레(circumference) 치수는 깊이 축 정보가 필요하므로
    # 바운딩 박스만으로는 정확한 비교가 불가능하다. 둘레 치수는 참고값으로만 사용한다.
    return {
        'width_cm': width * 100,    # Blender 단위(m) → cm
        'height_cm': height * 100,
        'depth_cm': depth * 100,
    }

def validate_against_spec(measured, spec, tolerance_cm=2.0):
    """측정 치수와 입력 스펙 비교. ±tolerance_cm 이내면 통과."""
    results = {}
    for key in spec:
        if key in measured:
            diff = abs(measured[key] - spec[key])
            results[key] = {
                'measured': measured[key],
                'spec': spec[key],
                'diff_cm': diff,
                'pass': diff <= tolerance_cm,
            }
    return results
```

**핏 타입 변형 생성:**

> **MVP 스코프 조정**: 핏 타입별 별도 메쉬 생성(slim/regular/oversize)은 에셋 수량이 3배로
> 증가하므로, MVP에서는 **regular만 제작**한다. slim/oversize는 런타임 스케일링으로 근사하며,
> 후속 작업에서 별도 메쉬로 교체한다.

하나의 기본 메쉬(regular)에서 slim/oversize 변형을 생성하되, 런타임에서는 의류 메시 단독 스케일링으로 끝내지 않는다. 최종 피팅은 `body preset 선택 -> body mesh coarse morph -> garment fit variant 적용` 순서로 진행한다.

```python
# 핏 타입별 스케일 팩터
FIT_SCALE_FACTORS = {
    'slim': {'x': 0.95, 'y': 0.95, 'z': 1.0},     # body morph 이후 의류 여유량 축소
    'regular': {'x': 1.0, 'y': 1.0, 'z': 1.0},    # 기준
    'oversize': {'x': 1.08, 'y': 1.08, 'z': 1.02},  # body morph 이후 의류 여유량 확대
}

def generate_fit_variants(base_obj, output_dir):
    """regular 메쉬에서 slim/oversize 변형을 생성한다."""
    for fit_type, scales in FIT_SCALE_FACTORS.items():
        variant = base_obj.copy()
        variant.data = base_obj.data.copy()
        variant.scale = (scales['x'], scales['y'], scales['z'])
        bpy.context.collection.objects.link(variant)
        # GLB 내보내기
        export_path = f"{output_dir}/{base_obj.name}_{fit_type}.glb"
        # ... 내보내기 로직
```

#### 2-6. Blender Python 자동화 스크립트
```python
# scripts/blender_export.py
# Blender에서 --background 모드로 실행
# 사용법: blender --background --python scripts/blender_export.py -- input.fbx output.glb
```

주요 자동화 항목:
- GLB/OBJ 임포트 (TRELLIS.2 GLB / Hunyuan3D 폴백 OBJ) → 스케일/축 보정
- Quad Remesher / Instant Meshes 리메쉬 (모바일 3k~8k / 데스크톱 8k~15k tri)
- VRM 바디 프리셋 로드 + Robust Weight Transfer 실행
- 바디 preset별 기준 의류 적합도 검증 (extreme preset 포함)
- 머티리얼을 glTF PBR로 변환
- LOD(Level of Detail) 자동 생성
- GLB 내보내기 (Draco 미적용 — 다음 단계에서 처리)

> **자산 설계 원칙**: extreme 체형 대응을 위해 preset coverage를 확장하되, preset 개수 증가만으로 해결하지 않는다. 런타임에서 body mesh coarse morph를 수행할 수 있도록 의류는 기준 바디 대비 residual adjustment가 가능한 구조를 유지한다.

### Step 3: 에셋 최적화

#### gltf-transform: GLB 변환 + Draco 메쉬 압축
```bash
# Draco 압축 적용
npx gltf-transform draco input.glb output.glb \
  --method edgebreaker \
  --encode-speed 5 \
  --decode-speed 5 \
  --quantize-position 14 \
  --quantize-normal 10 \
  --quantize-texcoord 12

# 미사용 데이터 정리
npx gltf-transform prune output.glb output.glb

# 메쉬 결합 (드로우콜 최소화)
npx gltf-transform join output.glb output.glb
```

#### KTX2: 텍스처 압축 (GPU 디코딩)
```bash
# 텍스처를 KTX2 (ETC1S/UASTC) 포맷으로 변환
npx gltf-transform ktx2 output.glb output.glb \
  --slots "baseColorTexture,normalTexture,occlusionTexture,metallicRoughnessTexture" \
  --compression uastc \
  --quality 128
```

#### 검증
```bash
# 폴리곤 수, 텍스처 크기, 파일 크기 확인
npx gltf-transform inspect output.glb
```

검증 기준:
- 삼각형 수가 대상 범위 내인지
- 텍스처 해상도가 규격에 맞는지
- 최종 파일 크기가 목표 이내인지

### 에셋 생성 실패 복구 전략

각 단계별 실패 시 공개 `asset_status`는 `processing` 또는 `failed`로 유지하고, 세부 단계명은 내부 trace 필드에서 관리한다.

| 단계 | 실패 유형 | 공개 asset_status | 복구 전략 | 재시도 |
|------|----------|-------------------|----------|--------|
| Step 1 (TRELLIS.2) | GPU OOM / 추론 실패 | `failed` | 해상도 512³로 다운그레이드 재시도 → 재실패 시 수동 검토 | 최대 2회 |
| Step 1 (TRELLIS.2) | 입력 이미지 품질 부족 | `failed` | 업체에 재업로드 요청 (구체적 가이드라인 안내) | — |
| Step 2 (리토폴로지) | 메쉬 방향 오류 | `processing` | `Recalculate Outside` 자동 적용 후 재시도 | 자동 1회 |
| Step 2 (리깅) | RWT 실패 | `processing` | 폴백 결정 트리 자동 진행 (폴백 1→2→3) | 자동 3단계 |
| Step 2 (사이즈 검증) | ±2cm 초과 | `processing` | Blender 스케일 자동 보정 후 동일 단계에서 재검증 | 자동 1회 |
| Step 3 (압축) | gltf-transform 오류 | `processing` | 압축 없이 원본 GLB 서빙 (임시) + 수동 재처리 큐 | — |
| 전체 | 30분 타임아웃 | `failed` | 운영자 알림 + 수동 재시도 버튼 | 수동 |

> **공개 상태 전이**: `pending` → `processing` → `ready` | `failed`

---

## 3. 에셋 규격

| 대상 | 삼각형 수 | 텍스처 해상도 | 핏 타입 변형 | 파일 크기 목표 |
|------|-----------|---------------|------------|----------------|
| 상의/아우터 (모바일) | 3,000~8,000 | 1024x1024 | MVP: regular만 | < 2MB |
| 상의/아우터 (데스크톱) | 6,000~10,000 | 2048x2048 | MVP: regular만 | < 5MB |
| 하의/원피스 (모바일) | 3,000~8,000 | 1024x1024 | MVP: regular만 | < 2MB |
| 하의/원피스 (데스크톱) | 6,000~10,000 | 2048x2048 | MVP: regular만 | < 5MB |
| 바디 프리셋 (.vrm) | 5,000~10,000 | 1024x1024 | 해당 없음 | < 3MB |
| 액세서리 | 1,000~3,000 | 512x512 | 해당 없음 | < 1MB |

**LOD 전략 (선택사항):**

| LOD 레벨 | 삼각형 비율 | 사용 거리 |
|----------|-------------|-----------|
| LOD0 | 100% | 0~2m |
| LOD1 | 50% | 2~5m |
| LOD2 | 25% | 5m+ |

---

## 4. 텍스처 채널

모든 텍스처는 glTF 2.0 PBR(Metallic-Roughness) 워크플로우를 따른다.

| 채널 | 접미사 | 설명 | 포맷 |
|------|--------|------|------|
| Base Color | `_basecolor` | PBR 기본 색상 (알파 = 투명도) | sRGB |
| Normal | `_normal` | 표면 주름/디테일 (탄젠트 스페이스) | Linear |
| ORM | `_orm` | R=Occlusion, G=Roughness, B=Metallic (팩킹) | Linear |

**ORM 팩킹 규칙:**
- R 채널: Ambient Occlusion (0=차폐, 1=노출)
- G 채널: Roughness (0=매끈, 1=거친)
- B 채널: Metallic (0=비금속, 1=금속 — 의류는 대부분 0)

---

## 5. 네이밍 규칙

### 에셋 파일
```
권장(프로덕션): DB의 ID를 파일 경로에 반영한다.

assets/optimized/garments/<garment_id>/<variant_id>.glb

공개 URL 예시:
/assets/garments/<garment_id>/<variant_id>.glb

참고(개발/샘플용, 사람 친화적 이름):
{category}_{name}_{color}_{size}_{fit_type}.glb

카테고리:
  top     — 상의 (티셔츠, 셔츠 등)
  bottom  — 하의 (바지, 스커트 등)
  dress   — 원피스/투피스
  outer   — 아우터 (자켓, 코트, 가디건 등)
  acc     — 액세서리 (모자, 가방, 안경 등)

핏 타입:
  slim    — 슬림핏
  regular — 레귤러핏(적정핏)
  oversize — 오버핏

예시:
  top_tshirt_white_M_regular.glb
  top_tshirt_white_M_slim.glb
  top_tshirt_white_M_oversize.glb
  outer_jacket_black_L_regular.glb
  bottom_jeans_blue_M_slim.glb
  bottom_skirt_red_S_regular.glb
  dress_summer_floral_M_regular.glb
  acc_cap_navy.glb  (액세서리는 핏 타입 없음)
```

### 텍스처 파일
```
{category}_{name}_{color}_{size}_{fit_type}_{channel}.{ext}

예시:
  top_tshirt_white_M_regular_basecolor.png
  top_tshirt_white_M_regular_normal.png
  top_tshirt_white_M_regular_orm.png
```

---

## 6. 바디 메쉬 프리셋

사용자 체형에 맞는 바디 메쉬를 선택하여 의류를 피팅한다.

### 프리셋 목록

경로: `assets/optimized/body-presets/body_{preset_id}.vrm`

| preset_id | 파일명 | base_gender | size_band |
|-----------|--------|-------------|-----------|
| `male_xs_narrow_balanced` | `body_male_xs_narrow_balanced.vrm` | male | XS |
| `male_s_narrow_tapered` | `body_male_s_narrow_tapered.vrm` | male | S |
| `male_m_balanced_balanced` | `body_male_m_balanced_balanced.vrm` | male | M |
| `male_m_broad_balanced` | `body_male_m_broad_balanced.vrm` | male | M |
| `male_l_broad_full` | `body_male_l_broad_full.vrm` | male | L |
| `male_xxl_balanced_full` | `body_male_xxl_balanced_full.vrm` | male | XXL |
| `female_xs_narrow_balanced` | `body_female_xs_narrow_balanced.vrm` | female | XS |
| `female_s_narrow_tapered` | `body_female_s_narrow_tapered.vrm` | female | S |
| `female_m_balanced_balanced` | `body_female_m_balanced_balanced.vrm` | female | M |
| `female_m_broad_balanced` | `body_female_m_broad_balanced.vrm` | female | M |
| `female_l_broad_full` | `body_female_l_broad_full.vrm` | female | L |
| `female_xxl_balanced_full` | `body_female_xxl_balanced_full.vrm` | female | XXL |

**사이즈 범위**: XS, S, M, L, XL, XXL, FREE

### AI 개인화 바디 아바타 (SAM 3D Body, Post-Launch/internal)

정적 프리셋 12종을 보완하는 경로로, 사용자 전신 사진 1장으로 개인화된 체형의 리깅 GLB 아바타를 자동 생성한다.

| 항목 | 설명 |
|------|------|
| 생성 방식 | SAM 3D Body DINOv3 (`facebook/sam-3d-body-dinov3`) + MHR TorchScript |
| 입력 | 전신 사진 1장 (정면, 서 있는 자세) |
| 출력 | 리깅 GLB (스켈레톤 + 스키닝 웨이트, 50~200KB) |
| 서빙 형태 | Google Colab + Gradio endpoint |
| 장점 | 사용자 고유 체형(45차원 shape params) 반영, 정적 프리셋 대비 피팅 정확도 향상 |
| 폴백 | 인물 미검출/추론 실패 시 정적 프리셋으로 폴백 |

> **상세 기술 설계**: `docs/AI_VTON_PROTOTYPE.md` Section 4 참조

### 바디 메쉬 사양
- 폴리곤: 5,000~10,000 삼각형
- 리깅: VRM Humanoid 아마처 (VRMHumanBoneName 표준)
- 블렌드 셰이프: 체형 조절용 (shoulder_width, waist, hip)
- T-포즈 기준 내보내기

---

## 7. 스크립트

### optimize.sh — gltf-transform + Draco 일괄 압축

```bash
#!/bin/bash
# 사용법: ./scripts/optimize.sh <입력 디렉토리> <출력 디렉토리>
#
# 입력 디렉토리 내 모든 .glb 파일을 Draco 압축 + KTX2 변환하여
# 출력 디렉토리에 저장한다.

INPUT_DIR="${1:?입력 디렉토리를 지정하세요}"
OUTPUT_DIR="${2:?출력 디렉토리를 지정하세요}"

mkdir -p "$OUTPUT_DIR"

for file in "$INPUT_DIR"/*.glb; do
    filename=$(basename "$file")
    echo "[최적화] $filename ..."

    # Draco 압축
    npx gltf-transform draco "$file" "$OUTPUT_DIR/$filename" \
        --method edgebreaker \
        --quantize-position 14 \
        --quantize-normal 10 \
        --quantize-texcoord 12

    # KTX2 텍스처 압축
    npx gltf-transform ktx2 "$OUTPUT_DIR/$filename" "$OUTPUT_DIR/$filename" \
        --compression uastc \
        --quality 128

    # 미사용 데이터 정리
    npx gltf-transform prune "$OUTPUT_DIR/$filename" "$OUTPUT_DIR/$filename"

    echo "[완료] $filename → $(du -h "$OUTPUT_DIR/$filename" | cut -f1)"
done

echo "=== 전체 최적화 완료 ==="
```

### validate.sh — 폴리곤/텍스처/크기 검증

```bash
#!/bin/bash
# 사용법: ./scripts/validate.sh <에셋 디렉토리>
#
# 에셋 디렉토리 내 모든 .glb 파일의 규격을 검증한다.

ASSET_DIR="${1:?에셋 디렉토리를 지정하세요}"
MAX_FILE_SIZE_MB=5
ERRORS=0

for file in "$ASSET_DIR"/*.glb; do
    filename=$(basename "$file")
    filesize=$(du -m "$file" | cut -f1)

    echo "--- 검증: $filename ---"

    # 파일 크기 확인
    if [ "$filesize" -gt "$MAX_FILE_SIZE_MB" ]; then
        echo "  [경고] 파일 크기 초과: ${filesize}MB (목표: <${MAX_FILE_SIZE_MB}MB)"
        ERRORS=$((ERRORS + 1))
    else
        echo "  [통과] 파일 크기: ${filesize}MB"
    fi

    # gltf-transform inspect로 상세 정보 출력
    npx gltf-transform inspect "$file"

    echo ""
done

if [ "$ERRORS" -gt 0 ]; then
    echo "=== 검증 실패: ${ERRORS}개 경고 발견 ==="
    exit 1
else
    echo "=== 전체 검증 통과 ==="
fi
```

---

## 8. 상품 이미지 촬영 가이드

Image-to-3D 입력 품질을 높이기 위한 상품 이미지 촬영 가이드라인이다.

> 현재 공식 최소 입력 요구사항은 **정면(front) 1장 + 후면(back) 1장 필수**, `detail` 선택이다.
> 사람 착용샷은 제외하고, 단일 의류만 촬영한다.
> 상의는 소매를 좌우로 최대한 펼친 **T-pose 유사 배치**를 권장한다.

| 항목 | 권장 사항 |
|------|----------|
| 해상도 | 1024×1024 이상 |
| 배경 | 단색 (흰색/회색 권장) |
| 조명 | 균일한 조명, 강한 그림자 피하기 |
| 구도 | 상품이 화면의 70% 이상 차지 |
| 필수 컷 | 정면 1장 + 후면 1장 |
| 선택 컷 | detail (로고, 버튼, 지퍼, 프린트, 스티치 등) |
| 팔/소매 배치 | 상의는 소매를 좌우로 최대한 펼쳐 T-pose 유사 실루엣 확보 |
| 파일 형식 | JPEG / PNG |
| 파일 크기 | 최대 10MB/장 |

**촬영 팁:**
- 상품의 형태가 명확히 보이도록 주름을 정리한 상태에서 촬영
- 배경과 상품의 색상 대비가 충분해야 AI가 형태를 정확히 인식
- 플랫레이(flat_lay) 촬영 시 상품을 평평하게 펼쳐서 촬영
- 디테일 사진은 로고, 단추, 지퍼, 프린트 등 특징적인 부분을 클로즈업

---

## 8b. 사이즈 정확 메쉬 검증 체크리스트

3D 메쉬가 입력 실측 치수를 정확히 반영하는지 검증하기 위한 체크리스트이다.

### 자동 검증 항목

| # | 검증 항목 | 기준 | 검증 방법 |
|---|----------|------|----------|
| 1 | 메쉬 바운딩 박스 치수 | 입력 치수 ±2cm | Blender Python 스크립트 자동 측정 |
| 2 | 핏 타입 간 크기 차이 | slim < regular < oversize | 세 변형의 바운딩 박스 비교 |
| 3 | 본 가중치 유효성 | 모든 버텍스에 가중치 할당됨 | 가중치 합 > 0 검증 |
| 4 | UV 겹침 없음 | UV 아일랜드 겹침 0% | Blender UV 검증 도구 |
| 5 | 법선 방향 | 외부 방향 일관성 | Blender Recalculate Outside 후 검증 |

### 수동 검증 항목 (QA)

| # | 검증 항목 | 기준 | 검증 방법 |
|---|----------|------|----------|
| 1 | 시각적 비례감 | 자연스러운 의류 비율 | VRM 아바타에 착용 후 목시 검수 |
| 2 | 핏 타입별 실루엣 | slim=밀착, regular=표준, oversize=넉넉 | 세 변형 나란히 비교 |
| 3 | 관절 변형 | 팔/다리 굽힘 시 메쉬 깨짐 없음 | 포즈 변경 테스트 |
| 4 | 텍스처 정합 | 솔기/패턴 일치 | 텍스처 맵핑 시각 검수 |

---

## 9. 디렉토리 구조

```
assets/
├── raw/                        # Image-to-3D 원본 출력 (OBJ/GLB) — Git 미추적
├── blender/                    # Blender 프로젝트/템플릿/스크립트
├── optimized/                  # 최종 런타임 에셋 (압축 GLB — Git 추적)
│   ├── garments/               # 의류 GLB ({garment_id}/{variant_id}.glb)
│   ├── body-presets/           # 바디 프리셋 VRM (body_{gender}_{size}.vrm)
│   ├── textures/               # 공유 텍스처 (KTX2)
│   ├── wrinkle-maps/           # P1 관절 주름 노멀맵 프리셋 (KTX2)
│   │   ├── {garment_type}/     #   e.g., tshirt/, jacket/, pants/
│   │   │   ├── elbow_A.ktx2    #   팔꿈치 0°~30° (주름 없음)
│   │   │   ├── elbow_B.ktx2    #   팔꿈치 30°~90° (약한 주름)
│   │   │   └── elbow_C.ktx2    #   팔꿈치 90°~150° (강한 주름)
│   │   └── ...
│   └── vat/                    # VAT 베이킹 데이터 (P2)
└── scripts/                    # 변환/검증 자동화 스크립트
    ├── blender_rig_tpose.py       # Proxy Body 자동 리깅 (Blender 헤드리스)
    ├── auto_rigger.py             # KD-Tree 웨이트 전사 (Python 단독)
```

> 런타임에서는 정적 서빙 경로를 `/assets/*`로 통일하고,
> 서버(Nginx 등)에서 `assets/optimized/*`를 `/assets/*`로 매핑한다.
