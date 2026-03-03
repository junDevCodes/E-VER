# AR 바디 트래킹 파이프라인 설계 문서

> **문서 버전**: 1.0
> **최종 갱신**: 2026-02-28
> **범위**: MediaPipe Pose Landmarker → Kalidokit → Three.js 본 리깅

---

## 1. 개요

### 1.1 아키텍처 요약

AutoFit v2의 바디 트래킹 파이프라인은 3단계로 구성된다.

```
웹캠 (Camera API)
  │
  ▼
MediaPipe Pose Landmarker (Heavy)
  │  33 키포인트 + 3D 좌표 + 월드 좌표
  │
  ▼
EMA 스무딩 필터
  │  지터 제거, 오클루전 보간
  │
  ▼
Kalidokit 포즈→본 매핑
  │  각 본의 쿼터니언/오일러 회전값
  │
  ▼
Three.js SkinnedMesh 본 업데이트
  │  바디 메쉬 + 의류 리깅
  │
  ▼
R3F 렌더 (카메라 배경 + 3D 오버레이)
```

### 1.2 설계 원칙

- **WebXR 미사용**: WebXR Device API는 AR 세션을 위한 표준이지만, 가상 시착에서는
  카메라 피드 + canvas 오버레이 방식이 더 넓은 호환성과 제어를 제공한다.
- **클라이언트 사이드 처리**: 카메라 영상은 서버로 전송하지 않으며, 모든 추론은
  브라우저 내에서 수행한다 (프라이버시 보장).
- **점진적 강등**: Heavy 모델 → Lite 모델 자동 폴백.

---

## 2. MediaPipe Pose Landmarker

### 2.1 모델 선택

| 모델 | 키포인트 | 정확도 | 속도 (모바일) | 용도 |
|------|---------|--------|-------------|------|
| **Heavy** | 33 | 최고 | 30-40fps | 데스크톱 기본 |
| Full | 33 | 높음 | 40-50fps | 데스크톱/모바일 기본 |
| Lite | 33 | 보통 | 50-60fps | 모바일 폴백 |

**기본 선택**: Heavy 모델 (정확도 우선)
**폴백 조건**: FPS < 25 지속 3초 → Full 모델, FPS < 20 지속 3초 → Lite 모델

### 2.2 키포인트 정의 (33개)

```
인덱스  키포인트명           영역
──────  ──────────────────  ──────
  0     코                   얼굴
  1     왼쪽 눈 안쪽         얼굴
  2     왼쪽 눈              얼굴
  3     왼쪽 눈 바깥쪽       얼굴
  4     오른쪽 눈 안쪽       얼굴
  5     오른쪽 눈            얼굴
  6     오른쪽 눈 바깥쪽     얼굴
  7     왼쪽 귀              얼굴
  8     오른쪽 귀            얼굴
  9     입 왼쪽              얼굴
 10     입 오른쪽            얼굴
 11     왼쪽 어깨            상반신
 12     오른쪽 어깨          상반신
 13     왼쪽 팔꿈치          상반신
 14     오른쪽 팔꿈치        상반신
 15     왼쪽 손목            상반신
 16     오른쪽 손목          상반신
 17     왼쪽 새끼손가락      상반신
 18     오른쪽 새끼손가락    상반신
 19     왼쪽 검지            상반신
 20     오른쪽 검지          상반신
 21     왼쪽 엄지            상반신
 22     오른쪽 엄지          상반신
 23     왼쪽 힙              하반신
 24     오른쪽 힙            하반신
 25     왼쪽 무릎            하반신
 26     오른쪽 무릎          하반신
 27     왼쪽 발목            하반신
 28     오른쪽 발목          하반신
 29     왼쪽 뒤꿈치          하반신
 30     오른쪽 뒤꿈치        하반신
 31     왼쪽 발끝            하반신
 32     오른쪽 발끝          하반신
```

### 2.3 출력 데이터 구조

각 키포인트는 두 가지 좌표계로 제공된다.

**Normalized Landmarks (NDC)**:
```typescript
interface NormalizedLandmark {
  x: number;  // 0.0 ~ 1.0 (이미지 너비 기준)
  y: number;  // 0.0 ~ 1.0 (이미지 높이 기준)
  z: number;  // 깊이 (카메라 기준 상대값, 힙 깊이 ≈ 원점)
  visibility: number;  // 0.0 ~ 1.0 (키포인트가 보이는 정도)
  presence: number;    // 0.0 ~ 1.0 (키포인트가 존재하는 확률)
}
```

**World Landmarks (미터 단위)**:
```typescript
interface WorldLandmark {
  x: number;  // 미터 단위 (힙 중심 원점 기준)
  y: number;  // 미터 단위
  z: number;  // 미터 단위
  visibility: number;
  presence: number;
}
```

### 2.4 초기화 설정

```typescript
import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const vision = await FilesetResolver.forVisionTasks(
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm'
);

const poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
  baseOptions: {
    modelAssetPath: 'pose_landmarker_heavy.task',
    delegate: 'GPU',  // WebGL delegate (가능 시)
  },
  runningMode: 'VIDEO',
  numPoses: 1,                        // 단일 사용자
  minPoseDetectionConfidence: 0.5,    // 감지 신뢰도 임계값
  minPosePresenceConfidence: 0.5,     // 존재 신뢰도 임계값
  minTrackingConfidence: 0.5,         // 트래킹 신뢰도 임계값
  outputSegmentationMasks: false,     // 세그멘테이션 마스크 불필요
});
```

### 2.5 추론 루프

```typescript
function trackFrame(videoElement: HTMLVideoElement, timestamp: number): void {
  const result = poseLandmarker.detectForVideo(videoElement, timestamp);

  if (result.landmarks.length > 0) {
    const landmarks = result.landmarks[0];       // Normalized (33개)
    const worldLandmarks = result.worldLandmarks[0]; // World (33개)

    // 스무딩 필터 적용
    const smoothed = smoothingFilter.apply(landmarks, worldLandmarks);

    // 포즈→본 매핑
    const boneRotations = mapPoseToBones(smoothed);

    // Three.js 본 업데이트
    updateSkeletonBones(boneRotations);
  }
}

// requestAnimationFrame 기반 루프
function animate(): void {
  const timestamp = performance.now();
  trackFrame(videoRef.current!, timestamp);
  requestAnimationFrame(animate);
}
```

---

## 3. Kalidokit 포즈 매핑

### 3.1 매핑 개요

Kalidokit은 MediaPipe의 33개 키포인트를 Three.js 본 시스템의 회전값으로 변환한다.
각 관절의 회전은 쿼터니언 또는 오일러 각도로 출력된다.

### 3.2 상반신 본 매핑

| 본 이름 | 입력 키포인트 | 출력 | 설명 |
|---------|-------------|------|------|
| Spine | 11, 12, 23, 24 | pitch, roll | 몸통 전후/좌우 기울기 |
| Spine1 | 11, 12 | pitch, roll | 상부 척추 |
| Chest | 11, 12 | pitch, roll, yaw | 가슴 회전 |
| Neck | 0, 11, 12 | pitch, yaw, roll | 목 회전 |
| Head | 0, 1~10 | pitch, yaw, roll | 머리 회전 (눈/코/입 기반) |
| LeftUpperArm | 11, 13 | pitch, roll, yaw | 왼쪽 상완 |
| LeftLowerArm | 13, 15 | pitch | 왼쪽 전완 (팔꿈치 굽힘) |
| LeftHand | 15, 17, 19, 21 | pitch, yaw | 왼쪽 손목 |
| RightUpperArm | 12, 14 | pitch, roll, yaw | 오른쪽 상완 |
| RightLowerArm | 14, 16 | pitch | 오른쪽 전완 |
| RightHand | 16, 18, 20, 22 | pitch, yaw | 오른쪽 손목 |

### 3.3 하반신 본 매핑

| 본 이름 | 입력 키포인트 | 출력 | 설명 |
|---------|-------------|------|------|
| Hips | 23, 24 | position, rotation | 루트 본 (위치 + 회전) |
| LeftUpperLeg | 23, 25 | pitch, roll | 왼쪽 허벅지 |
| LeftLowerLeg | 25, 27 | pitch | 왼쪽 종아리 (무릎 굽힘) |
| LeftFoot | 27, 29, 31 | pitch | 왼쪽 발 |
| RightUpperLeg | 24, 26 | pitch, roll | 오른쪽 허벅지 |
| RightLowerLeg | 26, 28 | pitch | 오른쪽 종아리 |
| RightFoot | 28, 30, 32 | pitch | 오른쪽 발 |

### 3.4 얼굴 회전 (Head Rotation)

```typescript
interface FaceRotation {
  yaw: number;    // 좌우 회전 (라디안)
  pitch: number;  // 상하 회전 (라디안)
  roll: number;   // 기울임 (라디안)
}

// 눈, 코, 입 키포인트의 상대적 위치로 머리 회전각 계산
// Kalidokit 내부에서 자동 처리
```

### 3.5 출력 형식

```typescript
interface PoseRigResult {
  // 각 본의 회전값
  Hips: { position: Vector3; rotation: Euler; };
  Spine: { rotation: Euler; };
  Chest: { rotation: Euler; };
  Neck: { rotation: Euler; };
  Head: { rotation: Euler; };
  LeftUpperArm: { rotation: Euler; };
  LeftLowerArm: { rotation: Euler; };
  LeftHand: { rotation: Euler; };
  RightUpperArm: { rotation: Euler; };
  RightLowerArm: { rotation: Euler; };
  RightHand: { rotation: Euler; };
  LeftUpperLeg: { rotation: Euler; };
  LeftLowerLeg: { rotation: Euler; };
  LeftFoot: { rotation: Euler; };
  RightUpperLeg: { rotation: Euler; };
  RightLowerLeg: { rotation: Euler; };
  RightFoot: { rotation: Euler; };
}
```

### 3.6 Kalidokit 사용 예시

```typescript
import * as Kalidokit from 'kalidokit';

function mapPoseToBones(
  landmarks: NormalizedLandmark[],
  worldLandmarks: WorldLandmark[]
): PoseRigResult {
  // Kalidokit.Pose.solve()는 MediaPipe 키포인트를 받아
  // Three.js 호환 본 회전값을 반환한다
  const poseRig = Kalidokit.Pose.solve(worldLandmarks, landmarks, {
    runtime: 'mediapipe',
    enableLegs: true,
  });

  return poseRig;
}
```

---

## 4. VRM 아바타 프리셋

### 4.1 VRM 포맷 채택 근거

| 항목 | SMPL | 커스텀 glTF | VRM 아바타 |
|------|------|-----------|-----------|
| 라이선스 | 학술/상업 별도 라이선스 | 자체 제작 (제한 없음) | MIT (three-vrm) |
| 본 구조 | 자체 정의 | 커스텀 | VRMHumanoid (표준화) |
| Kalidokit 호환 | 별도 매핑 필요 | 별도 매핑 필요 | **네이티브 호환** |
| 생태계 | 학술 위주 | - | pixiv 유지보수, VTuber 생태계 |
| 런타임 비용 | WASM shape blending | glTF 로드 | glTF 확장 로드 |
| 웹 호환 | 별도 WASM 포팅 필요 | glTF 표준 | glTF 확장 (three-vrm) |

**결론**: VRM 포맷은 Kalidokit과 네이티브 호환되는 본 구조(VRMHumanoid)를 제공하며,
three-vrm 라이브러리를 통해 Three.js/R3F에서 즉시 사용 가능하다.
VRM의 표준화된 본 네이밍은 별도 매핑 테이블 없이 Kalidokit 출력을 직접 적용할 수 있어
개발 비용을 크게 절감한다.

### 4.2 프리셋 구성

| 프리셋 ID | 성별 | 사이즈 | 어깨폭(cm) | 허리(cm) | 힙(cm) | 키(cm) |
|----------|------|--------|-----------|---------|--------|--------|
| M-S | 남성 | S | 42 | 72 | 90 | 170 |
| M-M | 남성 | M | 44 | 78 | 94 | 175 |
| M-L | 남성 | L | 46 | 84 | 98 | 178 |
| M-XL | 남성 | XL | 48 | 90 | 102 | 180 |
| F-S | 여성 | S | 38 | 64 | 88 | 158 |
| F-M | 여성 | M | 40 | 68 | 92 | 163 |
| F-L | 여성 | L | 42 | 74 | 96 | 165 |
| F-XL | 여성 | XL | 44 | 80 | 100 | 168 |

### 4.3 체형 추정 알고리즘

MediaPipe 키포인트로부터 사용자 체형을 추정하여 가장 가까운 프리셋을 선택한다.

```typescript
interface BodyEstimation {
  shoulderWidth: number;  // 어깨폭 (키포인트 11-12 거리, 미터)
  waistWidth: number;     // 허리폭 (키포인트 23-24 거리 × 보정계수)
  hipWidth: number;       // 힙폭 (키포인트 23-24 거리, 미터)
  height: number;         // 신장 추정 (키포인트 0-27/28 거리, 미터)
}

function estimateBody(worldLandmarks: WorldLandmark[]): BodyEstimation {
  const shoulderWidth = distance3D(
    worldLandmarks[11], worldLandmarks[12]
  );
  const hipWidth = distance3D(
    worldLandmarks[23], worldLandmarks[24]
  );
  // 허리는 어깨와 힙 사이를 보간하여 추정
  const waistWidth = hipWidth * 0.85;
  // 키는 머리 꼭대기~발목 거리 × 보정계수
  const height = distance3D(
    worldLandmarks[0], midpoint(worldLandmarks[27], worldLandmarks[28])
  ) * 1.1;  // 머리 위 여유 보정

  return { shoulderWidth, waistWidth, hipWidth, height };
}
```

### 4.4 프리셋 선택 + 미세 조정

```typescript
function selectPreset(estimation: BodyEstimation, gender: 'male' | 'female'): PresetResult {
  // 1. 성별 필터링
  const candidates = presets.filter(p => p.gender === gender);

  // 2. 유클리드 거리로 가장 가까운 프리셋 선택
  const closest = candidates.reduce((best, preset) => {
    const dist = Math.sqrt(
      (estimation.shoulderWidth - preset.shoulderWidth) ** 2 +
      (estimation.waistWidth - preset.waistWidth) ** 2 +
      (estimation.hipWidth - preset.hipWidth) ** 2
    );
    return dist < best.dist ? { preset, dist } : best;
  }, { preset: candidates[0], dist: Infinity });

  // 3. 구간별 스케일 미세 조정
  const scaleAdjustment = {
    shoulder: estimation.shoulderWidth / closest.preset.shoulderWidth,
    torso: estimation.waistWidth / closest.preset.waistWidth,
    hip: estimation.hipWidth / closest.preset.hipWidth,
  };

  return {
    presetId: closest.preset.id,
    scaleAdjustment,
  };
}
```

---

## 5. 최적화 전략

### 5.1 트래킹 루프 최적화

```
┌─────────────────────────────────────────────────────────────┐
│                requestAnimationFrame 루프                    │
│                                                             │
│  [프레임 캡처] ──▶ [MediaPipe 추론] ──▶ [스무딩] ──▶ [본 업데이트] │
│       ↑                                                     │
│       │                                                     │
│       └─────── 60fps 타겟 (16.67ms 프레임 버짓) ───────────┘ │
└─────────────────────────────────────────────────────────────┘
```

**프레임 버짓 분배**:

| 단계 | 타겟 시간 | 비고 |
|------|----------|------|
| 카메라 프레임 캡처 | < 1ms | drawImage로 canvas에 복사 |
| MediaPipe 추론 | < 12ms | GPU delegate 사용 시 |
| 스무딩 필터 | < 0.5ms | 단순 EMA 연산 |
| Kalidokit 매핑 | < 0.5ms | 벡터/쿼터니언 연산 |
| 본 업데이트 + 렌더 | < 3ms | Three.js 씬 그래프 갱신 |
| **총계** | **< 17ms** | **60fps 달성** |

### 5.2 EMA 스무딩 필터

키포인트 좌표의 프레임간 떨림(지터)을 제거하기 위해 지수 이동 평균 필터를 적용한다.

```typescript
class EMAFilter {
  private alpha: number;
  private previous: NormalizedLandmark[] | null = null;

  constructor(alpha: number = 0.7) {
    // alpha가 높을수록 현재 값에 가중, 낮을수록 부드러움
    this.alpha = alpha;
  }

  apply(current: NormalizedLandmark[]): NormalizedLandmark[] {
    if (!this.previous) {
      this.previous = current;
      return current;
    }

    const smoothed = current.map((landmark, i) => {
      const prev = this.previous![i];

      // visibility가 낮은 키포인트는 이전 값 유지
      if (landmark.visibility < 0.5) {
        return prev;
      }

      return {
        x: this.alpha * landmark.x + (1 - this.alpha) * prev.x,
        y: this.alpha * landmark.y + (1 - this.alpha) * prev.y,
        z: this.alpha * landmark.z + (1 - this.alpha) * prev.z,
        visibility: landmark.visibility,
        presence: landmark.presence,
      };
    });

    this.previous = smoothed;
    return smoothed;
  }
}
```

### 5.3 오클루전 처리

키포인트가 가려졌을 때(visibility 낮음) 처리 전략:

```typescript
function handleOcclusion(
  current: NormalizedLandmark,
  previous: NormalizedLandmark,
  threshold: number = 0.5
): NormalizedLandmark {
  if (current.visibility >= threshold) {
    // 정상: 현재 값 사용
    return current;
  }

  if (current.visibility >= 0.3) {
    // 부분 오클루전: 이전 값과 블렌딩
    const blend = current.visibility / threshold;
    return {
      x: blend * current.x + (1 - blend) * previous.x,
      y: blend * current.y + (1 - blend) * previous.y,
      z: blend * current.z + (1 - blend) * previous.z,
      visibility: current.visibility,
      presence: current.presence,
    };
  }

  // 완전 오클루전: 이전 값 유지
  return { ...previous, visibility: current.visibility, presence: current.presence };
}
```

### 5.4 모바일 폴백

```typescript
class AdaptiveTracker {
  private currentModel: 'heavy' | 'full' | 'lite' = 'heavy';
  private fpsHistory: number[] = [];
  private readonly DOWNGRADE_THRESHOLD = 25;  // fps
  private readonly DOWNGRADE_DURATION = 3000; // ms (3초)

  checkPerformance(fps: number): void {
    this.fpsHistory.push(fps);

    // 최근 3초간 평균 FPS 계산
    const recentFps = this.fpsHistory.slice(-Math.ceil(this.DOWNGRADE_DURATION / 16.67));
    const avgFps = recentFps.reduce((a, b) => a + b, 0) / recentFps.length;

    if (avgFps < this.DOWNGRADE_THRESHOLD) {
      this.downgradeModel();
    }
  }

  private downgradeModel(): void {
    if (this.currentModel === 'heavy') {
      this.currentModel = 'full';
      this.reinitialize('full');
    } else if (this.currentModel === 'full') {
      this.currentModel = 'lite';
      this.reinitialize('lite');
    }
    // lite에서는 더 이상 다운그레이드 불가
  }

  private reinitialize(model: string): void {
    // MediaPipe 모델 재로드
    // 사용자에게 "품질 최적화 중..." 알림 표시
  }
}
```

---

## 6. 좌표계 변환

### 6.1 좌표계 정의

```
MediaPipe NDC 좌표계:          Three.js 월드 좌표계:
                                       +Y (위)
  (0,0)────────(1,0)                    │
    │              │                    │
    │   이미지     │            ────────┼────────▶ +X (오른쪽)
    │              │                   ╱│
  (0,1)────────(1,1)                  ╱ │
                                    +Z  │
  x: 0→1 (왼→오)                (카메라 쪽)
  y: 0→1 (위→아래)
  z: 깊이 (카메라 기준)
```

### 6.2 NDC → Three.js 변환

```typescript
function ndcToThreeJS(
  landmark: NormalizedLandmark,
  canvasWidth: number,
  canvasHeight: number
): THREE.Vector3 {
  // MediaPipe NDC → Three.js 좌표 변환
  // x: [0, 1] → [-aspect/2, aspect/2] (좌우 반전 = 미러링)
  // y: [0, 1] → [0.5, -0.5] (상하 반전)
  // z: 상대 깊이 → Three.js z좌표

  const aspect = canvasWidth / canvasHeight;

  return new THREE.Vector3(
    -(landmark.x - 0.5) * aspect,  // 미러링: x 반전
    -(landmark.y - 0.5),           // y축 반전
    -landmark.z * 0.5              // 깊이 스케일 조정
  );
}
```

### 6.3 월드 좌표 활용

```typescript
function worldToThreeJS(worldLandmark: WorldLandmark): THREE.Vector3 {
  // MediaPipe 월드 좌표는 힙 중심 원점, 미터 단위
  // Three.js 좌표계와 축 방향 매핑:
  //   MediaPipe x (왼→오) → Three.js x (반전, 미러링)
  //   MediaPipe y (위→아래) → Three.js y (반전)
  //   MediaPipe z (카메라→사용자) → Three.js z (반전)

  return new THREE.Vector3(
    -worldLandmark.x,   // 미러링
    -worldLandmark.y,   // y축 반전
    -worldLandmark.z    // z축 반전
  );
}
```

### 6.4 카메라 미러링 처리

가상 시착은 "거울" 경험이므로, 좌우 반전(미러링)을 적용한다.

```typescript
// 방법 1: 카메라 피드 CSS 미러링
videoElement.style.transform = 'scaleX(-1)';

// 방법 2: Three.js 씬 x축 반전
scene.scale.x = -1;

// 방법 3: 좌표 변환 시 x 부호 반전 (위 함수에서 이미 적용)

// 주의: 미러링은 한 곳에서만 적용해야 한다.
// 권장: 좌표 변환 단계에서 x 반전 (방법 3)
```

### 6.5 깊이(z) 보정

MediaPipe의 z 좌표는 절대 깊이가 아닌 상대 깊이이므로 보정이 필요하다.

```typescript
class DepthCalibrator {
  private referenceHipDepth: number = 0;
  private calibrated: boolean = false;

  // 초기 캘리브레이션: 사용자가 정면을 바라볼 때 힙 깊이를 기준으로 설정
  calibrate(worldLandmarks: WorldLandmark[]): void {
    const leftHip = worldLandmarks[23];
    const rightHip = worldLandmarks[24];
    this.referenceHipDepth = (leftHip.z + rightHip.z) / 2;
    this.calibrated = true;
  }

  // 프레임별 깊이 보정
  correctDepth(worldLandmarks: WorldLandmark[]): WorldLandmark[] {
    if (!this.calibrated) return worldLandmarks;

    const currentHipDepth = (worldLandmarks[23].z + worldLandmarks[24].z) / 2;
    const depthOffset = currentHipDepth - this.referenceHipDepth;

    return worldLandmarks.map(lm => ({
      ...lm,
      z: lm.z - depthOffset,  // 힙 기준 상대 깊이로 정규화
    }));
  }
}
```

---

## 7. Three.js 본 리깅 통합 (VRM)

### 7.1 VRM 본 구조 (VRMHumanoid)

VRM 포맷은 VRMHumanoid 인터페이스를 통해 표준화된 본 구조를 제공한다.
Kalidokit의 출력 본 이름과 VRM의 humanoid bone 이름이 직접 매핑된다.

```
hips (루트)
├── spine
│   ├── chest
│   │   └── upperChest
│   │       ├── neck
│   │       │   └── head
│   │       ├── leftShoulder
│   │       │   └── leftUpperArm
│   │       │       └── leftLowerArm
│   │       │           └── leftHand
│   │       └── rightShoulder
│   │           └── rightUpperArm
│   │               └── rightLowerArm
│   │                   └── rightHand
├── leftUpperLeg
│   └── leftLowerLeg
│       └── leftFoot
│           └── leftToes
└── rightUpperLeg
    └── rightLowerLeg
        └── rightFoot
            └── rightToes
```

### 7.2 VRM 모델 로드 및 본 업데이트

```typescript
import { VRMLoaderPlugin, VRMHumanBoneName } from '@pixiv/three-vrm';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';

// VRM 모델 로드
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

const gltf = await loader.loadAsync('/models/avatar.vrm');
const vrm = gltf.userData.vrm;

// VRMHumanoid API를 통한 본 업데이트
function updateVRMBones(
  vrm: VRM,
  poseRig: PoseRigResult
): void {
  const humanoid = vrm.humanoid;

  // Kalidokit 본 이름 → VRM 본 이름 매핑
  const boneMap: Record<string, VRMHumanBoneName> = {
    Hips: VRMHumanBoneName.Hips,
    Spine: VRMHumanBoneName.Spine,
    Chest: VRMHumanBoneName.Chest,
    Neck: VRMHumanBoneName.Neck,
    Head: VRMHumanBoneName.Head,
    LeftUpperArm: VRMHumanBoneName.LeftUpperArm,
    LeftLowerArm: VRMHumanBoneName.LeftLowerArm,
    LeftHand: VRMHumanBoneName.LeftHand,
    RightUpperArm: VRMHumanBoneName.RightUpperArm,
    RightLowerArm: VRMHumanBoneName.RightLowerArm,
    RightHand: VRMHumanBoneName.RightHand,
    LeftUpperLeg: VRMHumanBoneName.LeftUpperLeg,
    LeftLowerLeg: VRMHumanBoneName.LeftLowerLeg,
    LeftFoot: VRMHumanBoneName.LeftFoot,
    RightUpperLeg: VRMHumanBoneName.RightUpperLeg,
    RightLowerLeg: VRMHumanBoneName.RightLowerLeg,
    RightFoot: VRMHumanBoneName.RightFoot,
  };

  for (const [kalidoName, vrmBoneName] of Object.entries(boneMap)) {
    const rigData = poseRig[kalidoName as keyof PoseRigResult];
    if (!rigData) continue;

    const boneNode = humanoid.getNormalizedBoneNode(vrmBoneName);
    if (!boneNode) continue;

    // 회전 적용
    if ('rotation' in rigData) {
      const { x, y, z } = rigData.rotation;
      boneNode.rotation.set(x, y, z);
    }

    // 위치 적용 (Hips 루트 본만)
    if ('position' in rigData && vrmBoneName === VRMHumanBoneName.Hips) {
      const { x, y, z } = rigData.position;
      boneNode.position.set(x, y, z);
    }
  }

  // VRM 내부 상태 갱신 (SpringBone 등)
  vrm.update(deltaTime);
}
```

### 7.3 기존 방식 (일반 SkinnedMesh)

VRM을 사용하지 않는 일반 glTF 모델의 경우 기존 Three.js Skeleton API를 사용한다.

```typescript
function updateSkeletonBones(
  skeleton: THREE.Skeleton,
  poseRig: PoseRigResult
): void {
  const bones = skeleton.bones;

  for (const bone of bones) {
    const rigData = poseRig[bone.name as keyof PoseRigResult];
    if (!rigData) continue;

    // 회전 적용
    if ('rotation' in rigData) {
      const { x, y, z } = rigData.rotation;
      bone.rotation.set(x, y, z);
    }

    // 위치 적용 (Hips 루트 본만)
    if ('position' in rigData && bone.name === 'Hips') {
      const { x, y, z } = rigData.position;
      bone.position.set(x, y, z);
    }
  }
}
```

---

## 8. 에러 처리 및 복구

| 상황 | 감지 방법 | 복구 전략 |
|------|----------|----------|
| 카메라 권한 거부 | getUserMedia 에러 | 마네킹 뷰 폴백 + 권한 안내 |
| MediaPipe 모델 로드 실패 | createFromOptions 에러 | CDN 재시도 (최대 3회) → 에러 메시지 |
| 포즈 감지 실패 (사람 없음) | landmarks.length === 0 | 마지막 유효 포즈 유지, 3초 후 초기 포즈 |
| FPS 급락 (< 15fps) | 프레임 시간 측정 | 모델 다운그레이드 → 해상도 축소 |
| WebGL 컨텍스트 손실 | webglcontextlost 이벤트 | 씬 재초기화 |

---

## 부록 A: 성능 벤치마크 타겟

| 디바이스 분류 | 예시 | 트래킹 모델 | 타겟 FPS |
|-------------|------|-----------|---------|
| 데스크톱 고사양 | RTX 3060+ | Heavy | 60fps |
| 데스크톱 저사양 | Intel UHD | Full | 45fps |
| 모바일 고사양 | Galaxy S24, iPhone 15 | Full | 45fps |
| 모바일 중사양 | Galaxy A54, iPhone 13 | Lite | 30fps |
| 모바일 저사양 | 3년+ 구형 | Lite + 해상도 축소 | 25fps |

---

## 부록 B: 참고 프로젝트

| 프로젝트 | 설명 | 관련 기술 |
|---------|------|----------|
| **Wawa Sensei VTuber Tutorial** | MediaPipe + Kalidokit + three-vrm 풀스택 튜토리얼 | VRM 아바타 바디 트래킹의 가장 가까운 레퍼런스 |
| Kalidokit 공식 데모 | MediaPipe → VRM 본 매핑 데모 | 포즈 매핑 검증 |
| @pixiv/three-vrm 예제 | VRM 모델 로드 + 본 조작 예제 | three-vrm API 사용법 |
