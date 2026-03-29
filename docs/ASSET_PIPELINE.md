# 에셋 파이프라인 설계 문서

> Ever v2 WebAR — 3D 의류 에셋 생성부터 런타임 배포까지
> **문서 버전**: 2.1 | **최종 갱신**: 2026-03-29

## 1. 개요

Ever v2의 현재 기본 3D 에셋 파이프라인은 **카탈로그 고정모델 파이프라인**이다.
현재 기본 등록 UI는 의류 사진 중심으로 동작하며, 별도 사이즈 차트를 수집하지 않아도 파이프라인을 요청할 수 있다. 이 경우 백엔드는 기본 `M/L/XL` 사이즈를 자동 생성한 뒤 서버 고정 모델(남/여 T-pose)에 VTON FLUX로 옷을 입혀 사이즈별 착장 이미지를 만들고, 이를 다시 Trellis → UniRig → Masking으로 처리해 사이즈별 GLB를 생성한다.

> 현재 기본 설정(`AUTO_PIPELINE_ON_FRONT_UPLOAD=true`)에서는 front 이미지 업로드 시 기존 front-image pipeline도 자동 트리거될 수 있다. 기본 업체 등록 폼은 업로드 후 별도로 `catalog-pipeline/run`을 호출하므로, 실제로는 두 경로가 함께 시작될 수 있다.

- **수동 경로**: 사전 제작/검수된 GLB를 업로드해 의류 또는 variant에 연결
- **자동 생성 경로**: VTON FLUX → Trellis.2 → UniRig → Masking AI → 사이즈별 GLB + VTON 이미지 저장

아래 도식은 현재 활성 자동 생성 경로를 설명한다.

```
자동 생성 에셋 파이프라인 (카탈로그 고정모델)
    ↓
업체 상품 등록 (관리 대시보드)
    │ 상품 사진 업로드 (현재 기본 UI는 이미지 타입 선택 없음, 업로드 파일이 모두 front로 등록됨)
    │ 사이즈별 실측 치수 입력 (선택, 미입력 시 기본 M/L/XL 생성)
    ↓
VTON FLUX (서버 고정 모델 착장 이미지 생성)
    │ 고정 모델 이미지 + 의류 front 이미지 + 사이즈 차트 입력
    │ 출력: 사이즈별 전신 착장 이미지
    ↓
Image-to-3D 생성 (TRELLIS.2 4B, FastAPI+ngrok task API)
    │ 입력: 사이즈별 VTON 시착 이미지 1장
    │ 출력: GLB with PBR (Albedo + Normal + Roughness + Metallic)
    │ [폴백] Hunyuan3D-2mini-Turbo — OBJ 형상만 출력 (품질 열위)
    ↓
자동 리깅 (UniRig, SIGGRAPH 2025)
    │ 52-joint 스켈레톤 자동 생성 + 스키닝 웨이트 할당
    │ 입력: TRELLIS.2 출력 GLB (unrigged)
    │ 출력: rigged GLB (52 joints + skin weights)
    ↓
Masking AI (상반신 마스킹)
    │ 의류 영역만 보존, 비의류 영역(피부, 배경) 제거
    │ 출력: masked rigged GLB (의류 메쉬만 포함)
    │ QA: 마스킹 커버리지 ≥ 90%, 아티팩트 검사
    ↓
산출물 저장
    │ `garment_generated_artifacts` upsert
    │ garment.asset_status = ready / rigging_failed 동기화
    ↓
사이즈별 GLB + VTON 이미지 → CDN/파일 서빙 → WebAR overlay
```

**의류 에셋:**
- **입력**: 업체가 업로드한 실제 상품 사진 (정면 필수 / 후면 선택, 디테일 선택, 단일 의류 사진만 허용)
- **출력**: 검증된 masked rigged GLB + 사이즈별 VTON 이미지
- **목표**: 모바일 기기에서 60fps 렌더링 가능한 경량 에셋, WebAR 오버레이로 사용자 위에 합성

> 상태 분리 원칙:
> - `garments.asset_status`: 내부 8단계 상태 (`uploaded` ~ `ready`)
> - `pipeline_jobs.public_status`: 작업 추적 상태 (`pending` / `processing` / `completed` / `failed`)
> - `garment_generated_artifacts`: 사이즈별 `vton_image` / `glb` 산출물 메타데이터

---

## 2. 에셋 생성 워크플로우

### Step 0: 업체 상품 등록

업체가 관리 대시보드에서 상품을 등록하는 단계이다.

**상품 기본 정보 입력:**
- 현재 기본 업체 등록 UI: 상품명, 카테고리, 설명
- 소재/외부 URL/썸네일/브랜드 범위 등 추가 메타데이터는 운영자 또는 API 경로에서 보강 가능

**상품 이미지 업로드:**

| 구분 | 이미지 타입 | 설명 |
|------|-----------|------|
| 현재 UI 기본값 | front | 현재 기본 업체 등록 UI는 모든 업로드 파일을 `front`로 등록 |
| API/운영 경로 선택 입력 | back | 후면 이미지. 직접 API 호출 시 사용 가능 |
| API/운영 경로 선택 입력 | detail | 로고, 버튼, 지퍼, 프린트, 스티치 등 특징 부위 클로즈업 |

> 동일한 업로드 이미지는 다음 세 경로에서 공용 사용한다:
> 1. 카탈로그 고정모델 VTON 입력
> 2. 내부 `generate-3d` 폴백 입력 (`vton_fullbody` 없을 때 front 사용)
> 3. 프론트엔드 상품 상세 미리보기

**촬영 방식 권장:**
- 플랫레이 또는 행거샷 기준, 의류가 프레임의 70% 이상을 차지하도록 촬영
- 측면/다각도 이미지는 현재 공식 최소 입력 요구사항이 아니며, 품질 보조용 선택 입력으로만 취급

**사이즈별 실측 치수 입력(선택):**

| 카테고리 | 필수 치수 항목 |
|---------|---------------|
| 상의 (top) | 어깨너비, 가슴단면, 총장, 소매길이 |
| 하의 (bottom) | 허리단면, 힙단면, 총장, 인심, 밑위 |
| 원피스 (dress) | 어깨너비, 가슴단면, 허리단면, 총장 |
| 아우터 (outer) | 어깨너비, 가슴단면, 총장, 소매길이 |
| 액세서리 (accessory) | 해당 치수만 |

**사이즈**: XS, S, M, L, XL, XXL, 2XL, 3XL, FREE

> 현재 기본 업체 등록 UI는 사이즈 입력 폼도, image_type 선택 UI도 제공하지 않는다. 운영/API 경로에서 sizes를 미리 등록하지 않으면 백엔드는 기본 `M/L/XL` 값을 생성하고, 업로드 파일은 모두 `front`로 취급된다.

### Step 0.5: VTON FLUX (고정모델 착장 이미지 생성)

> **런타임**: FastAPI + pyngrok HTTP task contract

카탈로그 파이프라인은 업체가 업로드한 의류 이미지를 서버 고정 모델(남/여)과 결합해 **사이즈별 착장 이미지**를 생성한다.
이 단계는 `POST /api/v1/garments/{id}/catalog-pipeline/run` 이후 백그라운드에서 시작되며, 시작 전 VTON/Trellis/UniRig/Masking 4개 서비스 헬스체크를 수행한다.

| 항목 | 설명 |
|------|------|
| 목적 | 의류 사진 + 사이즈 정보(없으면 기본 M/L/XL) → 사이즈별 전신 착장 이미지 생성 |
| 처리 방식 | `/analyze` + `/generate` 호출 후 결과 파일 저장 |
| 입력 | 고정 모델 이미지, 의류 정면(front), 사이즈 정보 또는 fallback 기본 사이즈, fit_model_gender |
| 출력 | 사이즈별 전신 착장 이미지 |
| 상태 추적 | `pipeline_jobs.current_stage = vton`, `garments.asset_status = trellis_pending` |

**파이프라인 흐름:**

```
의류 원본 사진 + 사이즈 정보(선택)
    │
    ▼
[Phase 1] /analyze
    │ └── 사이즈별 프롬프트 + 추천 사이즈 생성
    │
    ▼
[Phase 2] /generate (사이즈별 병렬)
    │ └── 사이즈별 착장 이미지 생성 + artifact 저장
    │
    ▼
사이즈별 전신 시착 이미지
    │
    ▼
[다음 단계] → Step 1: Image-to-3D + PBR 생성 (TRELLIS.2)
```

**핵심 기술 결정사항:**

1. **고정 모델 기준**: 남/여 기본 모델 사진과 키/몸무게 파라미터를 설정으로 관리한다.
2. **사이즈별 병렬 생성**: VTON 출력은 size별로 저장되며, 이후 GLB도 size별로 생성된다.
3. **재시도 시 skip**: 기존 VTON/Trellis/UniRig 결과 파일이 존재하면 해당 단계는 건너뛴다.

---

### Step 1: Image-to-3D 메쉬 생성

| 항목 | 설명 |
|------|------|
| 생성 방식 | GPU pipeline 기반 TRELLIS.2 Image-to-3D |
| 입력 | cutout/RGBA 단일 이미지 1장. **Step 0.5의 VTON 시착 이미지**를 주 shape 입력으로 사용한다 |
| 출력 포맷 | GLB with PBR (Albedo + Normal + Roughness + Metallic). 폴백 경로에서는 OBJ 메쉬 형상만 허용 |
| 처리 방식 | 카탈로그 파이프라인의 활성 단계. FastAPI가 task 제출/폴링/다운로드를 담당 |
| 상태 추적 | `pipeline_jobs.current_stage = trellis`, `public_status = processing` |

> **기본 모델**: TRELLIS.2 4B (Microsoft, MIT)
>
> | 항목 | 값 |
> |------|-----|
> | 모델 | HuggingFace `microsoft/TRELLIS.2-4B` |
> | 파이프라인 | `Trellis2ImageTo3DPipeline` |
> | VRAM | 24GB+ (A100 권장) |
> | CUDA 확장 | nvdiffrast, CuMesh, FlexGEMM, o-voxel, spconv 필수 빌드 |
> | 서빙 형태 | Google Colab A100 + FastAPI+ngrok (`/generate`) |
> | 기본 출력 | GLB with PBR (Albedo + Normal + Roughness + Metallic) |
> | 추론 속도 | 요청당 수십 초 단위 (A100급 기준) |
>
> TRELLIS.2는 풀 PBR(Albedo + Normal + Roughness + Metallic)을 포함한 GLB를 직접 생성하며,
> 열린 표면(open surface)을 O-Voxel로 네이티브 처리하여 의류 메쉬에 유리하다.
> 현재는 FastAPI+ngrok task API를 우선 사용하고, 결과 파일은 백엔드가 다운로드 후 `garment_generated_artifacts`에 저장한다.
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
- 의류 실측 치수(어깨너비, 가슴단면, 총장 등)는 **TRELLIS.2 직접 입력값이 아니다**
- 실측 치수는 Step 2의 후처리에서 메쉬 스케일 보정과 QA 리포트 기준으로 사용된다

### Step 2: UniRig 자동 리깅 + Masking AI (TRELLIS.2 결과물 가공)

TRELLIS.2 출력 GLB에 대해 UniRig 자동 리깅과 Masking AI를 순차 수행한다.

#### 2-1. 데시메이션 (고폴리 → 저폴리)

> 본 설계에서는 데시메이션 안정성과 파이프라인 일관성을 기준으로 아래 방식을 채택한다.

- 목표 삼각형 수: 기본값 5,000 (RIGGING_TARGET_FACE_COUNT 환경변수로 설정 가능). 모바일 5,000~8,000 / 데스크톱 8,000~15,000

**후처리**: Open3D Laplacian smoothing (3 iterations, lambda=0.5) — 데시메이션 후 표면 정리

#### 2-2. PBR 텍스처 처리

> TRELLIS.2는 direct PBR 경로를 가지므로 기본 경로에서는 이 단계를 최소화하고,
> Hunyuan3D 등 형상 전용 폴백에서만 별도 텍스처 파이프라인을 적용한다.

**기본 경로 (TRELLIS.2 direct PBR 사용)**:
- TRELLIS.2 출력 GLB의 BaseColor / Normal / Roughness / Metallic을 그대로 유지
- 필요 시 KTX2 변환과 채널 정리만 수행

**PBR 머티리얼**: `metallicFactor=0.0`, `roughnessFactor=0.85`, 노멀맵은 UV 아일랜드 경계 아티팩트 방지를 위해 선택적 적용

#### 2-3. 자동 리깅 (UniRig — 정식 경로)

> **[블로커]** 리깅 실패는 런타임 본 바인딩 전체를 무효화한다. 아래 프로세스와 검증 체크리스트를 반드시 준수한다.

UniRig(MIT, SIGGRAPH 2025)를 정식 리깅 도구로 사용하여 TRELLIS.2 출력 메쉬에 52-joint 스켈레톤과 스키닝 웨이트를 자동 생성한다.

| 항목 | 설명 |
|------|------|
| 도구 | UniRig (MIT, SIGGRAPH 2025) |
| 입력 | TRELLIS.2 출력 GLB (unrigged mesh + PBR) |
| 출력 | rigged GLB (52 joints + skin weights) |
| 스켈레톤 | 52-joint 범용 스켈레톤 (인체 주요 관절 포함) |
| 실행 환경 | GPU 서버 (Colab 또는 전용 GPU gateway) |
| 라이선스 | MIT |

**리깅 프로세스:**

| 단계 | 작업 | 자동화 수준 | 확인 기준 |
|-----|------|-----------|---------|
| **Step 1** | UniRig 실행 (스켈레톤 + 스키닝) | 완전 자동 (CLI) | 종료 코드 0 + joint count == 52 |
| **Step 2** | 5-포즈 시각 검증 | 자동 렌더 + QA | 각 포즈 클리핑 없음 |
| **Step 3** | GLB 익스포트 + 런타임 검증 | 자동 | GLTFLoader 로딩 확인 |

**5-포즈 검증 체크리스트:**

- [ ] **T-pose**: 팔 수평 -- 겨드랑이 클리핑 없음
- [ ] **A-pose**: 팔 약 45도 하향 -- 어깨 봉합선 유지
- [ ] **팔 굽힘 90도**: 팔꿈치 주름 자연스러움 -- 역전 없음
- [ ] **앉기 포즈**: 엉덩이/무릎 굽힘 -- 하의 클리핑 없음
- [ ] **걷기 스트라이드**: 다리 30도 벌림 -- 허벅지 내측 클리핑 없음

**폴백:**

```
UniRig 실행
      │
      ├─ 성공 → 5-포즈 검증
      │           ├─ 전체 통과 → Masking AI 단계로 진행 ✓
      │           └─ 1개 이상 실패 → 수동 검토 큐 등록
      │
      └─ 실패 (추론 오류 / GPU OOM)
                  └─ 재시도 (최대 2회) → 재실패 시 수동 검토 큐
```

**라이선스**: MIT

#### 2-4. Masking AI (상반신 마스킹)

> VTON 시착 이미지 기반 3D 변환 결과에는 피부, 배경, 비의류 영역이 포함될 수 있다.
> Masking AI는 의류 영역만 분리하여 WebAR 오버레이에 적합한 masked GLB를 생성한다.

| 항목 | 설명 |
|------|------|
| 목적 | rigged GLB에서 비의류 영역(피부, 배경, 머리카락 등) 제거 |
| 입력 | UniRig 출력 rigged GLB (52 joints) |
| 출력 | masked rigged GLB (의류 메쉬만 포함, 스켈레톤 보존) |
| 처리 방식 | 세그멘테이션 기반 메쉬 마스킹 (vertex/face 단위 필터링) |
| 실행 환경 | GPU 서버 (Colab 또는 전용 GPU gateway) |

**마스킹 QA 기준:**

| 검증 항목 | 기준 | 실패 시 처리 |
|----------|------|------------|
| 마스킹 커버리지 | 의류 영역 >= 90% 보존 | 임계값 조정 후 재시도 |
| 아티팩트 검사 | 부유 정점/고립 면 없음 | 자동 정리 (isolated vertex removal) |
| 스켈레톤 무결성 | 마스킹 후 joint count 보존 | 마스킹 실패 — 수동 검토 |
| 바운딩 박스 | 의류 영역이 원본의 30~100% 범위 | 마스킹 비율 이상 — 수동 검토 |

**실패 처리:**
- 마스킹 커버리지 미달 (< 90%): 임계값 완화 후 1회 재시도 → 재실패 시 수동 검토 큐
- 스켈레톤 손상: 마스킹 전 GLB로 롤백 + 수동 마스킹 큐 등록
- 전체 실패 시 `pipeline_jobs.public_status` = `failed`, `garments.asset_status` = `rigging_failed` + 운영자 알림

**저장 규칙:**
- 마스킹 전 rigged GLB: `assets/intermediate/{garment_id}/rigged.glb` (디버깅용 보존)
- 마스킹 후 최종 GLB: `CATALOG_GENERATED_DIR/{garment_id}/{garment_size_id}/final_{size}.glb`
- 마스킹 메타데이터: QA 결과, 커버리지 비율, 처리 시간을 내부 trace에 기록

### Step 3: 후속/수동 에셋 최적화 참고

> 현재 코드의 활성 카탈로그 파이프라인은 `VTON → Trellis → UniRig → Masking`까지만 수행하고 `final.glb`를 저장한다.
> 아래 `gltf-transform` 예시는 운영 경로가 아니라 후속 또는 수동 최적화 참고안이다.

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

각 단계별 실패 시 `pipeline_jobs.public_status`와 `garments.asset_status`를 함께 본다. 작업 자체가 계속 진행 중이면 `public_status=processing`, 최종 실패면 `public_status=failed`이며, 의류 레코드는 보통 `trellis_pending`/`rigging_in_progress` 또는 최종 `rigging_failed`로 남는다.

| 단계 | 실패 유형 | 작업 상태 | 복구 전략 | 재시도 |
|------|----------|----------|----------|--------|
| Step 0.5 (VTON) | VTON API 오류 / 타임아웃 | `failed` | VTON API 재호출 → 재실패 시 수동 검토 | 최대 2회 |
| Step 1 (TRELLIS.2) | GPU OOM / 추론 실패 | `failed` | 해상도/파라미터 조정 후 재시도 → 재실패 시 수동 검토 | 최대 2회 |
| Step 1 (TRELLIS.2) | 입력 이미지 품질 부족 | `failed` | 업체에 재업로드 요청 (구체적 가이드라인 안내) | -- |
| Step 2 (리토폴로지) | 메쉬 방향 오류 | `processing` | `Recalculate Outside` 자동 적용 후 재시도 | 자동 1회 |
| Step 2 (UniRig 리깅) | UniRig 추론 실패 | `processing` | 재시도 (최대 2회) → 재실패 시 수동 검토 큐 | 최대 2회 |
| Step 2 (Masking AI) | 마스킹 커버리지 미달 | `processing` | 임계값 완화 후 재시도 → 재실패 시 수동 검토 큐 | 자동 1회 |
| Step 2 (Masking AI) | 스켈레톤 손상 | `processing` | 마스킹 전 GLB로 롤백 + 수동 마스킹 큐 등록 | -- |
| 전체 | 30분 타임아웃 | `failed` | 운영자 알림 + 수동 재시도 버튼 | 수동 |

> **상태 전이**:
> - 작업 상태: `pipeline_jobs.public_status = pending → processing → completed | failed`
> - 의류 상태: `garments.asset_status = uploaded → trellis_pending → ... → ready | rigging_failed`

---

## 3. 에셋 규격

| 대상 | 삼각형 수 | 텍스처 해상도 | 사이즈 변형 | 파일 크기 목표 |
|------|-----------|---------------|------------|----------------|
| 상의/아우터 (모바일) | 5,000~8,000 | 1024x1024 | S~3XL 독립 GLB | < 2MB |
| 상의/아우터 (데스크톱) | 6,000~10,000 | 2048x2048 | S~3XL 독립 GLB | < 5MB |
| 하의/원피스 (모바일) | 5,000~8,000 | 1024x1024 | S~3XL 독립 GLB | < 2MB |
| 하의/원피스 (데스크톱) | 6,000~10,000 | 2048x2048 | S~3XL 독립 GLB | < 5MB |
| UniRig rigged 의류 GLB | 5,000~10,000 tri, 52 joints | — | 해당 없음 | < 5MB |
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
{category}_{name}_{color}_{size_label}.glb

카테고리:
  top     — 상의 (티셔츠, 셔츠 등)
  bottom  — 하의 (바지, 스커트 등)
  dress   — 원피스/투피스
  outer   — 아우터 (자켓, 코트, 가디건 등)
  acc     — 액세서리 (모자, 가방, 안경 등)

사이즈 라벨 (size_label):
  S / M / L / XL / 2XL / 3XL
  각 사이즈별 독립 GLB (Lattice Modifier로 M 기준 비균일 변형)

예시:
  top_tshirt_white_S.glb
  top_tshirt_white_M.glb
  top_tshirt_white_L.glb
  outer_jacket_black_XL.glb
  bottom_jeans_blue_2XL.glb
  bottom_skirt_red_S.glb
  dress_summer_floral_M.glb
  acc_cap_navy.glb  (액세서리는 사이즈 없음)
```

### 텍스처 파일
```
{category}_{name}_{color}_{size_label}_{channel}.{ext}

예시:
  top_tshirt_white_M_basecolor.png
  top_tshirt_white_M_normal.png
  top_tshirt_white_M_orm.png
```

---

## 6. 리깅 기준

### UniRig 52-joint 스켈레톤

UniRig가 생성하는 52-joint 범용 스켈레톤이 파이프라인의 표준 스켈레톤이다.

| 항목 | 값 |
|------|-----|
| 스켈레톤 | UniRig 52-joint (인체 주요 관절) |
| 리깅 도구 | UniRig (MIT, SIGGRAPH 2025) |
| 입력 | TRELLIS.2 출력 unrigged GLB |
| 출력 | rigged GLB (52 joints + skin weights) |

### 의류 메쉬 사양
- 폴리곤: 기본값 5,000 (RIGGING_TARGET_FACE_COUNT 환경변수로 설정 가능), 최대 10,000 삼각형
- 리깅: UniRig 52-joint 스켈레톤
- Masking AI 후 의류 영역만 보존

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

> 현재 공식 최소 입력 요구사항은 **정면(front) 1장 필수 / 후면(back) 선택**, `detail` 선택이다.
> 사람 착용샷은 제외하고, 단일 의류만 촬영한다.

| 항목 | 권장 사항 |
|------|----------|
| 해상도 | 1024×1024 이상 |
| 배경 | 단색 (흰색/회색 권장) |
| 조명 | 균일한 조명, 강한 그림자 피하기 |
| 구도 | 상품이 화면의 70% 이상 차지 |
| 필수 컷 | 정면 1장 필수 / 후면 1장 선택 |
| 선택 컷 | detail (로고, 버튼, 지퍼, 프린트, 스티치 등) |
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
| 1 | 메쉬 바운딩 박스 치수 | 입력 치수 +/-2cm | Python 스크립트 자동 측정 (trimesh/Open3D) |
| 2 | 사이즈별 메쉬 크기 차이 | S < M < L < XL < 2XL < 3XL | 사이즈별 GLB 바운딩 박스 비교 |
| 3 | 본 가중치 유효성 | 모든 버텍스에 가중치 할당됨 | 가중치 합 > 0 검증 |
| 4 | UV 겹침 없음 | UV 아일랜드 겹침 0% | UV 검증 스크립트 |
| 5 | 법선 방향 | 외부 방향 일관성 | Recalculate Outside 후 검증 |
| 6 | 마스킹 커버리지 | 의류 영역 >= 90% 보존 | Masking AI QA 자동 검증 |
| 7 | 스켈레톤 무결성 | 마스킹 후 52 joints 보존 | joint count 자동 검증 |

### 수동 검증 항목 (QA)

| # | 검증 항목 | 기준 | 검증 방법 |
|---|----------|------|----------|
| 1 | 시각적 비례감 | 자연스러운 의류 비율 | WebAR 오버레이 착용 후 목시 검수 |
| 2 | 사이즈별 실루엣 | S~3XL 각 사이즈 비례감 자연스러움 | 사이즈별 GLB 나란히 비교 |
| 3 | 관절 변형 | 팔/다리 굽힘 시 메쉬 깨짐 없음 | 포즈 변경 테스트 |
| 4 | 텍스처 정합 | 솔기/패턴 일치 | 텍스처 맵핑 시각 검수 |

---

## 9. 디렉토리 구조

```
assets/
├── raw/                        # Image-to-3D 원본 출력 (OBJ/GLB) — Git 미추적
├── intermediate/               # 중간 산출물 (UniRig rigged GLB 등) — 디버깅용
│   └── {garment_id}/
│       └── rigged.glb          # 마스킹 전 rigged GLB
├── optimized/                  # 최종 런타임 에셋 (압축 GLB — Git 추적)
│   ├── garments/               # masked rigged 의류 GLB ({garment_id}/{variant_id}.glb)
│   ├── textures/               # 공유 텍스처 (KTX2)
│   ├── wrinkle-maps/           # P0.5 관절 주름 노멀맵 프리셋 (KTX2)
│   │   ├── {garment_type}/     #   e.g., tshirt/, jacket/, pants/
│   │   │   ├── elbow_A.ktx2    #   팔꿈치 0~30도 (주름 없음)
│   │   │   ├── elbow_B.ktx2    #   팔꿈치 30~90도 (약한 주름)
│   │   │   └── elbow_C.ktx2    #   팔꿈치 90~150도 (강한 주름)
│   │   └── ...
│   └── vat/                    # VAT 베이킹 데이터 (P2)
└── scripts/                    # 변환/검증 자동화 스크립트
```

> 런타임에서는 정적 서빙 경로를 `/assets/*`로 통일하고,
> 서버(Nginx 등)에서 `assets/optimized/*`를 `/assets/*`로 매핑한다.
