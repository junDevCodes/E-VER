# E-VER SDK 구현 계획서

## 1. 문서 목적

- E-VER = SDK (독립 웹앱 아님), 외부 쇼핑몰 임베드 형태의 가상 시착 솔루션.
- 임베디드 비전 작업(E0~E5)이 완료되어 측정 파이프라인이 안정화됨 (501건 테스트, 빌드 통과).
- 본 계획서는 그 위에 **AR 가상 시착 렌더링 파이프라인**을 구축하는 작업을 다룬다.
- 기존 기획 문서 대비 서비스 재정의 9건이 반영됨.

## 2. 서비스 재정의 (기존 기획 대비 변경)

| 항목 | 기존 | 변경 |
|---|---|---|
| E-VER 성격 | 독립 웹앱 | SDK (외부 쇼핑몰 임베드) |
| FitEvaluation | P0 | P3 (구현 안 함) |
| 런타임 물리 시뮬레이션 | P3 | P0 |
| SDK 모듈화 | P3 | P0 |
| Depth/Occlusion/Lighting | P2 | P0 |
| 렌더링 | 아바타 화면 표시 | AR 오버레이 전용 (아바타 비표시) |
| 카탈로그/회원/대시보드 | 포함 | 삭제 (SDK이므로) |

## 3. 완료된 기반 작업

### 임베디드 비전 (E0~E5) ✅

| 트랙 | 완료 내용 |
|---|---|
| E0 | 비전 계약 확정 (18+α 필드, accuracy_grade 3등급) |
| E1 | Camera API + MediaPipe Pose Lite 루프 안정화 |
| E2 | QualityGate 5-check (해상도, 오클루전, 역광, 프레이밍, 다중인원) |
| E3 | 정면+측면 측정 (실루엣 너비, BMI 둘레, Ramanujan II 타원, 확장 7필드) |
| E5 | API payload 매퍼 + submitMeasurement (11필드, JWT, 에러 7분류) |

- 501건 단위 테스트 통과, 빌드 통과.
- 코드 위치: `ever/frontend/lib/vision/`, `ever/frontend/lib/api/`.

## 4. P0 확정 기술 스택

| Feature | 기술 | 추가 의존성 |
|---|---|---|
| AR Overlay | VideoTexture 배경 + 투명 Scene | 없음 (Three.js 내장) |
| Depth | onnxruntime-web (WebGPU→WASM 폴백) + Depth Anything V2 Small | onnxruntime-web ^1.20 |
| Occlusion P0 | MediaPipe segmentationMask (이미 있음) | 없음 |
| Occlusion P1 | + Depth map 합성 | (위와 동일) |
| Lighting | 4분할 luma gradient 자체 구현 | 없음 (luma-utils 확장) |
| Cloth P0 | SkinnedMesh LBS + Normal Map Animation | 없음 |
| Cloth P1 | + Spring 보정 (소매/밑단) | 자체 구현 |
| Skeleton | SAM3DBody MHR 126본 직접 사용 | 없음 |
| Asset Loading | GLTFLoader + DRACOLoader (drei 내장) | 없음 |

추가 설치 패키지: **onnxruntime-web ^1.20** (유일).

## 5. 리깅 모델 (D1 확정)

- **기준**: SAM3DBody GLB — MHR(Meta Human Rig) 네이밍, 126본 전체.
- **파일**: `docs/archive/rigged_avatar.glb` (35.6MB, 19,455 vertices, 126 joints, 1 skin).
- **twist 본 44개**: 전부 유지 — 팔/몸통 회전 시 의류 자연스러운 변형에 필수.
- **face 본 14개**: 유지 (향후 확장).
- **@pixiv/three-vrm**: 불필요, 사용 안 함.
- **최적화**: 하지 않음 — visible=false (GPU 비용 0), 126본 갱신 < 0.1ms/frame, IndexedDB 캐시.

### PoseMapper 매핑 (MediaPipe → MHR)

| MediaPipe 랜드마크 | MHR 본 |
|---|---|
| 23+24 중점 | root |
| 11+12 중점 | c_spine0~3 |
| 11 L shoulder | l_clavicle / l_uparm |
| 13 L elbow | l_lowarm |
| 15 L wrist | l_wrist |
| 23 L hip | l_upleg |
| 25 L knee | l_lowleg |
| 0 nose→head | c_head |
| (우측 대칭) | r_* |

## 6. 렌더링 파이프라인 아키텍처

```
getUserMedia (카메라 피드)
  │
  ├─→ MediaPipe Pose (landmarks + segmentationMask)
  │     │
  │     ├─→ QualityGate (5-check)
  │     ├─→ BodyMeasurement (18+α 필드)
  │     └─→ PoseMapper (MediaPipe → MHR 126본 쿼터니언)
  │
  ├─→ [GB-1] Depth Anything V2 (ONNX, Web Worker, 3~5fps)
  │
  └─→ Three.js / R3F Scene
        ├─ Layer 0: VideoTexture 배경 quad (카메라 피드)
        ├─ Layer 1: SkinnedMesh 의류 (MHR skeleton driven, LBS)
        ├─ Layer 2: Occlusion mask (segmentationMask → alpha)
        ├─ [GB-3] Lighting: 4분할 luma → DirectionalLight
        ├─ [GB-4] Normal Map Animation (포즈 기반 의류 주름)
        ├─ [G1-2] Canvas 2D 중간층 (skin inpainting)
        └─ Output: 합성 프레임
```

## 7. 구현 게이트

### Gate Alpha — 최소 가시 결과 (의류 1벌이 몸에 따라 움직임)

| ID | 작업 | 설명 |
|---|---|---|
| GA-1 | /fit-test AR 기초 환경 | 비전 파이프라인 연결, VideoTexture 배경, 투명 Scene, 디버그 오버레이 |
| GA-2 | PoseMapper | MediaPipe → MHR 126본 쿼터니언 매핑, 1-Euro 필터 |
| GA-3 | 에셋 로딩 | rigged_avatar.glb (IndexedDB 캐시) + 의류 GLB (DRACOLoader) |
| GA-4 | SkinnedMesh 구동 | 의류를 MHR 스켈레톤에 바인딩, LBS로 실시간 변형 |
| GA-5 | Gate Alpha 통합 검증 | 카메라 + 포즈 + 의류 1벌이 사용자 몸 위에 표시됨 |

### Gate Beta — 품질 향상 (깊이 + 가림 + 조명 + 주름)

| ID | 작업 | 설명 |
|---|---|---|
| GB-1 | Depth Estimation | onnxruntime-web + Depth Anything V2 Small, Web Worker, WebGPU→WASM 폴백 |
| GB-2 | Occlusion P0 | segmentationMask 기반 팔/손 가림 처리 |
| GB-3 | Lighting | 4분할 luma gradient → Three.js DirectionalLight 동적 조정 |
| GB-4 | Normal Map Animation | 포즈 기반 의류 주름 표현 (normal map blend weight) |
| GB-5 | Gate Beta 통합 검증 | 가림, 조명, 주름이 자연스러움. 의류 5벌 테스트 |

### Gate RC — 서비스 기능 (반신 + 부위 인식 + 품질 강화)

| ID | 작업 | 설명 |
|---|---|---|
| GR-1 | F4 상반신 피팅 | QualityGate `upper_body` 모드 분기, 하반신 랜드마크 불완전 허용 |
| GR-2 | F3 부위 세그먼트 | garment metadata (total_length_cm) 기반 crop top 인식, body part 가림 범위 분리 |
| GR-3 | Cloth Spring P1 | 소매/밑단 스프링 보정 (포즈 속도 기반 관성) |
| GR-4 | Occlusion P1 | Depth map + segmentationMask 합성 (후드/레이어드용) |
| GR-5 | Gate RC 통합 검증 | 상반신 피팅 + 크롭탑/긴팔 + 가림 품질 |

### Gate 1.0 — 완성 기능 (F1~F6 전체)

| ID | 작업 | 설명 |
|---|---|---|
| G1-1 | F1 T-pose 캡처 | 캡처 UI + 기준 체형 저장 + 반복 피팅 시 재사용 |
| G1-2 | F2 피부 인페인팅 | Canvas 2D 중간층, 반팔 피부 블렌딩 (피부색 추출 + gaussian blur) |
| G1-3 | F5 모션 컨트롤 | HandLandmarker 제스처 인식 (rotate/pinch-zoom), 6DOF 의류 회전 |
| G1-4 | F6 플레이그라운드 UI | /fit-test 내 사이드 패널 (의류 리스트, 모션 컨트롤 토글, 디버그) |
| G1-5 | Gate 1.0 최종 검증 | F1~F6 전체 통합 + 성능 프로파일링 + 브라우저 호환 |

## 8. 추가 설치 의존성

| 패키지 | 게이트 | 용도 |
|---|---|---|
| onnxruntime-web ^1.20 | GB-1 | Depth Anything V2 ONNX 추론 |

- HandLandmarker: `@mediapipe/tasks-vision`에 이미 포함 (F5용).
- Three.js, R3F, drei: 이미 설치됨.
- GLTFLoader, DRACOLoader: drei 내장.

## 9. F1~F6 기능 요약

| ID | 기능명 | 게이트 | 핵심 기술 | 아키텍처 영향 |
|---|---|---|---|---|
| F1 | T-pose 캡처 | G1-1 | MediaPipe + IndexedDB | 기준 체형 캐시 레이어 |
| F2 | 피부 인페인팅 | G1-2 | Canvas 2D 중간층 | 컴포지팅 파이프라인 변경 (Canvas 2D 삽입) |
| F3 | 부위 세그먼트 | GR-2 | garment metadata contract | 가림 범위 분리 |
| F4 | 상반신 피팅 | GR-1 | QualityGate 모드 분기 | 기존 5-check 확장 (`full_body` / `upper_body`) |
| F5 | 모션 컨트롤 | G1-3 | HandLandmarker + 제스처 | 입력 레이어 추가 |
| F6 | 플레이그라운드 UI | G1-4 | React 컴포넌트 | /fit-test 레이아웃 변경 |

## 10. 리스크

| 리스크 | 영향 | 대응 |
|---|---|---|
| MHR 스켈레톤과 의류 GLB 리깅 불일치 | 의류 변형 깨짐 | 의류 GLB를 동일 MHR 아마추어 기준으로 리깅하는 파이프라인 사전 확보 |
| Depth Anything V2 ONNX 로딩 시간 (WASM ~8.9초) | 초기 로딩 UX 저하 | Web Worker 비동기 + 로딩 프로그레스 UI + IndexedDB 모델 캐시 |
| segmentationMask 경계 노이즈 | Occlusion 부자연스러움 | Gaussian blur 후처리 + 임계값 조정 |
| SkinnedMesh LBS 한계 (관절 꺾임) | 팔꿈치/겨드랑이 변형 | twist 본 44개 활용 + Normal Map 보정 |
| 의류 GLB 에셋 미확보 | 테스트 불가 | 맨투맨 1벌 우선 확보, 나머지는 더미 박스 메쉬로 대체 |
| Canvas 2D 중간층 (F2) 성능 | 프레임 드롭 | F2는 Gate 1.0, 필요 시 WebGL readPixels 최적화 |

## 11. 현재 착수 대상

**Gate Alpha — GA-1: /fit-test AR 기초 환경** ← 현재

### 완료 현황

```text
임베디드 비전 (E0~E5) ✅ 기반 완료 (501건 테스트, 빌드 통과)
  → Gate Alpha ← 현재
    GA-1: /fit-test AR 기초 환경 ← 착수 대상
    GA-2: PoseMapper
    GA-3: 에셋 로딩
    GA-4: SkinnedMesh 구동
    GA-5: Gate Alpha 통합 검증
  → Gate Beta (Depth + Occlusion + Lighting + Normal Map)
  → Gate RC (F4 상반신 + F3 부위 + Spring + Occlusion P1)
  → Gate 1.0 (F1~F6 전체)
```

## 12. 기존 비전 계약 (참고)

### BodyMeasurement (18+α)

#### 정면 기반 (기존 11개)

- `shoulder_width_cm`, `chest_circumference_cm`, `waist_circumference_cm`, `hip_circumference_cm`
- `height_cm`, `arm_length_left_cm`, `arm_length_right_cm`
- `inseam_left_cm`, `inseam_right_cm`, `torso_length_cm`, `neck_to_hip_cm`

#### 측면/추가 (확장 7개)

- `chest_depth_cm`, `waist_depth_cm`, `hip_depth_cm`
- `chest_width_cm`, `waist_width_cm`, `hip_width_cm`
- `shoulder_slope_deg`

#### 메타데이터

- `accuracy_grade`: `premium` (정면+측면) / `standard` (정면+BMI) / `estimate` (keypoint only)
- `confidence_score`: 0~0.99
- `measurement_method`: `silhouette_depth` / `silhouette_bmi` / `keypoint` / `user_input`
