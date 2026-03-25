# feat/ar-prototype 포즈 코드 분석

기준일: 2026-03-23
목적: dev 머지 후 즉시 통합할 수 있도록 사전 분석
브랜치: `origin/feat/ar-prototype`

---

## 1. 파일 구조 (10개 핵심 파일)

```
frontend/src/
├── types/
│   └── pose.ts                              # 82줄 — LANDMARK 상수, PoseRig, JointRotation 타입
├── lib/pose/
│   ├── landmarkPoseSolver.ts                # 225줄 — ★ 핵심 솔버 (방향벡터 → 쿼터니언)
│   ├── boneMapping.ts                       # 205줄 — GLB 본 이름 → 표준 이름 매핑 (MHR 포함)
│   ├── coordinateTransform.ts               # 112줄 — 좌표 변환
│   ├── interpolation.ts                     # 213줄 — 쿼터니언 보간
│   ├── smoothing.ts                         # 154줄 — 랜드마크 스무딩 (LandmarkSmoother)
│   ├── poseSolver.ts                        # 93줄 — 상위 솔버 래퍼
│   ├── segmentation.ts                      # 47줄 — 세그멘테이션
│   └── landmarkerFactory.ts                 # 76줄 — MediaPipe 초기화
├── hooks/
│   └── usePoseTracker.ts                    # 608줄 — ★ 메인 훅 (MediaPipe + 스무딩 + 캡처)
└── components/scene/garment/
    └── usePoseApplication.ts                # 292줄 — ★ 본 회전 적용 (rest × delta + slerp)
```

---

## 2. 데이터 흐름

```
카메라 → MediaPipe PoseLandmarker
    → landmarks (33개 normalized) + worldLandmarks (33개 meter)
    → LandmarkSmoother.smooth()
    → poseSolver / landmarkPoseSolver
    → PoseRig { hips, spine, chest, leftUpperArm, ... }
    → usePoseApplication
    → bone.quaternion = rest × delta (slerp 보간)
    → SkinnedMesh 변형
```

---

## 3. 핵심 모듈 분석

### 3.1 landmarkPoseSolver.ts — 방향 벡터 기반 솔버

**원리**: `setFromUnitVectors(restDir, currentDir)` — 기준 방향에서 현재 방향으로의 회전

**본 매핑 (18본)**:
| 본 | from → to | restDir | influence |
|---|---|---|---|
| Hips | hip_center → shoulder_center | UP | 0.35 |
| Spine | hip_center → shoulder_center | UP | 0.55 |
| Chest | shoulder_center → head_center | UP | 0.70 |
| LeftUpperArm | LEFT_SHOULDER → LEFT_ELBOW | LEFT (+X) | 1.0 |
| LeftLowerArm | LEFT_ELBOW → LEFT_WRIST | LEFT (+X) | 1.0 |
| RightUpperArm | RIGHT_SHOULDER → RIGHT_ELBOW | RIGHT (-X) | 1.0 |
| RightLowerArm | RIGHT_ELBOW → RIGHT_WRIST | RIGHT (-X) | 1.0 |
| LeftUpperLeg | LEFT_HIP → LEFT_KNEE | DOWN | 1.0 |
| ... | ... | ... | ... |

**좌표 변환** (`landmarkToVec3`):
- normalized: `x = -(lm.x - 0.5)`, `y = -(lm.y - 0.5)`, `z = -(lm.z) * 0.5`
- world: `x = -lm.x`, `y = -lm.y`, `z = -lm.z`
- X/Y 반전 = 미러 웹캠 보정

**visibility 체크**: `< 0.4`이면 해당 본 스킵 (개별 랜드마크 단위)

### 3.2 boneMapping.ts — MHR ↔ 표준 본 이름

MHR 본 이름 → 표준 이름 별칭 매핑 이미 존재:
```
c_spine0 → Spine, c_spine2 → Chest
l_uparm → LeftUpperArm, r_lowarm → RightLowerArm
l_clavicle → LeftShoulder, r_clavicle → RightShoulder
```

**ROM 제한**:
- LeftUpperArm X: ±150°, Z: ±90°
- LeftLowerArm X: 0~150° (팔꿈치는 한 방향만)
- Shoulder: X ±70°, Z ±45°

### 3.3 usePoseApplication.ts — rest × delta 적용

**핵심 패턴**: `bone.quaternion = restQuat × deltaQuat`
- `restQuat`: bind pose에서의 본 회전 (GLB 로드 시 저장)
- `deltaQuat`: 포즈 솔버가 계산한 변위
- slerp 보간: `SLERP_SPEED = 6` (프레임 독립)

**resolveMirroredSourceBoneName**: Left ↔ Right 미러링 함수 존재 (현재 미사용)

**isBoneVisible**: 본별 연관 랜드마크 visibility 체크

### 3.4 usePoseTracker.ts — 608줄 메인 훅

- MediaPipe PoseLandmarker 초기화 (GPU delegate)
- RAF 루프에서 `detectForVideo()` 호출
- `LandmarkSmoother`로 노이즈 제거
- `poseSolver` 또는 `landmarkPoseSolver` 선택
- confidence (평균 visibility) 기반 tracking 상태 관리
- lockedPose 캡처 기능

### 3.5 smoothing.ts — 선형 보간 스무더

- `positionAlpha: 0.7`, `rotationAlpha: 0.6`
- `lerpAngle()`: 각도 래핑 처리된 선형 보간
- 랜드마크 x/y/z + visibility 전부 스무딩

---

## 4. 고질적 문제: 뒤돌기 시 좌우 반전

### 4.1 문제 원인

MediaPipe Pose Landmarker의 구조적 한계:
- landmark 11은 항상 "LEFT_SHOULDER" — 뒤를 돌아도 라벨이 바뀌지 않음
- 뒤돌면 LEFT_SHOULDER(11)가 화면 오른쪽에 나오고, RIGHT_SHOULDER(12)가 왼쪽에 나옴
- `landmarkPoseSolver`는 이를 구분하지 않고 그대로 방향 벡터를 계산
- 결과: 팔 방향이 반대로 꺾이거나 비정상 회전 발생

### 4.2 현재 코드의 방어 수준

| 방어 | 위치 | 효과 |
|------|------|------|
| visibility < 0.4 스킵 | landmarkPoseSolver.ts:127 | 부분적 — 뒤돌아도 visibility 0.4+ 나올 수 있음 |
| ROM 제한 | boneMapping.ts | 부분적 — 비정상 각도를 클램핑하지만 반전 자체는 못 막음 |
| slerp 보간 | usePoseApplication.ts | 급격한 변화를 부드럽게 하지만 반전된 타겟으로 수렴함 |
| **facing 감지** | **없음** | **❌ 핵심 누락** |

### 4.3 수정 방안 (dev 머지 후 구현)

**위치**: `landmarkPoseSolver.ts` 또는 별도 `facingDetector.ts`

**복합 판정 알고리즘** (3개 신호 중 2개 동의):

```typescript
interface FacingResult {
  isFrontFacing: boolean
  confidence: number // 0~1
  signals: {
    shoulderOrder: boolean    // left_shoulder.x < right_shoulder.x (normalized)
    noseVisibility: boolean   // nose.visibility > 0.5
    earAsymmetry: boolean     // |left_ear.vis - right_ear.vis| < 0.3
  }
}

function detectFacing(landmarks: NormalizedLandmark[]): FacingResult {
  const nose = landmarks[LANDMARK.NOSE]
  const lSh = landmarks[LANDMARK.LEFT_SHOULDER]
  const rSh = landmarks[LANDMARK.RIGHT_SHOULDER]
  const lEar = landmarks[LANDMARK.LEFT_EAR]
  const rEar = landmarks[LANDMARK.RIGHT_EAR]

  // 신호 1: 어깨 좌우 순서 (정면이면 left.x < right.x in normalized coords)
  const shoulderOrder = lSh.x < rSh.x

  // 신호 2: 코 visibility (뒤돌면 코가 안 보임)
  const noseVisibility = (nose.visibility ?? 0) > 0.5

  // 신호 3: 양쪽 귀 visibility 대칭 (정면이면 둘 다 비슷)
  const earDiff = Math.abs((lEar.visibility ?? 0) - (rEar.visibility ?? 0))
  const earAsymmetry = earDiff < 0.3

  const agreeCount = [shoulderOrder, noseVisibility, earAsymmetry].filter(Boolean).length
  return {
    isFrontFacing: agreeCount >= 2,
    confidence: agreeCount / 3,
    signals: { shoulderOrder, noseVisibility, earAsymmetry },
  }
}
```

**적용 방법**: `usePoseApplication`에서 facing 판정 후
- `isFrontFacing = true` → 정상 포즈 적용
- `isFrontFacing = false` → **포즈 freeze** (마지막 정면 포즈 유지)
- freeze 해제: 다시 정면 감지 시 slerp로 부드럽게 복귀

**연속 프레임 요구**: 단일 프레임 오탐 방지
- 후면 판정: 5프레임 연속 → freeze
- 정면 복귀: 3프레임 연속 → unfreeze

---

## 5. 통합 시 주의사항

### 5.1 본 이름 매핑

ar-prototype은 표준 이름(LeftUpperArm)을 사용하고, 현재 브랜치(feat/garment-workflow)의 garment_L.glb는 MHR 이름(l_uparm)을 사용한다.

`boneMapping.ts`에 이미 `l_uparm → LeftUpperArm` 매핑이 있으므로 **호환됨**.

### 5.2 디렉토리 구조 차이

ar-prototype: `frontend/src/lib/pose/`
현재 브랜치: `ever/frontend/lib/ar/`

통합 시 경로 조정 필요. `ever/frontend/lib/ar/pose/`로 이동하는 것을 권장.

### 5.3 좌표계

ar-prototype의 `landmarkToVec3`는 X/Y 반전 (미러 웹캠). 현재 브랜치의 카메라 설정과 일치하는지 확인 필요.

### 5.4 스무딩 전략

ar-prototype: 선형 보간 (`positionAlpha: 0.7`)
현재 브랜치: 1-Euro Filter (`pose-lite-session.ts`)

두 방식 중 하나로 통일해야 함. 1-Euro Filter가 더 적응적이므로 유지 권장.

---

## 6. 통합 작업 목록 (dev 머지 후)

| 순서 | 작업 | 예상 |
|------|------|------|
| 1 | ar-prototype 코드를 ever/frontend/lib/ar/pose/로 이동 | 30분 |
| 2 | import 경로 조정 + 타입 통합 | 30분 |
| 3 | `facingDetector.ts` 신규 작성 (복합 판정) | 1시간 |
| 4 | `usePoseApplication`에 facing freeze 통합 | 30분 |
| 5 | TryOnScene에 카메라 + 실시간 포즈 연결 | 1시간 |
| 6 | 스무딩 전략 통일 (1-Euro vs 선형 보간) | 30분 |
| 7 | E2E 검증 (카메라 → 포즈 → 의류 변형 + 뒤돌기 freeze) | 1시간 |
