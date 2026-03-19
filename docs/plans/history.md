# E-VER 작업 맥락서

기준일: 2026-03-19
문서 정의: 완료된 작업의 이력과 현재 작업이 진행되는 맥락을 기록. 새 세션에서 "지금 왜 이걸 하는가"를 즉시 파악하는 용도.
관련 문서: `plan.md`(전체 계획), `task.md`(현재 태스크 상세), `checklist.md`(검증 체크리스트)

---

## 기록 원칙

1. 완료 기록: "날짜 / 범위 / 핵심 변경 / 게이트 결과 / 잔여 리스크"
2. 작업은 plan.md의 트랙 ID(E0~E5, GA-1~5)와 연결
3. 완료 판정: 코드 반영 + 게이트 통과 + 사용자 검증

---

## 완료 이력

### E0: 비전 계약 확정 (2026-03-12) ✅

**범위**: 임베디드 비전 책임 경계 재정의 + 측정/전송 계약 고정

**핵심 변경**:
1. 책임 범위를 `카메라 입력 → Pose/QualityGate → BodyMeasurement 산출 → payload 전송`으로 확정
2. `BodyMeasurement` 11개 측정 항목 + `accuracy_grade` 3등급 + `confidence_score` 계약 고정
3. Launch 기본 경로: `structured user_input baseline` (height_cm 필수, weight_kg 선택)
4. 측정 방식 canonical: `silhouette_depth` / `silhouette_bmi` / `keypoint` / `user_input`

**게이트**: 문서 freeze 완료

---

### E1: Camera API + Pose Lite 안정화 (2026-03-12 ~ 2026-03-14) ✅

**범위**: 7개 서브태스크 (E1-01~07 + E1-02A/04A/04B)

**핵심 변경**:
1. **E1-01/02 Camera API** — `requestCameraStream()` 상태 모델 (`idle/requesting/ready/failed/stopped`), 해상도 fallback ladder (`1280x720 → 960x540 → 640x480`), `gradeCap` 연결
2. **E1-03 Pose Lite Session** — `@mediapipe/tasks-vision@0.10.32`, Lite 단일, `outputSegmentationMasks=true`, warm-up contract (5프레임↑, 3성공↑, freshness ≤250ms)
3. **E1-04 Inference Loop** — `requestVideoFrameCallback` 드라이버 + `requestAnimationFrame` fallback, 프레임 중복 skip, 탭 비활성 자동 pause/resume
4. **E1-04A/B Overlay** — skeleton overlay 토글, 이벤트 exactly-once 보장, `toggleSeq` 단조 증가
5. **E1-05 1-Euro Filter** — `OneEuroFilter` (minCutoff=1, beta=0.5, dCutoff=1), `E1_FRAME_V2` contract, `segmentationMaskPolicy=RAW_PASSTHROUGH`
6. **E1-06 Performance Diagnostics** — `performanceDiagnostics` 블록 (FPS/init/warm-up 기준), `LITE_LIVE`/`LITE_MEASURE` 모드 분리
7. **E1-07 Cleanup/Recovery** — `runCleanupSequence` 통합 정리, `attachStreamMonitor` stream 비활성 감지, `SESSION_RECOVERY_TRIGGERED` 복구

**게이트**: `npm run build` 통과, 실측 로그 7개 시나리오 전부 판정 완료
**검증**: 사용자 브라우저 실측 로그 15+ 파일 (`docs/logs/E1-*.json`)

---

### E2: QualityGate 5-check 구축 (2026-03-14 ~ 2026-03-15) ✅

**범위**: E2-00(harness 구조 정리) + E2-01~07(5개 판정 + 통합)

**핵심 변경**:
1. **E2-00 Harness 리팩토링** — `page.js` 2032행 → 561행 + `useVisionHarness.js` 훅 + `OverlayRenderer.js` + `TaskLogExporter.js` 분리. events 배열 500건 상한, GPU→CPU delegate fallback, active FPS, mask freshness 보강
2. **E2-01 QualityGate 계약** — `evaluateFrame()` + `reduceQualityGateState()` action 기반 reducer (VERDICT/TICK/PAUSE/RESUME), confidence penalty table, `consecutiveRejectCount` 1Hz 샘플링
3. **E2-02 Resolution Check** — `gradeCap` 기반 `standard/estimate/reject` 판정, 13건 경계값 테스트
4. **E2-03 Occlusion Check** — 8개 핵심점 visibility 3-tier (≥0.5 정상, 0.3~0.5 partial, <0.3 severe), severe 4개↑ reject, 26건 테스트
5. **E2-04 Backlight Check** — luma ratio 분류 (≥0.6 normal, 0.4~0.6 weak warning, <0.4 strong reject), mask freshness 500ms, 22건 테스트
6. **E2-05 Framing Check** — 수직 40~95% 점유, 수평 중심 0.2~0.8, 이탈 3개↑ reject, 27건 테스트
7. **E2-06 Multi-Person Check** — union-find connected component, `minAreaRatio=0.05`, 2인↑ reject, 22건 테스트
8. **E2-07 통합** — 5개 판정 → verdict → reducer → harness 연동, 실측 GATE-A~G 5/7 시나리오 판정

**게이트**: `npm run test:unit` 157건 통과, `npm run build` 통과
**검증**: 사용자 브라우저 실측 로그 (`docs/logs/E2-*.json`), GATE-A~G 시나리오

---

### E3: 측정 파이프라인 구축 (2026-03-15 ~ 2026-03-17) ✅

**범위**: E3-A00b(TS 전환) + E3-A01~04(이슈 해소) + E3-00~05(측정 모듈) + E3-03(측면 포즈)

**핵심 변경**:
1. **E3-A00b TS 전면 전환** — `autofit/frontend/` 전체 JS → TypeScript (strict), `.ts`/`.tsx` 전환
2. **E3-00 측정 모듈 스캐폴딩** — `body-measurement/` 디렉토리 (constants, contracts, path-selector), 11개 측정 필드 + metadata 계약
3. **E3-01 pixel-to-cm 스케일** — `scale-utils.ts` (height_cm 기준), `measure-linear.ts` (7개 선형 거리)
4. **E3-02 실루엣 너비 추출** — `silhouette-width.ts` (mask foreground 좌우 최외곽), multi-row median (I-5 해소), `SILHOUETTE_MULTI_ROW_RADIUS=2`
5. **E3-03 둘레 근사** — `circumference.ts` (Ramanujan II 타원, BMI 보간 팩터), `path-selector.ts` (silhouette_bmi → keypoint → user_input fallback)
6. **E3-04 통합 measureBody()** — 11개 측정치 + metadata 한 번에 산출, `smoothing.ts` (5프레임 이동평균 + 2σ 아웃라이어), `cross-validation.test.ts` (Python 대비 ±1%)
7. **E3-A01 I-1/I-2/I-3 해소** — `user_input` structured baseline (Pheasant 1996 인체 비율), core 5 completeness gate, stale result 정리
8. **E3-A02 structured input / provenance** — `MeasurementProvenance` (auto/auto_plus_user/user_only), `resolveProvenance()`, `validateUserInput()`
9. **E3-A03 overlay off 비용 정리** — `anyOverlayActive` 분기, width scan 조건부 실행
10. **E3-A04 observability** — `BodyMeasurementTaskLog` 서비스 지표 5개 (provenance 분포, userOnly rate, lastGoodAge, coreFieldStability, coreFieldCompleteness)
11. **E3-03 측면 포즈** — `side-pose-detector.ts` (3중 앙상블: 어깨회전 + visibility비대칭 + noseEar겹침), `silhouette_depth` 경로, `premium` 등급, Ramanujan II 타원 결합, 확장 7필드 (depth 3 + width 3 + slope 1)
12. **K-1~K-12 이슈 식별 + K-1~K-6 해소** — harness side pose 통합, provenance 통일, 타입 정합, 확장 7필드 이벤트 기록

**게이트**: `npm run test:unit` 472건 통과, `npm run build` 통과
**검증**: 코드 리뷰 (시니어 레벨 10항목 PASS), 교차 검증 (Python 대비 ±1%)

---

### E5: API Payload 전송 (2026-03-17 ~ 2026-03-18) ✅

**범위**: 측정 결과를 백엔드 API로 전송하는 모듈 구현

**핵심 변경**:
1. **measurement-api.ts 신규** (`ever/frontend/lib/api/`)
   - `buildMeasurementPayload()`: 11필드 화이트리스트, 확장 7필드 제외
   - `mapMethodForApi()`: `silhouette_depth` → `silhouette_bmi` MVP 매핑
   - `submitMeasurement()`: JWT Bearer + AbortController 15초 + 5xx 1회 재시도
   - `classifyError()`: 7분류 (auth/validation/not_found/conflict/server/network/unknown)
   - `CONFIDENCE_MAX` 상수 재사용

**게이트**: 29건 단위 테스트 통과, 전체 501건 통과, `pnpm build` 성공

---

### Phase 0: dev 병합 + ever/ 마이그레이션 (2026-03-17 ~ 2026-03-18) ✅

**범위**: dev 브랜치 병합 + 비전 코드 마이그레이션

**핵심 변경**:
1. `git merge origin/dev` — autofit/ 삭제 수용, ever/ 신규 프론트엔드 수용
2. 비전 코드 48파일 → `ever/frontend/lib/vision/` + `ever/frontend/app/vision-harness/`
3. npm → pnpm, Next.js 14 → 16, `vitest.config.ts` include 패턴 확장
4. `.gitignore`: `lib/` → `/lib/` (Python 전용 스코프)

**게이트**: 472건 테스트 통과, `pnpm build` 성공

---

### Phase 1: K-1~K-6 harness side pose 통합 (2026-03-18) ✅

**범위**: useVisionHarness → measureBody() 측면 데이터 전달 경로 완성

**핵심 변경**:
1. K-1: `detectSidePose()` → 실루엣 depth 추출 → `sideMeasurementDataRef` → `measureBody()` 전달
2. K-2: `measureBody()` 반환 `provenance` destructure 통일
3. K-3: `measureBody(measureInput as any)` → 타입 정합
4. K-6: `BODY_MEASUREMENT_COMPUTED` 이벤트에 확장 7필드 포함
5. `QualityGateVerdictLike` 도입: body-measurement 인터페이스의 grade 타입 호환

**게이트**: 501건 테스트 통과, `pnpm build` 성공

---

### Phase 2: E5 API 전송 구현 (2026-03-18) ✅

> 상세 내용은 E5 항목과 동일.

---

### 기획 문서 정합성 전면 수정 (2026-03-18) ✅

**범위**: docs/ 전체 14개 문서에 대해 archive.md 기준 정합성 검증 3회

**핵심 변경**:
1. **Round 1**: 26건 타겟 변경 (VRM→MHR, FitType→Per-size GLB, 물리 P0, FitEvaluation P3) — 8개 문서
2. **Round 2**: 20건 잔여 수정 (본 rotation only 규칙, dbdiagram NULL 전환, Size Matching 명세) — 6개 추가 문서
3. **Round 3**: 8건 최종 수정 (CLOTH_SIMULATION UI props, TECH_STACK PoseMapper, WEBAR ORM) — 수렴

**최종**: Planning 4종 + Design 6종 + Schema/API 4종 + Infra 기타 — 전항 PASS

---

### 작업 범위 전환: 임베디드 비전 → E-VER SDK AR 시착 (2026-03-18) ✅

**범위**: 4문서 체계 전면 교체

**핵심 변경**:
1. **서비스 재정의 9건** 확인 및 반영 (SDK, FitEvaluation P3, 물리 P0, Depth/Occlusion/Lighting P0, AR 오버레이 전용, 카탈로그 삭제)
2. **D1 리깅 모델 확정** — SAM3DBody MHR 126본 GLB 직접 사용, VRM 폐기
3. **P0 기술 스택 확정** — 추가 패키지 onnxruntime-web ^1.20 유일
4. **F1~F6 기능 요청 통합** — 게이트별 배치 (GR-1/2, G1-1~4)
5. **게이트 구조 확정** — Gate Alpha → Beta → RC → 1.0
6. **4문서 전면 교체** — plan.md (E-VER SDK 계획서), task.md (GA-1), checklist.md (GA-1 체크리스트)

---

### GA-1: /fit-test AR 기초 환경 (2026-03-19) ✅

**범위**: 4개 파일 신규 + 2개 수정

**핵심 변경**:
1. **GA-1-01~03 카메라 공유 + 비전 파이프라인 통합**
   - `useFitTestVision` 훅 신규 (`app/(main)/fit-test/hooks/useFitTestVision.ts`, ~800 LOC)
   - useVisionHarness (2042 LOC)에서 핵심 루프만 추출: camera → pose → QualityGate → BodyMeasurement
   - 공유 videoRef 패턴: hidden `<video>` → MediaPipe Pose 입력 + Three.js VideoTexture 소스
   - 측정 1Hz 스로틀, QG TICK 타이머, smoother, provenance 관리

2. **GA-1-04~06 VideoTexture AR 오버레이 컴포지팅**
   - `ARScene.tsx` — R3F Canvas (orthographic, alpha: true)
   - VideoBackground: VideoTexture → fullscreen quad, selfie mirror (scale.x = -1)
   - Stage/OrbitControls 제거, AmbientLight + DirectionalLight AR 조명
   - ARCameraSync: orthographic 카메라 bounds를 viewport 크기에 동기화

3. **GA-1-07 접이식 디버그 오버레이**
   - `DebugFab.tsx` — FAB 버튼 (접힌: fps|gate|measure) + 5-tab 패널 (Status/Gate/Measure/Log/Export)

**설계 결정**:
- WebcamBackground 기존 컴포넌트는 수정하지 않음 (다른 페이지에서 사용)
- /fit-test 전용 hidden video + useFitTestVision + ARScene 조합
- 오토 스타트 (페이지 마운트 시 자동 호출)
- 스켈레톤 오버레이 비활성 (vision-harness 전용 기능)
- 카메라 피드 공유 전략: 카메라 스트림 1개로 비전 추론 + 3D 배경 동시 구동 (스트림 2개는 디바이스 충돌)
- Scene 구성: Perspective → Orthographic, OrbitControls 제거, Stage 제거, 배경 투명

**구현 파일**:

| 파일 | 역할 |
|---|---|
| `app/(main)/fit-test/page.tsx` | /fit-test 페이지 — hidden video + ARScene + ClothingList + DebugFab |
| `app/(main)/fit-test/hooks/useFitTestVision.ts` | 경량 비전 훅 (camera→pose→gate→measurement) |
| `app/(main)/fit-test/components/ARScene.tsx` | R3F Canvas + VideoTexture background quad + AR 카메라/조명 |
| `app/(main)/fit-test/components/DebugFab.tsx` | 접이식 디버그 오버레이 (FAB + 5-tab 패널) |

**게이트**: `tsc --noEmit` 0 errors / `pnpm build` 성공 (11.4s) / `vitest run` 501건 전량 통과

---

### GA-2-01: 레스트 포즈 방향 + 매핑 상수 (2026-03-19) ✅

**범위**: GLB 본 분석 + `lib/ar/mhr-skeleton.ts` 상수 모듈 신규 생성

**핵심 변경**:
1. **GLB 본 분석** — rigged_avatar.glb 바이너리 파싱으로 126본 중 제어 대상 확정
   - A-pose 바인드 포즈 (팔 ~48° 하향) 확인
   - 월드 좌표 및 방향 벡터 산출 (쿼터니언 체인 역산)
2. **`lib/ar/mhr-skeleton.ts` 신규** (~280 LOC)
   - `MP_LANDMARK`: MediaPipe 33 랜드마크 인덱스 (AR 모듈 독립)
   - `CONTROLLED_BONES`: 16본 (root + 15 rotation 대상)
   - `BONE_PARENT`: 본 계층 (l/r_clavicle → identity skip, l/r_wrist_twist → identity skip)
   - `BONE_TRAVERSAL_ORDER`: 부모→자식 순서 보장 (15본 rotation 순회)
   - `MHR_REST_DIRECTIONS`: GLB A-pose 바인드 방향 벡터 (Three.js Vector3, normalized)
   - `MHR_BONE_MAP`: 15개 `MhrBoneEntry` (landmark 조합 → 본 이름 + restDirection)
   - `MHR_GLB_BONE_NAMES`: 실제 GLB 본 이름 (GA-3 Bone 맵 생성용)
   - `PoseMapperResult` 인터페이스: rootPosition + boneRotations + confidence + timestamp
   - 스무딩 상수: `SLERP_ALPHA=0.3`, `MAX_ROTATION_DELTA_RAD=π/4`, `VISIBILITY_FREEZE_THRESHOLD=0.5`
3. **`@types/three` 추가** — devDependencies에 `@types/three@0.183.1` 설치

**설계 결정**:
- A-pose 바인드 방향을 rest direction으로 사용 (사용자가 A-pose일 때 identity rotation)
- spine: root→shoulder midpoint 방향 [0, 0.998, -0.065] (거의 수직)
- 팔: l_uparm→l_lowarm [0.670, -0.741, 0.053] (A-pose 48° 하향)
- 다리: l_upleg→l_lowleg [0.119, -0.991, -0.058] (거의 수직, 약간 외향)
- c_head: forward direction [0, 0, -1] (nose+ears 기반 방향 산출용)
- l/r_wrist: GA에서 identity (finger landmark 없음)

**게이트**: `tsc --noEmit` 0 errors / `pnpm build` 성공 / `vitest run` 501건 통과

---

### GA-2-02+03: PoseMapper 핵심 + 스무딩 (2026-03-19) ✅

**범위**: pose-mapper.ts 핵심 모듈 + SmoothingState + 단위 테스트 21건

**핵심 변경**:
1. **`lib/ar/pose-mapper.ts` 신규** (~220 LOC)
   - `mpToThree()`: MP normalized → Three.js Y-up 좌표 변환
   - `computeRootPosition()`: hip midpoint (23+24)
   - `computeBoneRotation()`: setFromUnitVectors → parentWorldQuat.inverse() × worldQuat
   - `computeConfidence()`: 핵심 8 랜드마크 평균 visibility
   - `createPoseMapper()`: 팩토리 함수 → `{ mapPoseToSkeleton, reset }`
   - MHR_BONE_MAP 15본 순회: identity shortcut / visibility freeze / rotation 분기
   - worldQuats 누적으로 계층적 부모→자식 로컬 쿼터니언 산출
   - GC 최적화: 재사용 임시 Vector3/Quaternion

2. **SmoothingState** (pose-mapper.ts 내 private)
   - `smoothRotation()`: `min(SLERP_ALPHA, MAX_ROTATION_DELTA_RAD/angle)` 통합 공식
   - `smoothRoot()`: 위치 선형 보간 (alpha=0.3)
   - `freeze()`: visibility < 0.5 → 이전 프레임 유지
   - `reset()`: 스트림 재시작 시 상태 초기화

3. **`lib/ar/__tests__/pose-mapper.test.ts`** (21건)
   - 좌표 변환 4건 (center, Y-flip, Z-flip, X-shift)
   - root position 1건
   - confidence 3건 (1.0, 0.5, 0.0)
   - computeBoneRotation 4건 (identity, 90°, zero-length, parent accounting)
   - A-pose identity 2건 (near-identity + bone count)
   - arm raise 2건 (left + right symmetric)
   - visibility freeze 1건
   - slerp smoothing 1건
   - reset 1건
   - result structure 2건 (completeness + wrist identity)

**게이트**: `tsc --noEmit` 0 errors / `pnpm build` 성공 / `vitest run` 522건 (501+21) 통과

---

### GA-3: GLB 에셋 로딩 (2026-03-19) ✅

**범위**: 아바타 + 의류 GLB 로딩 모듈 구현 (Session B)

**핵심 변경**:
1. **GA-3-01 asset-loader.ts 신규** (`lib/ar/asset-loader.ts`, ~220 LOC)
   - `loadGLBWithCache()`: fetch → IndexedDB 캐시 → GLTFLoader.parse
   - `fetchWithProgress()`: ReadableStream chunked 진행률 콜백
   - `buildBoneMap()`: scene traverse → `Map<string, THREE.Bone>`
   - `findSkinnedMeshes()`: SkinnedMesh 수집
   - `validateMHRArmature()`: 제어 본 존재 검증 (found/missing 반환)
   - GLTFLoader + DRACOLoader 싱글톤, `disposeLoaders()` 정리
   - `clearAssetCache()`: IndexedDB 전체 삭제
2. **GA-3-02~03 AvatarLoader.tsx 신규** (`fit-test/components/AvatarLoader.tsx`, ~160 LOC)
   - 아바타 GLB 로딩 → visible=false, bone map 생성, armature 검증
   - 의류 GLB 로딩 → visible=true, SkinnedMesh 수집
   - `AssetState` 인터페이스: avatarState/garmentState + progress + boneCount + armatureValid
   - `boneMapRef` + `skinnedMeshesRef` → GA-4 Bone 바인딩용
   - 언마운트 시 scene.remove + ref 정리
3. **GA-3-04 ARScene + page.tsx + DebugFab 통합**
   - ARScene: `children` prop 추가 (composable)
   - page.tsx: `assetState` useState + `boneMapRef`/`skinnedMeshesRef` useRef
   - DebugFab StatusTab: Assets 섹션 (Avatar/Garment 상태, Bones, Armature 검증)
4. **GA-3-05 테스트** — `lib/ar/__tests__/asset-loader.test.ts` (11건)
   - buildBoneMap: MHR 스켈레톤 23본 수집, 제어본 16개 포함, 빈 그룹 처리
   - findSkinnedMeshes: SkinnedMesh 2개 감지, 일반 Mesh 제외
   - validateMHRArmature: 완전/불완전/빈 bone map 검증

**에셋 배치**:
- `public/models/rigged_avatar.glb` (35MB) — dev 전용, .gitignore 제외
- `public/models/trellis2_output.glb` (19MB) — placeholder 의류, .gitignore 제외

**게이트**: `tsc --noEmit` 0 errors / `pnpm build` 성공 / `vitest run` 533건 통과

---

### GA-2-04: useFitTestVision + ARScene 연동 (2026-03-19) ✅

**범위**: PoseMapper ↔ React 컴포넌트 연동 (4개 파일 수정)

**핵심 변경**:
1. **useFitTestVision.ts**
   - `poseMapperRef` (lazy init) + `poseMapperResultRef` (매 프레임 결과 저장)
   - `onFrame` 콜백 내: QG 평가 직전, 매 프레임 `mapPoseToSkeleton()` 호출
   - 33 랜드마크 있을 때만 실행, ref 저장 (setState 아닌 ref → 렌더 트리거 없음)
   - return에 `poseMapperResultRef` 추가
2. **ARScene.tsx**
   - `poseMapperResultRef` prop 추가
   - `PoseConsumer` 컴포넌트: `useFrame()` no-op placeholder (GA-4에서 Bone 연결)
3. **page.tsx** — `vision.poseMapperResultRef` → ARScene + DebugFab 전달
4. **DebugFab.tsx** — StatusTab에 PoseMapper 섹션 (Confidence, Bones, Root Y)

**게이트**: `tsc --noEmit` 0 errors / `pnpm build` 성공 / `vitest run` 533건 통과

---

### GA-2 완료: PoseMapper 전체 (2026-03-19) ✅

> GA-2-01~05 전체 완료. 533건 테스트 + 빌드 통과.
> 구현 파일: `lib/ar/mhr-skeleton.ts`, `lib/ar/pose-mapper.ts`, `lib/ar/__tests__/pose-mapper.test.ts`
> 연동: useFitTestVision → ARScene (PoseConsumer) → DebugFab

---

### GA-1~GA-3 통합 게이트 (2026-03-19) ✅

**범위**: GA-2(Session A) + GA-3(Session B) 병렬 세션 합류 후 통합 검증

**게이트 결과**:
- `tsc --noEmit` — 0 errors
- `pnpm build` — 성공 (6.5s, Turbopack)
- `vitest run` — **533건 전량 통과** (22 test files)

**합류 상태**:
- GA-2 (PoseMapper): `lib/ar/mhr-skeleton.ts` + `lib/ar/pose-mapper.ts` + 21 테스트 + React 연동
- GA-3 (에셋 로딩): `lib/ar/asset-loader.ts` + `AvatarLoader.tsx` + 11 테스트 + DebugFab 통합
- 파일 충돌 없음 (세션A/B 독립 모듈, 공유 파일은 다른 코드 블록에 추가)

---

## 현재 진행 맥락

### Gate Alpha 진행 현황

```
임베디드 비전 (E0~E5) ✅ 533건 테스트, 빌드 통과

Gate Alpha:
  GA-1: /fit-test AR 기초 환경 ✅
  GA-2: PoseMapper ✅
  GA-3: 에셋 로딩 ✅
  GA-1~GA-3 통합 게이트 ✅ (533건, 빌드 통과)
  GA-4: SkinnedMesh 구동 ← 다음 착수
  GA-5: Gate Alpha 통합 검증
```

### 다음 세션 컨텍스트

- **GA-4 착수**: 의류 SkinnedMesh 실시간 구동
  - GA-4-01: PoseMapperResult → Bone.quaternion 적용
  - GA-4-02: 의류 SkinnedMesh → 아바타 Skeleton 바인딩
  - GA-4-03: useFrame() 실시간 변형 루프
  - GA-4-04: landmark 어깨 너비 기반 위치/스케일 보정
  - GA-4-05: 빌드 + 테스트
- **연동 포인트**:
  - `poseMapperResultRef` (GA-2) → PoseConsumer에서 Bone 적용
  - `boneMapRef` (GA-3) → Map<string, THREE.Bone> 아바타 본 맵
  - `skinnedMeshesRef` (GA-3) → 의류 SkinnedMesh 배열
- 기준선: 533건 vitest + tsc 0 errors + pnpm build 통과
- 브랜치: feat/e2-gate-alpha
