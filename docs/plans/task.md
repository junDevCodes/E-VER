# 현재 스프린트: MediaPipe 실시간 포즈 드라이버 (Sprint 3)

기준일: 2026-03-23
문서 정의: ar-prototype 포즈 코드를 통합하고, facing 감지 버그를 수정하여 실시간 AR 의류 시착을 구현하는 스프린트
관련 문서: `plan.md`(전체 계획), `checklist.md`(검증 체크리스트), `history.md`(완료 이력)
참고 분석: `docs/research/ar-prototype-code-analysis.md`

---

## 목표

**카메라 앞에서 팔을 올리면 의류 소매가 따라 올라간다. 뒤돌면 포즈가 멈춘다.**

```
포즈 코드 수동 추출 → pose-lite-session 연동 → facing 감지 → 카메라 연결 → E2E 검증
```

---

## 배경

### 이전 스프린트 완료물

- garment_L.glb (541KB, 8/8 PASS) — `public/models/`
- AvatarLoader, GarmentLoader, rebindGarment, DebugPosePlayer, TryOnScene — 전부 구현됨
- bone-config.ts — MHR 본 축 매핑 + ROM 제약 + 프리셋 9종
- pose-lite-session.ts (1,941줄) — MediaPipe 초기화 + 1-Euro Filter + 6단계 FSM + 세그멘테이션
- useFitTestVision.ts (988줄) — 카메라 + 측정 + QualityGate 통합 훅
- pnpm build PASS, 548 tests PASS, 120fps

### ar-prototype 브랜치 상태

- 전체 diff: 422파일, +82,939줄 — **전체 머지 비현실적**
- 필요한 것: 포즈 관련 12파일, 2,107줄만
- 경로 구조: `frontend/src/` (현재 브랜치와 다름)

### 핵심 아키텍처 결정

**pose-lite-session.ts를 유지하고, ar-prototype에서 솔버+적용 로직만 가져온다.**

| 가져올 것 (ar-prototype) | 가져오지 않을 것 |
|--------------------------|------------------|
| `landmarkPoseSolver.ts` — 방향벡터 → 쿼터니언 | `usePoseTracker.ts` — pose-lite-session이 더 성숙 |
| `usePoseApplication.ts` — rest × delta 적용 | `smoothing.ts` — 1-Euro Filter로 대체 |
| `boneMapping.ts` — MHR ↔ 표준 본 이름 | `landmarkerFactory.ts` — pose-lite-session에 포함 |
| `coordinateTransform.ts` — 좌표 변환 | |
| `interpolation.ts` — 쿼터니언 보간 | |
| `poseSolver.ts` — 솔버 래퍼 | |
| `types/pose.ts` — 타입 정의 | |

### 모드 분리 전략

```
/fit-test 페이지:
  ┌─ vision-mode (측정) ← useFitTestVision.ts (기존)
  │   카메라 → pose-lite-session → measureBody → QualityGate
  │
  └─ ar-mode (시착) ← PoseDriver (신규)
      카메라 → pose-lite-session → landmarkPoseSolver → bone 적용

공유: video element (단일 ref), pose-lite-session (landmarks)
분리: 측정 로직 vs 본 회전 로직
```

### 이번 스프린트에서 하지 않는 것

- 사이즈 매칭, 의류 교체 UI (Sprint 4)
- 추가 의류 에셋 (Sprint 4)
- 백엔드 API
- useFitTestVision 리팩토링 (별도 PR)

---

## Phase 0: 포즈 코드 수동 추출 (선행 — dev pull 무관)

### S3-00: ar-prototype에서 포즈 파일 수동 추출

**목표**: ar-prototype 브랜치에서 포즈 관련 7파일만 추출하여 현재 구조에 이식

**실행 내용**:

dev에 머지된 경우:
```bash
git pull origin dev
```

dev에 미머지된 경우 (수동 추출):
```bash
git show origin/feat/ar-prototype:frontend/src/lib/pose/landmarkPoseSolver.ts > ever/frontend/lib/ar/pose/landmark-pose-solver.ts
git show origin/feat/ar-prototype:frontend/src/lib/pose/boneMapping.ts > ever/frontend/lib/ar/pose/bone-mapping.ts
git show origin/feat/ar-prototype:frontend/src/lib/pose/coordinateTransform.ts > ever/frontend/lib/ar/pose/coordinate-transform.ts
git show origin/feat/ar-prototype:frontend/src/lib/pose/interpolation.ts > ever/frontend/lib/ar/pose/interpolation.ts
git show origin/feat/ar-prototype:frontend/src/lib/pose/poseSolver.ts > ever/frontend/lib/ar/pose/pose-solver.ts
git show origin/feat/ar-prototype:frontend/src/types/pose.ts > ever/frontend/lib/ar/pose/types.ts
git show origin/feat/ar-prototype:frontend/src/components/scene/garment/usePoseApplication.ts > ever/frontend/lib/ar/pose/use-pose-application.ts
```

**파일 이동 체크리스트**:

| ar-prototype 원본 | 이동 대상 | 비고 |
|-------------------|----------|------|
| `frontend/src/lib/pose/landmarkPoseSolver.ts` | `ever/frontend/lib/ar/pose/landmark-pose-solver.ts` | 핵심 솔버 |
| `frontend/src/lib/pose/boneMapping.ts` | `ever/frontend/lib/ar/pose/bone-mapping.ts` | MHR 별칭 매핑 |
| `frontend/src/lib/pose/coordinateTransform.ts` | `ever/frontend/lib/ar/pose/coordinate-transform.ts` | 좌표 변환 |
| `frontend/src/lib/pose/interpolation.ts` | `ever/frontend/lib/ar/pose/interpolation.ts` | 쿼터니언 보간 |
| `frontend/src/lib/pose/poseSolver.ts` | `ever/frontend/lib/ar/pose/pose-solver.ts` | 솔버 래퍼 |
| `frontend/src/types/pose.ts` | `ever/frontend/lib/ar/pose/types.ts` | LANDMARK + PoseRig 타입 |
| `frontend/src/components/scene/garment/usePoseApplication.ts` | `ever/frontend/lib/ar/pose/use-pose-application.ts` | rest × delta 적용 |

**가져오지 않는 파일** (현재 구현이 더 우수):
- `usePoseTracker.ts` — pose-lite-session.ts로 대체
- `smoothing.ts` — 1-Euro Filter로 대체
- `landmarkerFactory.ts` — pose-lite-session에 포함
- `segmentation.ts` — pose-lite-session에 포함

**산출물**: `ever/frontend/lib/ar/pose/` 디렉토리 7파일

---

## Phase 1: import 재작성 + 연동 (Day 1)

### S3-01: import 경로 전면 재작성

**목표**: 추출한 7파일의 import를 현재 프로젝트 구조에 맞게 변환

**실행 내용**:
1. 모든 `@/types/pose` → `./types` 또는 `@/lib/ar/pose/types`
2. 모든 `@/lib/pose/*` → `@/lib/ar/pose/*`
3. `@mediapipe/tasks-vision` import 확인 (package.json 의존성)
4. LANDMARK 상수 중복 해소:
   - ar-prototype `types/pose.ts`의 LANDMARK vs 현재 `constants.ts`의 LANDMARK
   - 하나로 통일 (현재 것 유지, ar-prototype 것은 re-export)
5. `pnpm build` 통과 확인

**산출물**: 모든 import 정상, `pnpm build` PASS

---

### S3-02: pose-lite-session ↔ landmarkPoseSolver 연동

**목표**: 기존 MediaPipe 파이프라인에서 포즈 솔버를 호출하는 어댑터 작성

**설계**:
```typescript
// pose-lite-session의 onFrame 콜백에서:
// landmarks (1-Euro filtered) → landmarkPoseSolver.computeBoneRotation()
// → PoseRig 생성 → usePoseApplication에 전달
```

**실행 내용**:
1. pose-lite-session의 `FrameContract`에서 landmarks 추출
2. landmarkPoseSolver로 본별 쿼터니언 계산
3. PoseRig 객체 생성
4. `resetToBindPose()` 유틸 추가 — 모드 전환 시 본 초기화

**usePoseTracker 미사용 결정 근거**:
- pose-lite-session: 1,941줄, 1-Euro Filter, 세그멘테이션, 6단계 FSM, 12종 이벤트
- usePoseTracker: 608줄, 선형 보간만
- pose-lite-session이 프로덕션 레벨로 더 성숙

**산출물**: 어댑터 코드 + `resetToBindPose()` + `pnpm build` PASS

---

## Phase 2: Facing 감지 (Day 2~3)

### S3-03: facingDetector 작성

**목표**: 정면/후면/측면 판별 모듈 신규 구현

**알고리즘**: 3개 신호 복합 판정 (2/3 동의)

| 신호 | 정면 조건 | 후면 조건 |
|------|----------|----------|
| 어깨 순서 | left_shoulder.x < right_shoulder.x (normalized) | 반전 |
| 코 visibility | nose.visibility > 0.5 | ≤ 0.5 |
| 귀 대칭 | \|left_ear.vis - right_ear.vis\| < 0.3 | ≥ 0.3 |

**측면(옆모습) 처리 정책**: **정면으로 분류** (보수적 — freeze는 확실한 후면에서만)

**안정화 — 비대칭 히스테리시스**:
- 후면 판정: **5프레임 연속** → freeze (~165ms @30fps)
- 정면 복귀: **8프레임 연속** → unfreeze (~265ms @30fps)
- 비대칭 이유: freeze 해제가 더 보수적이어야 함 (떨림 방지)

**인터페이스**:
```typescript
interface FacingState {
  isFrontFacing: boolean
  confidence: number
  consecutiveBackFrames: number
  consecutiveFrontFrames: number
  frozenPose: PoseRig | null
}
```

**산출물**: `ever/frontend/lib/ar/pose/facing-detector.ts` + 단위 테스트

---

### S3-04: usePoseApplication에 freeze 통합

**목표**: facing 판정 결과에 따라 포즈 적용/정지 전환

**실행 내용**:
1. 매 프레임 `facingDetector.update(landmarks)` 호출
2. `isFrontFacing = true` → 정상 포즈 적용 (rest × delta + slerp)
3. `isFrontFacing = false` → frozenPose 유지 (마지막 정면 포즈)
4. freeze ↔ unfreeze 전환 시 slerp로 부드럽게 보간
5. UI 피드백 (선택): "뒤를 돌고 있습니다" 안내

**산출물**: 수정된 `use-pose-application.ts`

---

## Phase 3: 카메라 + 실시간 연결 (Day 3~4)

### S3-05: CameraFeed 컴포넌트

**목표**: 웹캠 비디오를 R3F 씬 배경으로 합성

**카메라 공유 전략**:
- useFitTestVision(측정)과 PoseDriver(시착)는 **같은 video ref 공유**
- 카메라 스트림 초기화는 한 곳에서만 (이중 스트림 방지)
- ar-mode에서는 useFitTestVision의 카메라를 그대로 사용

**실행 내용**:
1. `components/CameraFeed.tsx` 작성
2. HTML `<video>` 위에 R3F Canvas 투명 오버레이 방식
3. 미러링 (CSS transform: scaleX(-1))
4. 카메라 권한 실패 시 폴백 UI

**산출물**: `CameraFeed.tsx`

---

### S3-06: PoseDriver — 매 프레임 본 갱신

**목표**: pose-lite-session의 landmarks를 매 프레임 skeleton에 적용

**실행 내용**:
1. `components/PoseDriver.tsx` 작성 (R3F `useFrame`)
2. 매 프레임:
   a. pose-lite-session에서 landmarks 수신 (1-Euro filtered)
   b. `facingDetector.update(landmarks)` 호출
   c. freeze가 아니면 `landmarkPoseSolver`로 본 회전 계산
   d. `usePoseApplication`으로 skeleton.bones에 적용 (rest × delta + slerp)
3. 모드 전환(디버그 → 라이브) 시 `resetToBindPose()` 호출 후 진입

**좌표계 디버그**: Phase 3에서 0.5일 별도 확보
- landmarkToVec3의 X/Y 반전이 bone-config.ts 축 매핑과 호환되는지 실측 확인
- 불일치 시 좌표 변환 행렬 조정

**산출물**: `PoseDriver.tsx`

---

### S3-07: TryOnScene 통합 — 디버그/라이브 모드 분기

**목표**: 기존 디버그 모드를 보존하면서 라이브 모드 추가

**모드 분기**:
```
/fit-test 페이지:
  [디버그 모드] ← DebugPosePlayer (슬라이더, 기존 그대로)
  [라이브 모드] ← CameraFeed + PoseDriver (신규)
  [전환 버튼] ← 모드 스위치 (전환 시 resetToBindPose)
```

**기존 기능 보존 (회귀 방지)**:
- DebugPosePlayer 경로 변경 없음
- 프리셋 9종 버튼 유지
- 의류 드롭다운 유지
- FPS 카운터 유지

**실행 내용**:
1. TryOnScene에 `mode: 'debug' | 'live'` 상태 추가
2. mode === 'debug' → DebugPosePlayer 렌더 (기존)
3. mode === 'live' → CameraFeed + PoseDriver 렌더 (신규)
4. 전환 시 `resetToBindPose()` 호출 (Euler/Quaternion 충돌 방지)

**산출물**: 수정된 `TryOnScene.tsx` + `page.tsx`

---

## Phase 4: 검증 (Day 4~5)

### S3-08: E2E 브라우저 검증

**검증 항목 (12개)**:

| # | 항목 | 합격 기준 |
|---|------|----------|
| 1 | 카메라 활성화 | 권한 요청 → 허용 → 비디오 표시 |
| 2 | 포즈 추적 시작 | landmarks 수신 시작 |
| 3 | 의류 로드 + rebind | garment_L.glb 로드 → 아바타 위 표시 |
| 4 | 팔 올림 → 소매 따라감 | |
| 5 | 팔 벌림 → 겨드랑이 정상 | |
| 6 | 몸통 비틀기 → 의류 따라감 | |
| 7 | **뒤돌기 → freeze** | 팔 반전 없음 |
| 8 | **정면 복귀 → slerp 복원** | 부드러운 전환 |
| 9 | **옆모습 → freeze 안 걸림** | 정면 분류 유지 |
| 10 | 30fps 이상 유지 | |
| 11 | 디버그 ↔ 라이브 전환 | crash 없음, 포즈 리셋 정상 |
| 12 | **회귀: 프리셋 9종 동작** | Sprint 2 검증 결과 유지 |

**증적**: 스크린샷 또는 영상 (항목 4~9 필수)

---

## 실행 순서

```
Phase 0 — 포즈 코드 추출 (선행, dev pull 무관)
  S3-00: ar-prototype에서 7파일 수동 추출 → ever/frontend/lib/ar/pose/

Phase 1 — 연동 (Day 1)
  S3-01: import 경로 전면 재작성 + LANDMARK 통합
  S3-02: pose-lite-session ↔ landmarkPoseSolver 어댑터 + resetToBindPose

Phase 2 — Facing 감지 (Day 2~3)
  S3-03: facingDetector.ts (복합 3신호 + 비대칭 히스테리시스)
  S3-04: usePoseApplication freeze 통합

Phase 3 — 실시간 연결 (Day 3~4)
  S3-05: CameraFeed (카메라 공유, 이중 스트림 방지)
  S3-06: PoseDriver (useFrame + 좌표계 디버그 0.5일)
  S3-07: TryOnScene 모드 분기 (디버그/라이브 + resetToBindPose)

Phase 4 — 검증 (Day 4~5)
  S3-08: E2E 12항목 + 회귀 테스트
```

---

## 완료 기준

1. `pnpm build` 통과
2. ar-prototype 포즈 솔버 + 적용 로직 통합 완료
3. facing 감지 동작 (뒤돌기 → freeze, 복귀 → unfreeze, 옆모습 → 정면 분류)
4. 카메라 → 포즈 추적 → 의류 실시간 변형
5. 30fps 유지
6. 디버그 모드 회귀 테스트 통과 (프리셋 9종)
7. E2E 12개 항목 통과

---

## 다음 스프린트 미리보기 (Sprint 4)

- 사이즈 매칭 (측정값 → 최적 사이즈)
- 의류 교체 UI
- S/M/L/XL 배치 생성 (batch_auto_rig.py)
- 의류 5벌 (맨투맨, 후드티, 반팔티, 셔츠, 재킷)
- Level 1 완료 게이트
