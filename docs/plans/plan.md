# E-VER SDK 구현 계획서

기준일: 2026-03-19
문서 정의: E-VER SDK 전체 비전·마일스톤·로드맵·게이트를 관리하는 단일 기준 문서
관련 문서: `task.md`(현재 태스크 상세), `checklist.md`(검증 체크리스트), `history.md`(완료 이력·맥락)

---

## 1) 비전과 전략

### 1.1 비전

E-VER = SDK (독립 웹앱 아님), 외부 쇼핑몰 임베드 형태의 가상 시착 솔루션.
임베디드 비전 작업(E0~E5)이 완료되어 측정 파이프라인이 안정화됨 (501건 테스트, 빌드 통과).
본 계획서는 그 위에 **AR 가상 시착 렌더링 파이프라인**을 구축하는 작업을 다룬다.

### 1.2 제품 전략

**비전 안정화 → AR 최소 결과 → 품질 향상 → 서비스 기능 → 완성**

1. **임베디드 비전 (E0~E5)**: 측정 파이프라인 안정화 ✅
2. **Gate Alpha (현재)**: 최소 가시 결과 — 의류 1벌이 몸에 따라 움직임
3. **Gate Beta**: 품질 향상 — 깊이 + 가림 + 조명 + 주름
4. **Gate RC**: 서비스 기능 — 반신 + 부위 인식 + 품질 강화
5. **Gate 1.0**: 완성 — F1~F6 전체 통합

### 1.3 서비스 재정의 (기존 기획 대비 변경)

| 항목 | 기존 | 변경 |
|---|---|---|
| E-VER 성격 | 독립 웹앱 | SDK (외부 쇼핑몰 임베드) |
| FitEvaluation | P0 | P3 (구현 안 함) |
| 런타임 물리 시뮬레이션 | P3 | P0 |
| SDK 모듈화 | P3 | P0 |
| Depth/Occlusion/Lighting | P2 | P0 |
| 렌더링 | 아바타 화면 표시 | AR 오버레이 전용 (아바타 비표시) |
| 카탈로그/회원/대시보드 | 포함 | 삭제 (SDK이므로) |

### 1.4 Gate Alpha 핵심 원칙

- **최소 가시 결과 우선** — 의류 1벌이 사용자 몸에 따라 움직이는 것이 1차 목표
- **비전 파이프라인 재사용** — 기존 E0~E5 코드 위에 렌더링 레이어만 추가
- **MHR 스켈레톤 직접 사용** — VRM 불필요, SAM3DBody 126본 그대로 활용

---

## 2) 임베디드 비전 완료 요약

> 상세 이력은 `history.md` 참조

| 트랙 | 완료 내용 | 상태 |
|---|---|---|
| E0 | 비전 계약 확정 (18+α 필드, accuracy_grade 3등급) | ✅ |
| E1 | Camera API + MediaPipe Pose Lite 루프 안정화 | ✅ |
| E2 | QualityGate 5-check (해상도, 오클루전, 역광, 프레이밍, 다중인원) | ✅ |
| E3 | 정면+측면 측정 (실루엣 너비, BMI 둘레, Ramanujan II 타원, 확장 7필드) | ✅ |
| E5 | API payload 매퍼 + submitMeasurement (11필드, JWT, 에러 7분류) | ✅ |

**기준선**: 501건 단위 테스트 통과, 빌드 통과.
**코드 위치**: `ever/frontend/lib/vision/`, `ever/frontend/lib/api/`.

---

## 3) 현재 마일스톤 — Gate Alpha~1.0

### Gate Alpha — 최소 가시 결과 (의류 1벌이 몸에 따라 움직임)

| ID | 작업 | 설명 | 상태 |
|---|---|---|---|
| GA-1 | /fit-test AR 기초 환경 | 비전 파이프라인 연결, VideoTexture 배경, 투명 Scene, 디버그 오버레이 | ✅ |
| GA-2 | PoseMapper | MediaPipe → MHR 126본 쿼터니언 매핑, 1-Euro 필터 | ✅ |
| GA-3 | 에셋 로딩 | rigged_avatar.glb (IndexedDB 캐시) + 의류 GLB (DRACOLoader) | ✅ |
| GA-4 | SkinnedMesh 구동 | 의류를 MHR 스켈레톤에 바인딩, LBS로 실시간 변형 | ⬜ |
| GA-5 | Gate Alpha 통합 검증 | 카메라 + 포즈 + 의류 1벌이 사용자 몸 위에 표시됨 | ⬜ |

### 측정 파이프라인 보완 (MP) — Gate Alpha와 병렬 가능

> E3/E5에서 코드 모듈은 완성됐으나 런타임 연결 또는 포맷 정의가 누락된 항목.
> AR 렌더링(GA-4/5)과 파일 겹침 없음 → 별도 세션에서 병렬 진행 가능.

| ID | 작업 | 설명 | 상태 | 의존 |
|---|---|---|---|---|
| MP-1 | 측면 캡처 UX + depth 연동 | 사용자 측면 전환 가이드 → side pose 감지 → depth 추출 → `sideMeasurementData` 연결 (현재 null 하드코딩) | ⬜ | E3-03 모듈 완료 |
| MP-2 | 후속 파트 데이터 포맷 | 확장 7필드(depth 3 + width 3 + slope 1) API 페이로드 포함 + 모델/HW 소비용 스키마 정의 | ⬜ | MP-1 (depth 데이터 필요) |

**MP-1 상세**:
- `side-pose-detector.ts` (E3-03 완료) → 3중 앙상블 측면 감지
- `SideMeasurementData` 인터페이스 (E3-03 완료) → chest/waist/hip depth cm
- `path-selector.ts` → `hasSideDepth=true` 시 `silhouette_depth` 경로 (premium 등급)
- **갭**: `useFitTestVision.ts:643` `sideMeasurementData: null` 하드코딩
- **필요**: 측면 캡처 UI 가이드, 자동 측면 감지 → 프레임 hold → depth 산출 → ref 저장

**MP-2 상세**:
- 현재: `measurement-api.ts` 11필드 whitelist, 확장 7필드 명시 제외
- **필요**: API 페이로드에 확장 7필드 포함, 백엔드 스키마 대응
- **필요**: SAM3DBody 아바타 수정 입력 포맷 정의 (모델 팀 협의)
- **필요**: HW 팀 소비 포맷 정의 (있는 경우)

**병렬 전략**:
```
세션 A ─── GA-4/GA-5 (AR 렌더링) ───── 파일: ARScene, AvatarLoader, useFrame
세션 B ─── MP-1/MP-2 (측정 보완) ───── 파일: useFitTestVision(측면), measurement-api
```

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

### 실행 순서

```text
임베디드 비전 (E0~E5) ✅ 기반 완료 (501건 테스트, 빌드 통과)
  → Gate Alpha ← 현재
    GA-1: /fit-test AR 기초 환경 ✅
    GA-2: PoseMapper ✅
    GA-3: 에셋 로딩 ✅
    GA-4: SkinnedMesh 구동 ← 착수 대상
    GA-5: Gate Alpha 통합 검증
  → 측정 보완 (MP) — Gate Alpha와 병렬 가능
    MP-1: 측면 캡처 UX + depth 연동
    MP-2: 후속 파트 데이터 포맷 (확장 7필드 + 모델/HW 스키마)
  → Gate Beta (Depth + Occlusion + Lighting + Normal Map)
  → Gate RC (F4 상반신 + F3 부위 + Spring + Occlusion P1)
  → Gate 1.0 (F1~F6 전체)
```

---

## 4) 태스크 상세

### GA-1 — /fit-test AR 기초 환경 ✅ 완료

> history.md 참조. 501건 테스트 + pnpm build 통과.

### GA-2 — PoseMapper (동작 B) ✅ 완료

**범위**: MediaPipe 33 랜드마크 → MHR 18본 로컬 쿼터니언 변환 (GLB 분석 확정)

**서브태스크**:
1. GA-2-01: 레스트 포즈 방향 추출 + 매핑 상수 (`lib/ar/mhr-skeleton.ts`)
2. GA-2-02: PoseMapper 핵심 모듈 (`lib/ar/pose-mapper.ts`)
3. GA-2-03: 쿼터니언 slerp 스무딩 + visibility freeze + 45° 클램핑
4. GA-2-04: useFitTestVision + ARScene 연동 (ref 전달)
5. GA-2-05: 단위 테스트 8건 + 빌드 검증

### GA-3 — 에셋 로딩 ✅ 완료

> history.md 참조. 533건 테스트 + pnpm build 통과.

### GA-4 — SkinnedMesh 구동 ⬜ 대기

**범위**: PoseMapper 쿼터니언 → Bone 적용, 의류 실시간 변형

**서브태스크**:
1. GA-4-01: PoseMapperResult → Bone.quaternion 연결
2. GA-4-02: 의류 SkinnedMesh → 아바타 Skeleton 바인딩
3. GA-4-03: useFrame() 실시간 변형 루프 (60fps 타겟)
4. GA-4-04: 어깨 너비 기반 위치/스케일 보정
5. GA-4-05: 빌드 + 테스트

### GA-5 — Gate Alpha 통합 검증 ⬜ 대기

**범위**: 전체 E2E 검증, 성능 프로파일링, 알려진 제한 문서화

**서브태스크**:
1. GA-5-01: E2E 흐름 (카메라 → 포즈 → QG → 의류 표시)
2. GA-5-02: 성능 (30fps+, 프레임 드롭 <5%, GPU <1GB)
3. GA-5-03: 디버그 패널 + Export 검증
4. GA-5-04: 알려진 제한 문서화
5. GA-5-05: 최종 빌드 + 문서 동기화

---

## 5) P0 기술 스택

### 5.1 기술 선택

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

### 5.2 리깅 모델 (D1 확정)

- **기준**: SAM3DBody GLB — MHR(Meta Human Rig) 네이밍, 126본 전체.
- **파일**: `docs/archive/rigged_avatar.glb` (35.6MB, 19,455 vertices, 126 joints, 1 skin).
- **twist 본 44개**: 전부 유지 — 팔/몸통 회전 시 의류 자연스러운 변형에 필수.
- **face 본 14개**: 유지 (향후 확장).
- **@pixiv/three-vrm**: 불필요, 사용 안 함.
- **최적화**: 하지 않음 — visible=false (GPU 비용 0), 126본 갱신 < 0.1ms/frame, IndexedDB 캐시.

### 5.3 PoseMapper 매핑 (MediaPipe → MHR) — GLB 분석 확정

> rigged_avatar.glb 126본 실제 분석 결과 반영 (2026-03-19)

**직접 제어 (18본)**:

| MediaPipe 랜드마크 | 계산 | MHR 본 | 제어 | 비고 |
|---|---|---|---|---|
| 23+24 중점 | 위치 산출 | `root` | translate | |
| 23+24→11+12 | spine 벡터 | `c_spine0` | rotation | spine1~3 계층 전파 |
| c_spine3→0 | 목 벡터 | `c_neck` | rotation | |
| 0+7/8 | 머리 방향 | `c_head` | rotation | |
| 11→13 | 상완 벡터 | `l_uparm` | rotation | |
| 13→15 | 전완 벡터 | `l_lowarm` | rotation | |
| 15 | 손목 로컬 | `l_wrist` | rotation | |
| 23→25 | 대퇴 벡터 | `l_upleg` | rotation | |
| 25→27 | 하퇴 벡터 | `l_lowleg` | rotation | |
| 27→31 | 발 방향 | `l_foot` | rotation | 선택적 |
| (우측 대칭) | | `r_*` | | |

**GA에서 identity 유지** (향후 게이트에서 추가 가능):
- `l/r_clavicle`: 어깨 으쓱 (GB)
- `l/r_wrist_twist`: lowarm↔wrist 사이 twist 본 (GB)
- `c_spine1~3`: spine0 계층 전파에 의존
- twist 본 44개: LBS 자동 보간
- finger 본 50개, face 본 14개: 데이터 없음

### 5.4 렌더링 파이프라인 아키텍처

```
getUserMedia (카메라 피드)
  │
  ├─→ MediaPipe Pose (landmarks + segmentationMask)
  │     │
  │     ├─→ [HOT PATH — 메인 스레드, 매 프레임]
  │     │     ├─→ 1-Euro 필터 (landmarks)
  │     │     ├─→ PoseMapper (landmarks → MHR 쿼터니언)   ~0.5ms
  │     │     └─→ scheduleNextFrame() ← 여기서 즉시 다음 프레임
  │     │
  │     └─→ [DEFERRED — 비동기 또는 스로틀]
  │           ├─→ QualityGate (5-check)                    매 프레임, ~0.5ms
  │           ├─→ resolveMaskPixels (GPU→CPU 복사)         1Hz (측정 시만)
  │           ├─→ BodyMeasurement (18+α 필드)              1Hz 스로틀
  │           └─→ Overlay 렌더링 (Canvas 2D)               토글 ON 시만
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

### 5.6 프레임 루프 성능 전략

#### 문제 진단

현재 `onFrame` 콜백이 모든 작업을 동기 실행하여 프레임 버짓(16ms)을 초과함:

| 작업 | 소요 | 빈도 | 위치 |
|---|---|---|---|
| `detectForVideo()` (MediaPipe 추론) | ~10-15ms | 매 프레임 | pose-lite-session.ts |
| `applyLandmarkFiltering()` | ~0.1ms | 매 프레임 | pose-lite-session.ts |
| `resolveMaskPixels()` (GPU→CPU) | ~1-3ms | 매 프레임 ← **과다** | useFitTestVision.ts |
| `computeSilhouetteOverlayData()` | ~1-2ms | 매 프레임 (overlay ON) | useFitTestVision.ts |
| `drawFrame()` (Canvas 2D overlay) | ~2-5ms | 매 프레임 (overlay ON) | VisionOverlay.tsx |
| `evaluateFrame()` (QualityGate) | ~0.5ms | 매 프레임 | useFitTestVision.ts |
| `measureBody()` | ~2-5ms | 1Hz | useFitTestVision.ts |
| **합계** | **~17-30ms** | | **16ms 초과 → 트래킹 지연** |

#### 최적화 원칙: Hot Path / Deferred 분리

**Hot Path** (매 프레임, `scheduleNextFrame()` 전에 실행):
- MediaPipe `detectForVideo()` — 변경 불가 (SDK 내부)
- landmark 1-Euro 필터 — 변경 불가 (이미 최적)
- **PoseMapper** — GA-2에서 추가, ~0.5ms 타겟
- `scheduleNextFrame()` — 즉시 다음 프레임 예약

**Deferred** (`scheduleNextFrame()` 후 비동기 실행):
- QualityGate `evaluateFrame()` — `queueMicrotask()` 또는 `requestIdleCallback()`
- `resolveMaskPixels()` — 1Hz 스로틀 (측정 주기에만 GPU→CPU 복사)
- `measureBody()` — 이미 1Hz 스로틀, deferred 실행으로 이동
- Overlay 렌더링 — `requestIdleCallback()` 또는 별도 rAF

#### 단계별 적용 계획

| 단계 | 게이트 | 내용 | 예상 효과 |
|---|---|---|---|
| P-1 | GA-2 | `resolveMaskPixels()` 1Hz 스로틀 (측정 시만 복사) | -1~3ms/frame |
| P-2 | GA-2 | onFrame에서 measurement+overlay를 deferred로 분리 | -5~10ms/frame |
| P-3 | GA-5 | `measureBody()` Web Worker 이전 (순수 함수) | 메인 스레드 완전 해방 |
| P-4 | GB-1 | 프레임 스킵 (2:1) + landmark lerp 보간 | 추론 30fps, 렌더 60fps |

#### GPU 백엔드 현황

| 파이프라인 | 런타임 | GPU 백엔드 | WebGPU 전환 |
|---|---|---|---|
| MediaPipe Pose Lite | @mediapipe/tasks-vision (TFLite) | WebGL delegate (자동) | ❌ 불가 — SDK 봉인, WebGPU delegate 미제공 |
| Depth Anything V2 | onnxruntime-web | WebGPU→WASM 폴백 | ✅ 이미 적용 |
| BodyMeasurement | 순수 JS 산술 | CPU | 해당 없음 (<1ms) |
| Three.js 렌더링 | WebGL 2.0 | GPU | WebGPU 렌더러 실험적 (Gate 1.0+) |

> MediaPipe의 `delegate: 'GPU'`는 WebGL delegate이며, GPU→CPU 폴백이 이미 구현됨 (pose-lite-session.ts).
> Google은 MediaPipe GenAI(LLM)에서만 WebGPU 실험 중, Vision Tasks에는 미적용.

### 5.5 추가 설치 의존성

| 패키지 | 게이트 | 용도 |
|---|---|---|
| onnxruntime-web ^1.20 | GB-1 | Depth Anything V2 ONNX 추론 |

- HandLandmarker: `@mediapipe/tasks-vision`에 이미 포함 (F5용).
- Three.js, R3F, drei: 이미 설치됨.
- GLTFLoader, DRACOLoader: drei 내장.

---

## 6) 게이트 규칙

### 6.1 고정 게이트 (매 태스크 완료 시)

1. `tsc --noEmit` — 0 errors
2. `pnpm build` — 성공
3. `vitest run` — 기준선 이상 (501건)

### 6.2 Gate Alpha 추가 게이트

- GA-5 통합 검증: /fit-test에서 카메라 + 포즈 + 의류 1벌이 사용자 몸 위에 표시됨
- 의류 GLB 1벌 이상 로딩 성공

### 6.3 기준선

- vitest: 501건 통과
- build: pnpm build 성공 (Next.js 16.1.6 Turbopack)
- tsc: --noEmit 0 errors

---

## 7) 리스크 및 대응

| 리스크 | 영향 | 대응 |
|---|---|---|
| MHR 스켈레톤과 의류 GLB 리깅 불일치 | 의류 변형 깨짐 | 의류 GLB를 동일 MHR 아마추어 기준으로 리깅하는 파이프라인 사전 확보 |
| Depth Anything V2 ONNX 로딩 시간 (WASM ~8.9초) | 초기 로딩 UX 저하 | Web Worker 비동기 + 로딩 프로그레스 UI + IndexedDB 모델 캐시 |
| segmentationMask 경계 노이즈 | Occlusion 부자연스러움 | Gaussian blur 후처리 + 임계값 조정 |
| SkinnedMesh LBS 한계 (관절 꺾임) | 팔꿈치/겨드랑이 변형 | twist 본 44개 활용 + Normal Map 보정 |
| 의류 GLB 에셋 미확보 | 테스트 불가 | 맨투맨 1벌 우선 확보, 나머지는 더미 박스 메쉬로 대체 |
| Canvas 2D 중간층 (F2) 성능 | 프레임 드롭 | F2는 Gate 1.0, 필요 시 WebGL readPixels 최적화 |
| onFrame 콜백 메인 스레드 블로킹 (17-30ms) | 트래킹 지연, FPS 저하 | Hot Path/Deferred 분리 (§5.6), mask 복사 1Hz 스로틀, 측정 Web Worker |

---

## 8) 아키텍처 현황 메모

> 임베디드 비전 + Gate Alpha에서 구축된 기술 스택. 이후 게이트 참조용.

- **프레임워크**: Next.js 16 (App Router) + React 18 + TypeScript (strict)
- **3D**: Three.js 0.172 + React Three Fiber 8.18 + drei
- **포즈**: MediaPipe Pose Lite (0.10.32), single model, `outputSegmentationMasks=true`
- **상태**: Zustand 5
- **빌드**: pnpm, Turbopack (개발), standalone (프로덕션)
- **테스트**: Vitest (533건)
- **비전 코드**: `ever/frontend/lib/vision/` (56+ 파일)
- **AR 코드**: `ever/frontend/app/(main)/fit-test/` (page + hooks + components)

### F1~F6 기능 요약

| ID | 기능명 | 게이트 | 핵심 기술 | 아키텍처 영향 |
|---|---|---|---|---|
| F1 | T-pose 캡처 | G1-1 | MediaPipe + IndexedDB | 기준 체형 캐시 레이어 |
| F2 | 피부 인페인팅 | G1-2 | Canvas 2D 중간층 | 컴포지팅 파이프라인 변경 (Canvas 2D 삽입) |
| F3 | 부위 세그먼트 | GR-2 | garment metadata contract | 가림 범위 분리 |
| F4 | 상반신 피팅 | GR-1 | QualityGate 모드 분기 | 기존 5-check 확장 (`full_body` / `upper_body`) |
| F5 | 모션 컨트롤 | G1-3 | HandLandmarker + 제스처 | 입력 레이어 추가 |
| F6 | 플레이그라운드 UI | G1-4 | React 컴포넌트 | /fit-test 레이아웃 변경 |

### 기존 비전 계약 (참고)

#### BodyMeasurement (18+α)

**정면 기반 (기존 11개)**:
- `shoulder_width_cm`, `chest_circumference_cm`, `waist_circumference_cm`, `hip_circumference_cm`
- `height_cm`, `arm_length_left_cm`, `arm_length_right_cm`
- `inseam_left_cm`, `inseam_right_cm`, `torso_length_cm`, `neck_to_hip_cm`

**측면/추가 (확장 7개)**:
- `chest_depth_cm`, `waist_depth_cm`, `hip_depth_cm`
- `chest_width_cm`, `waist_width_cm`, `hip_width_cm`
- `shoulder_slope_deg`

**메타데이터**:
- `accuracy_grade`: `premium` (정면+측면) / `standard` (정면+BMI) / `estimate` (keypoint only)
- `confidence_score`: 0~0.99
- `measurement_method`: `silhouette_depth` / `silhouette_bmi` / `keypoint` / `user_input`
