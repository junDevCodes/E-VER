# AR 바디 트래킹 파이프라인 설계 문서

> **문서 버전**: 3.0
> **최종 갱신**: 2026-03-27
> **범위**: MediaPipe Pose Landmarker + Depth Anything V2 → PersonTracker → LightEstimator → PoseMapper → UniRig 52-joint 스켈레톤 구동 (masked-rigged GLB overlay)
> **파이프라인 v2**: 본 문서는 트래킹/정렬(tracking & alignment) 전용으로 한정한다. 신체 측정, 핏 평가, 사이즈 매칭은 범위 밖이다.

---

## 1. 개요

### 1.1 아키텍처 요약

Ever v2의 바디 트래킹 파이프라인은 트래킹/정렬에 집중하며, 3단계로 구성된다.

```
웹캠 (Camera API)
  │
  ├─────────────────────────────┐
  ▼                             ▼
MediaPipe Pose Landmarker     Depth Anything V2
  │  33 키포인트 + 3D 좌표       │  Metric Depth (미터 단위)
  │  + 월드 좌표                 │  ONNX Runtime Web
  │                             │
  ▼                             ▼
1-Euro Filter 적응형 스무딩    Depth Map 처리
  │  속도 적응형 지터 제거,       │  사용자 영역 depth 추출
  │  오클루전 보간
  │                             │
  └──────────────┬──────────────┘
                 │
                 ▼
  PoseMapper 포즈→본 매핑
    │  MediaPipe 33 키포인트 → UniRig 52-joint 쿼터니언 회전값
    │  + 1-Euro 필터 (MediaPipe → UniRig 직접 매핑)
    │
    ▼
  Three.js SkinnedMesh 본 업데이트
    │  UniRig 52-joint 스켈레톤 기반 masked-rigged GLB overlay
    │
    ▼
  R3F 렌더 (카메라 배경 + masked-rigged GLB 3D 오버레이)
```

### 1.2 설계 원칙

- **WebXR 미사용**: WebXR Device API는 AR 세션을 위한 표준이지만, 가상 시착에서는
  카메라 피드 + canvas 오버레이 방식이 더 넓은 호환성과 제어를 제공한다.
- **클라이언트 사이드 처리**: 카메라 영상은 서버로 전송하지 않으며, 모든 추론은
  브라우저 내에서 수행한다 (프라이버시 보장).
- **점진적 강등**: MVP는 Lite 단일 추적을 유지하고, Depth/P1 효과 비활성화와 렌더 품질 저감을 우선 적용한다. Heavy→Lite 폴백은 P1 측정 캡처 전환이 활성화된 경우에만 사용한다.

---

## 2. MediaPipe Pose Landmarker

### 2.1 모델 선택

| 모델 | 키포인트 | 정확도 | 속도 (모바일) | 용도 |
|------|---------|--------|-------------|------|
| Lite | 33 | 보통 | 50-60fps | MVP 상시 추적 기본 |
| Full | 33 | 높음 | 40-50fps | 벤치마크/대체 후보 |
| **Heavy** | 33 | 최고 | 30-40fps | P1 측정 캡처 전용 |

**운영 선택(권장)**:

- MVP: 데스크톱/모바일 모두 Lite 단일 운영
- P1: 상시 추적은 Lite 유지, 측정 캡처 2~3초 구간에서만 Heavy 사용
- Full: 운영 기본 경로가 아니라 벤치마크/대체 후보

**폴백 조건(예시)**: MVP는 모델 다운그레이드 대신 Depth/P1 효과 비활성화와 렌더 품질 저감을 우선 적용한다. P1에서 Heavy 캡처 전환이 활성화된 경우에만 Heavy→Lite 폴백을 사용한다.

**numPoses 성능 영향** (기본값: numPoses=1):

| 설정 | 추론 시간 (Heavy) | 추론 시간 (Full) | 비고 |
|------|------------------|-----------------|------|
| numPoses=1 | 8-12ms | 5-8ms | **기본값** — 비용 최소화 |
| numPoses=3 | 12-18ms | 7-11ms | ~50% 증가 (서브선형 스케일), 필요 시에만 활성화 |

- 60fps (16.67ms) 버짓에서 Heavy+numPoses=3은 단독으로 버짓 초과 가능
- **기본 운영**: numPoses=1, 다중 인원은 IoU 기반 소프트 처리
- MediaPipe 다중 인원 라벨링(ID) 미지원 → Person Lock(Stage 1)으로 보완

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

// 현재 MVP: Lite 모델 사용 (BodyTracker.ts 구현 기준)
// P1: 상시 추적은 Lite 유지, 측정 캡처 시점에만 Heavy 모델로 전환
const poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
  baseOptions: {
    modelAssetPath: 'pose_landmarker_lite.task',  // MVP: Lite, P1: Lite+Heavy 캡처 전환
    delegate: 'GPU',  // WebGL delegate (가능 시)
  },
  runningMode: 'VIDEO',
  numPoses: 1,                        // 기본 1명 — 추론 비용 최소화. 다중 인원은 IoU 기반 소프트 처리 (numPoses>1은 비용 선형 증가)
  minPoseDetectionConfidence: 0.5,    // 감지 신뢰도 임계값
  minPosePresenceConfidence: 0.5,     // 존재 신뢰도 임계값
  minTrackingConfidence: 0.5,         // 트래킹 신뢰도 임계값
  outputSegmentationMasks: true,      // 세그멘테이션 마스크 활성화 — 실루엣 기반 체표면 너비 측정에 필수 (3-Path 측정 Path 1/2)
});
```

### 2.5 추론 루프

```typescript
function trackFrame(videoElement: HTMLVideoElement, timestamp: number): void {
  const result = poseLandmarker.detectForVideo(videoElement, timestamp);

  if (result.landmarks.length > 0) {
    // PersonTracker: 다중 감지 결과에서 기준 사용자 선택
    const primaryIdx = personTracker.selectPrimary(result.landmarks, result.worldLandmarks);
    const landmarks = result.landmarks[primaryIdx];       // Normalized (33개)
    const worldLandmarks = result.worldLandmarks[primaryIdx]; // World (33개)
    const segmentationMask = result.segmentationMasks?.[primaryIdx]; // 실루엣 마스크 (체표면 너비 측정용)

    // LightEstimator: 조명 방향 추정 (1Hz)
    lightEstimator.maybeUpdate(videoElement, timestamp);

    // 스무딩 필터 적용
    const smoothed = smoothingFilter.apply(landmarks, worldLandmarks);

    // 실루엣 너비 추출 (PersonTracker — arm clipping 적용)
    const silhouetteWidths = segmentationMask
      ? personTracker.extractSilhouetteWidths(segmentationMask, smoothed)
      : null;

    // 포즈→본 매핑 (PoseMapper)
    const boneRotations = mapPoseToBones(smoothed);

    // Three.js 본 업데이트
    updateSkeletonBones(boneRotations);
  } else {
    personTracker.handleLost(timestamp);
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

## 2b. Depth Anything V2 Metric Depth 통합

### 2b.1 모델 개요

Depth Anything V2 Metric Depth는 단안 카메라 영상에서 각 픽셀의 거리(미터) **추정치**를 출력한다.
절대 스케일을 목표로 하지만, 디바이스/렌즈/조명/배경에 따라 오차가 커질 수 있으므로 **캘리브레이션 + 품질 게이트 + 폴백**을 전제로 통합한다.

| 항목 | 값 |
|------|-----|
| 모델 | Depth Anything V2 Metric Depth (Small) |
| 입력 | RGB 이미지 (384×384 FP16 기본, 518×518 옵션) |
| 출력 | depth map (float32, H×W, 미터 단위) |
| 런타임 | ONNX Runtime Web (WebGL/WebGPU backend) |
| 모델 크기 | ~25MB (ONNX FP16 Small 기준) |
| 추론 시간 (데스크톱) | WebGPU < 40ms / WebGL < 100ms *(384×384 FP16 기준)* |
| 추론 시간 (모바일) | WebGL < 200ms *(384×384 FP16 기준, 저주기 실행)* |
| 유효 거리 범위 | 0.5 ~ 4.0m |

### 2b.2 모델 로딩 및 초기화

```typescript
import * as ort from 'onnxruntime-web';

class DepthSensor {
  private session: ort.InferenceSession | null = null;
  private readonly MODEL_INPUT_SIZE = 384;

  async initialize(modelPath: string): Promise<void> {
    // WebGPU 우선, WebGL 폴백
    const executionProviders = navigator.gpu
      ? ['webgpu', 'webgl']
      : ['webgl'];

    this.session = await ort.InferenceSession.create(modelPath, {
      executionProviders,
      graphOptimizationLevel: 'all',
    });
  }

  // 모델 상태 확인
  get isReady(): boolean {
    return this.session !== null;
  }
}
```

### 2b.3 추론 루프

```typescript
async inferDepth(videoFrame: HTMLVideoElement): Promise<Float32Array> {
  if (!this.session) throw new Error('Depth 모델 미초기화');

  // 1. 비디오 프레임 → 384×384 리사이즈 (기본값, 518은 옵션)
  const canvas = new OffscreenCanvas(this.MODEL_INPUT_SIZE, this.MODEL_INPUT_SIZE);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(videoFrame, 0, 0, this.MODEL_INPUT_SIZE, this.MODEL_INPUT_SIZE);

  // 2. 이미지 데이터 → ONNX 텐서 (CHW, float32, 정규화)
  const imageData = ctx.getImageData(0, 0, this.MODEL_INPUT_SIZE, this.MODEL_INPUT_SIZE);
  const inputTensor = this.preprocessImage(imageData);

  // 3. 추론
  const feeds = { image: inputTensor };
  const results = await this.session.run(feeds);

  // 4. depth map 반환 (float32, 미터 단위)
  return results.depth.data as Float32Array;
}
```

### 2b.4 카메라-사용자 거리 추출

```typescript
function extractUserDistance(
  depthMap: Float32Array,
  depthWidth: number,
  depthHeight: number,
  landmarks: NormalizedLandmark[]
): number {
  // 핵심 키포인트(어깨, 힙)의 depth 값을 샘플링
  const keyIndices = [11, 12, 23, 24]; // 좌우 어깨, 좌우 힙
  const depths: number[] = [];

  for (const idx of keyIndices) {
    const lm = landmarks[idx];
    if (lm.visibility < 0.5) continue;

    // NDC 좌표 → depth map 픽셀 좌표
    const px = Math.round(lm.x * depthWidth);
    const py = Math.round(lm.y * depthHeight);

    // 3×3 영역 평균 (노이즈 완화)
    const depth = sampleDepthArea(depthMap, depthWidth, depthHeight, px, py, 3);
    if (depth > 0.5 && depth < 4.0) {
      depths.push(depth);
    }
  }

  // 중앙값 기반 거리 산출 (아웃라이어 제거)
  depths.sort((a, b) => a - b);
  return depths[Math.floor(depths.length / 2)] ?? 0;
}
```

### 2b.5 사용자 감지 (Depth 기반)

depth map을 분석하여 0.5~4m 범위 내 사용자 존재를 자동 감지한다.

```typescript
interface UserDetectionResult {
  detected: boolean;      // 사용자 감지 여부
  distance: number;       // 카메라-사용자 거리 (m)
  message: string;        // 사용자 안내 메시지
}

function detectUser(
  depthMap: Float32Array,
  depthWidth: number,
  depthHeight: number
): UserDetectionResult {
  // 화면 중앙 영역 (40~60%)의 depth 분석
  const centerDepths: number[] = [];
  const startX = Math.floor(depthWidth * 0.3);
  const endX = Math.floor(depthWidth * 0.7);
  const startY = Math.floor(depthHeight * 0.2);
  const endY = Math.floor(depthHeight * 0.8);

  for (let y = startY; y < endY; y += 4) {
    for (let x = startX; x < endX; x += 4) {
      const d = depthMap[y * depthWidth + x];
      if (d > 0.3 && d < 5.0) centerDepths.push(d);
    }
  }

  if (centerDepths.length === 0) {
    return { detected: false, distance: 0, message: '카메라 앞에 서 주세요' };
  }

  centerDepths.sort((a, b) => a - b);
  const medianDepth = centerDepths[Math.floor(centerDepths.length / 2)];

  if (medianDepth < 0.5) {
    return { detected: false, distance: medianDepth, message: '카메라에서 조금 멀어져 주세요' };
  }
  if (medianDepth > 4.0) {
    return { detected: false, distance: medianDepth, message: '카메라에 가까이 와 주세요' };
  }

  return { detected: true, distance: medianDepth, message: '' };
}
```

### 2b.6 MediaPipe와 저주기 Depth 결합

Pose는 30~60Hz로 처리하고, Depth는 1~5Hz 저주기로 처리하여 전체 프레임 지연/발열을 억제한다.

```typescript
type FrameResult = {
  poseResult: PoseLandmarkerResult;
  depthMap?: Float32Array; // 최신 depth (있을 때만)
};

// ⚠️ GPU 경합 주의: WebGL 백엔드에서 MediaPipe Pose와 Depth Anything V2가
// 동일 GPU 리소스를 공유하면 프레임 드롭이 발생할 수 있다.
// 완화 전략:
// 1. Depth 추론을 저주기(1~5Hz)로 제한하여 Pose와 시간적으로 분리
// 2. Depth를 CPU(WASM) 백엔드로 실행 (정확도 유지, 지연 증가)
// 3. requestIdleCallback으로 Depth 추론을 유휴 시간에 스케줄링
// [P2 구현 예정] DepthSensor.ts, DepthScheduler 현재 미구현
// MVP에서는 depth 없이 standard/estimate 등급만 도달 가능
class DepthScheduler {
  private lastDepthAt = 0;
  private latestDepth: Float32Array | undefined;

  constructor(private readonly intervalMs: number) {}

  async maybeUpdate(videoElement: HTMLVideoElement, depthSensor: DepthSensor): Promise<void> {
    const now = performance.now();
    if (now - this.lastDepthAt < this.intervalMs) return;
    this.lastDepthAt = now;

    try {
      this.latestDepth = await depthSensor.inferDepth(videoElement);
    } catch {
      // Depth 실패 시 최신값 유지(또는 undefined로 리셋) + 품질 게이트에서 자동 비활성화
    }
  }

  getLatest(): Float32Array | undefined {
    // Stale 판정: 마지막 depth 갱신이 3초 이상 경과하면 undefined 반환
    // → 오래된 depth 데이터로 premium 등급 부여 방지
    if (this.latestDepth && performance.now() - this.lastDepthAt > 3000) {
      return undefined; // stale → standard/estimate로 자동 다운그레이드
    }
    return this.latestDepth;
  }
}

async function processFrame(
  videoElement: HTMLVideoElement,
  timestamp: number,
  poseLandmarker: PoseLandmarker,
  depthScheduler: DepthScheduler,
  depthSensor: DepthSensor
): Promise<FrameResult> {
  const poseResult = poseLandmarker.detectForVideo(videoElement, timestamp);
  void depthScheduler.maybeUpdate(videoElement, depthSensor);
  return { poseResult, depthMap: depthScheduler.getLatest() };
}
```

---

## 2c. 다중 인원 대응 (Person Continuity)

### 2c.1 문제 정의

단일 포즈 감지(`numPoses: 1`)는 프레임마다 감지 대상이 임의로 전환될 수 있으며, 다수 인원이 화면에 있을 때 측정값이 급변한다. 안정적인 시착 경험을 위해 "기준 사용자"를 프레임 간 연속 추적하는 Person Continuity 파이프라인이 필요하다.

### 2c.2 3단계 파이프라인

```
Stage 1: Primary Person Lock ★필수
  ├─ 최초 감지 시 "기준 사용자" 등록
  │   └─ 기준: 화면 중앙 최근접 + 최대 바운딩 박스
  ├─ 프레임마다 IoU 기반 연속성 추적 (IoU > 0.5 → 동일 인물)
  │   └─ 기존 YOLO 백엔드 selectLockedRoiCandidate의 IoU 후보 선택 로직만 재활용
  ├─ 대상 소실: 1.5초간 마지막 유효 포즈 유지 → "사용자를 찾고 있습니다" UI
  └─ 새 인물 감지: 기존 대상과 IoU 비교 → 불일치 시 무시

Stage 2: Multi-Person Awareness ★P0 설계 / 구현 예정
  ├─ 기본 numPoses=1로 운영 (추론 비용 최소화)
  │   └─ numPoses>1은 추론 비용 선형 증가 → 필요 시에만 활성화
  ├─ 다중 인원 감지는 IoU 기반 소프트 처리
  │   └─ 유사도: 바운딩 박스 IoU + 어깨 너비 비율 + 추정 신장 비율
  ├─ 기준 사용자 외 감지 시 UI 경고: "다른 사람이 화면에 보입니다"
  ├─ 군중 감지 시: 측정 일시 중단 + "1명만 화면에 서 주세요"
  └─ 성능 모니터링: MVP는 모델 전환보다 렌더/효과 저감을 우선 적용

Stage 3: Re-Identification ★P1 구현 목표
  ├─ 체형 특징 벡터 저장 (프라이버시 준수 — 얼굴 인식 사용 금지)
  │   ├─ 어깨 너비 / 힙 너비 비율
  │   ├─ 추정 신장 (cm)
  │   ├─ 팔 길이 / 다리 길이 비율
  │   └─ 의류 색상 히스토그램 (상반신 ROI의 HSV 히스토그램 상위 3색)
  ├─ 대상 소실 후 재등장 시:
  │   ├─ 특징 벡터 유클리드 거리 < 임계값 → 동일 인물 판정
  │   ├─ 재식별 성공 시 기존 측정 상태 복원 (temporal window 유지)
  │   └─ 재식별 실패 시 새 사용자로 초기화
  └─ 특징 벡터는 세션 내 메모리에만 유지 (서버 전송/저장 금지). 얼굴 기하/임베딩 기반 식별은 P2 이후 정책 확정 시 별도 검토
```

### 2c.3 구현 파일 및 재활용 자산

> **역할 분리**: PersonTracker는 현재 **실루엣 추출 전용**으로 구현 완료. Person Lock(IoU 연속 추적)은 별도 모듈(`PersonLock.ts`)로 분리하거나 PersonTracker에 통합 예정.

| 파일 | 역할 | 현 구현 상태 | 재활용 자산 |
|------|------|------------|-----------|
| `src/ar/PersonTracker.ts` | 실루엣 너비 추출 + 팔 클리핑 | **✅ 구현 완료** | PersonTracker.ts 325행 |
| `src/ar/PersonLock.ts` (계획) | Stage 1-3 Person Continuity (IoU Lock + Multi-Person + ReID) | **❌ 미구현** | app.js:1032-1050 `selectLockedRoiCandidate` → **미포팅** |
| `src/ar/BodyTracker.ts` | PersonTracker/PersonLock 출력 → 포즈 파이프라인 연결 | ✅ 구현 (PersonLock 미연동) | - |

### 2c.4 PersonTracker 인터페이스

#### 현재 구현 (PersonTracker — 실루엣 추출 전용)

```typescript
// 실제 구현된 인터페이스 (PersonTracker.ts)
interface PersonTracker {
  extractSilhouette(
    maskData: Uint8Array,
    maskW: number,
    maskH: number,
    landmarks: NormalizedLandmark[],
    videoWidth: number
  ): SilhouetteWidths | null;
  setArmClipping(enabled: boolean): void;
  dispose(): void;
}
```

#### 목표 설계 (PersonLock — IoU 연속 추적, 미구현)

```typescript
interface PersonLockState {
  locked: boolean;               // 기준 사용자 잠금 여부
  primaryIndex: number;          // 현재 프레임에서 선택된 포즈 인덱스
  personsDetected: number;       // 감지된 인원 수
  reidentified: boolean;         // 재식별 성공 여부
  lostSince: number | null;      // 대상 소실 시각 (ms, null=감지 중)
}

interface PersonLock {
  selectPrimary(
    landmarks: NormalizedLandmark[][],
    worldLandmarks: WorldLandmark[][]
  ): number;
  handleLost(timestamp: number): void;
  getState(): PersonLockState;
}
```

> **SRS 용어 대응**: SRS의 4-Tier(Tier 0~3) ReID 전략은 본 문서의 3-Stage와 대응한다. Tier 0(IoU 기본) ≈ Stage 1, Tier 1(HSV 히스토그램) ≈ Stage 3 일부, Tier 2-3(Face/ArcFace) ≈ P2 이후.

---

## 2d. 조명 분석 (Illumination Estimation)

### 2d.1 문제 정의

현재 Luma 평균값(60-200 범위)만 측정하여 조명 **방향** 정보가 없다. 이로 인해:
- 3D 렌더링 조명이 카메라 환경과 불일치 → AR 부자연스러움
- 역광 감지 없음 → 실루엣/포즈 정확도 하락 미경고
- 그림자 방향 불일치 → 의류 합성 이질감

### 2d.2 Tier 계층 설계

```
Tier 0: 고정 조명 (미구현 — 우선 구현 대상)
  └─ SRS FR-002-11 P0: AmbientLight(0.6) + DirectionalLight(0.4, 상단 45°) 고정값
  └─ LightEstimator.ts 현재 throw Error 셸 상태 → 고정값 반환으로 우선 구현 가능
  └─ (기존 Luma Gate 로직은 app.js:901-965에서 미포팅)

Tier 1: 역광 + 방향성 감지 ★P1
  ├─ 역광 감지:
  │   ├─ 얼굴 영역 ROI (nose 키포인트 중심 ±50px) 평균 luma
  │   ├─ 배경 영역 (프레임 상단 20%) 평균 luma
  │   ├─ 비율 < 0.4 → backlit=true → "조명을 앞에서 비춰 주세요"
  │   └─ 역광 시 측정 confidence_score 0.85× 감쇠
  │
  ├─ 조명 방향 추정:
  │   ├─ 프레임을 3×3 그리드로 분할 (9영역)
  │   ├─ 각 영역 luma 가중 평균 → dominant light direction 벡터
  │   │   └─ direction = Σ(luma_i × position_vector_i) / Σ(luma_i)
  │   ├─ 출력: dominantDirection [x, y, z] 정규화 벡터
  │   └─ 갱신 주기: 1Hz (조명은 급변하지 않음)
  │
  └─ Three.js 연동:
      ├─ DirectionalLight.position = dominantDirection × 10
      ├─ AmbientLight.intensity = lumaMean / 128 (정규화)
      └─ directionConfidence < 0.3 → 기본 오버헤드 조명 유지

Tier 2: SH 기반 환경 조명 ★P2
  ├─ 피부 영역(얼굴/팔) 밝기 그라디언트에서 SH L1 (4계수) 근사
  ├─ Three.js LightProbe (SH 계수 직접 입력 API 지원)
  │   └─ `new THREE.LightProbe(sh)` → 씬 전체에 환경 조명 적용
  └─ 갱신 주기: 0.5Hz

Tier 3: 색온도 매칭 ★P2
  ├─ 카메라 피드 중앙 영역 평균 RGB → CIE xy → CCT (McCamy 근사)
  │   └─ CCT = 449n³ + 3525n² + 6823.3n + 5520.33
  │   └─ n = (x - 0.3320) / (y - 0.1858)
  ├─ Three.js light.color = colorTemperatureToRGB(CCT)
  │   └─ 2700K(백열등 따뜻) → 4000K(형광등 중립) → 6500K(자연광 시원)
  └─ 갱신 주기: 0.2Hz (색온도는 거의 안 바뀜)
```

### 2d.3 Tier 1 비용 분석

| 연산 | 비용 | 비고 |
|------|------|------|
| 역광 감지 (얼굴 ROI luma vs 배경 luma) | < 0.1ms | 기존 luma 계산에 ROI 분리만 추가 |
| 3×3 그리드 방향 추정 | < 0.2ms | 256×144 다운샘플 기준 |
| 합계 | **< 0.3ms** | 1Hz 실행 시 프레임 버짓 영향 미미 |

### 2d.4 LightEstimator 인터페이스

```typescript
interface LightEstimation {
  backlit: boolean;                          // 역광 여부
  dominantDirection: [number, number, number]; // 정규화된 조명 방향 벡터
  directionConfidence: number;               // 방향 추정 신뢰도 (0~1)
  lumaMean: number;                          // 전체 평균 밝기
  colorTemperatureK?: number;                // 색온도 (Tier 3, K 단위)
}

interface LightEstimator {
  maybeUpdate(videoElement: HTMLVideoElement, timestamp: number): void;
  getEstimation(): LightEstimation;
}
```

### 2d.5 구현 파일 및 재활용 자산

| 파일 | 역할 | 재활용 자산 |
|------|------|-----------|
| `src/ar/LightEstimator.ts` | Tier 0-3 조명 분석 — **현재 `throw Error` 셸, 전체 미구현** | app.js:901-965 Luma/Blur 측정 로직 → **미포팅** |
| `src/scene/LightingSetup.tsx` | LightEstimator 출력 → Three.js 조명 업데이트 | - |

---

## 3. PoseMapper 포즈 매핑 (Kalidokit 대체)

### 3.1 매핑 개요

- MediaPipe Pose Landmarker v2 (`@mediapipe/tasks-vision`) 33 키포인트 → UniRig 52-joint 쿼터니언 직접 매핑
- 핵심 매핑: root(23+24 중점), spine 계열, l/r_shoulder, l/r_elbow, l/r_wrist, l/r_hip, l/r_knee, head
- UniRig 52-joint 스켈레톤: Colab 파이프라인에서 자동 리깅된 masked-rigged GLB에 포함
- @pixiv/three-vrm 미사용

> **구현 파일**: `src/ar/PoseMapper.ts`, `src/lib/kalidokit/index.ts` (Tier B 솔버)

### 3.2 상반신 본 매핑

> **MVP 13본 + P1/P2 확장 5본 = 총 18본**. 아래 테이블에서 *(P1)*, *(P2)* 표기가 없는 본은 MVP 구현 완료.

| 본 이름 | 입력 키포인트 | 출력 | 설명 | 단계 |
|---------|-------------|------|------|------|
| Spine | 11, 12, 23, 24 | pitch, roll | 몸통 전후/좌우 기울기 | MVP ✅ |
| Chest | 11, 12 | pitch, roll, yaw | 가슴 회전 | MVP ✅ |
| UpperChest | 11, 12 (shoulder elevation 차분) | pitch, roll | chest↔neck 사이 상부 몸통, 재킷/코트 레이어링 | **P1** |
| Neck | 0, 11, 12 | pitch, yaw, roll | 목 회전 | MVP ✅ |
| Head | 0, 1~10 | pitch, yaw, roll | 머리 회전 (눈/코/입 기반) | MVP ✅ |
| LeftUpperArm | 11, 13 | pitch, roll, yaw | 왼쪽 상완 | MVP ✅ |
| LeftLowerArm | 13, 15 | pitch | 왼쪽 전완 (팔꿈치 굽힘) | MVP ✅ |
| LeftHand | 15, 17, 19, 21 | pitch, yaw | 왼쪽 손목, 소매단 자연스러움 | **P1** |
| RightUpperArm | 12, 14 | pitch, roll, yaw | 오른쪽 상완 | MVP ✅ |
| RightLowerArm | 14, 16 | pitch | 오른쪽 전완 | MVP ✅ |
| RightHand | 16, 18, 20, 22 | pitch, yaw | 오른쪽 손목, 소매단 자연스러움 | **P1** |

### 3.3 하반신 본 매핑

| 본 이름 | 입력 키포인트 | 출력 | 설명 | 단계 |
|---------|-------------|------|------|------|
| Hips | 23, 24 | position, rotation | 루트 본 (위치 + 회전) | MVP ✅ |
| LeftUpperLeg | 23, 25 | pitch, roll | 왼쪽 허벅지 | MVP ✅ |
| LeftLowerLeg | 25, 27 | pitch | 왼쪽 종아리 (무릎 굽힘) | MVP ✅ |
| LeftFoot | 27, 29, 31 | pitch | 왼쪽 발, 바지 끝단/신발 시착 | **P2** |
| RightUpperLeg | 24, 26 | pitch, roll | 오른쪽 허벅지 | MVP ✅ |
| RightLowerLeg | 26, 28 | pitch | 오른쪽 종아리 | MVP ✅ |
| RightFoot | 28, 30, 32 | pitch | 오른쪽 발, 바지 끝단/신발 시착 | **P2** |

### 3.4 얼굴 회전 (Head Rotation)

```typescript
interface FaceRotation {
  yaw: number;    // 좌우 회전 (라디안)
  pitch: number;  // 상하 회전 (라디안)
  roll: number;   // 기울임 (라디안)
}

// 눈, 코, 입 키포인트의 상대적 위치로 머리 회전각 계산
// PoseMapper 내부에서 자동 처리
```

### 3.5 출력 형식

> **쿼터니언 출력**: Kalidokit Tier B 솔버는 내부적으로 쿼터니언(`{x,y,z,w}`)을 계산하여
> UniRig 52-joint 스켈레톤 본에 직접 적용한다. Euler 표현은 디버그/로깅 용도로만 변환.

```typescript
type Quaternion = { x: number; y: number; z: number; w: number };

interface PoseRigResult {
  // ── MVP 13본 ──
  Hips: { position: Vector3; rotation: Quaternion; };
  Spine: { rotation: Quaternion; };
  Chest: { rotation: Quaternion; };
  Neck: { rotation: Quaternion; };
  Head: { rotation: Quaternion; };
  LeftUpperArm: { rotation: Quaternion; };
  LeftLowerArm: { rotation: Quaternion; };
  RightUpperArm: { rotation: Quaternion; };
  RightLowerArm: { rotation: Quaternion; };
  LeftUpperLeg: { rotation: Quaternion; };
  LeftLowerLeg: { rotation: Quaternion; };
  RightUpperLeg: { rotation: Quaternion; };
  RightLowerLeg: { rotation: Quaternion; };
  // ── P1 확장 3본 (미구현) ──
  UpperChest?: { rotation: Quaternion; };
  LeftHand?: { rotation: Quaternion; };
  RightHand?: { rotation: Quaternion; };
  // ── P2 확장 2본 (미구현) ──
  LeftFoot?: { rotation: Quaternion; };
  RightFoot?: { rotation: Quaternion; };
}
```

### 3.6 PoseMapper 사용 예시

```typescript
import { PoseMapper } from '@/ar/PoseMapper';

// PoseMapper: MediaPipe v2 키포인트 → UniRig 52-joint 쿼터니언 직접 변환
// Kalidokit(v1 API, deprecated)을 대체한 Tier B 직접 쿼터니언 솔버
// - v2 `result.landmarks[0]` (NormalizedLandmark[]) 직접 수용
// - 본별 1-Euro 필터 내장 (지터 제거)
// - UniRig 주요 본 직접 매핑 (VRM Humanoid 미사용)

const poseMapper = new PoseMapper();

function mapPoseToBones(
  landmarks: NormalizedLandmark[],
  worldLandmarks: WorldLandmark[]
): PoseRigResult {
  // solvePose(): 33 키포인트 → 13개 본 쿼터니언
  // 내부에서 1-Euro 필터 자동 적용
  const poseRig = poseMapper.solvePose(landmarks, worldLandmarks);
  return poseRig;
}
```

### 3.7 Kalidokit PoC 결과 (Go/No-Go → **Go: Tier B 채택**)

> **[해결됨]** Kalidokit은 v1 API 기반 deprecated 라이브러리로 v2 API와 비호환이었다.
> PoC 평가 결과 **Tier B(직접 쿼터니언 솔버)** 를 채택하여 PoseMapper로 구현 완료.

#### PoC 통과 기준 (검증 완료)

| 항목 | 기준 | 결과 |
|------|------|------|
| T-pose 팔 각도 오차 | ±10° 이내 | ✅ 통과 |
| T-pose 다리 각도 오차 | ±10° 이내 | ✅ 통과 |
| 추론 프레임율 | ≥ 20fps | ✅ 통과 (< 0.5ms/프레임) |
| 지터 (연속 프레임 각도 변동) | < 5° | ✅ 통과 (1-Euro 필터 적용) |

#### 구현 경로 결과

| Tier | 전략 | 결과 |
|------|------|------|
| A | v2 어댑터 레이어 | ❌ v1↔v2 포맷 변환 오버헤드 + 유지보수 부담 |
| **B** | **직접 쿼터니언 솔버 + 1-Euro 필터** | **✅ 채택** — v2 landmarks 직접 수용, 13개 본, vitest 통과 |
| C | 전면 재작성 | 불필요 — Tier B로 충분 |

#### 구현 파일

- `src/ar/PoseMapper.ts` — UniRig 52-joint 본 매핑 + solvePose() 엔트리포인트
- `src/lib/kalidokit/index.ts` — Tier B 쿼터니언 계산 로직 + 1-Euro 필터

---

## 4. UniRig 스켈레톤 타겟 및 WebAR 구동

### 4.1 UniRig 52-joint 스켈레톤 채택 근거

| 항목 | SMPL | VRM (three-vrm) | **UniRig 52-joint** |
|------|------|-----------------|------------------------|
| 라이선스 | 학술/상업 별도 라이선스 | MIT (three-vrm) | 자동 리깅 파이프라인 생성 |
| 본 구조 | 자체 정의 (24본) | VRMHumanoid (55본) | **UniRig 52-joint** |
| PoseMapper 호환 | 별도 매핑 필요 | VRMHumanoid 매핑 | **MediaPipe → UniRig 직접 매핑** |
| 의류 리깅 | shape blending 필요 | 별도 바인딩 필요 | **Colab 파이프라인에서 사전 리깅 (UniRig 자동)** |
| 런타임 | WASM shape blending | glTF 확장 로드 | **GLTFLoader 직접 로드 (GLB)** |
| 웹 호환 | 별도 WASM 포팅 필요 | three-vrm 의존 | **Three.js 표준 GLB (의존성 없음)** |

**결론**: UniRig 52-joint 스켈레톤은 Colab 파이프라인(External VTON → Trellis.2 → UniRig → Masking AI)에서 자동 리깅된 masked-rigged GLB에 포함된다. PoseMapper에서 MediaPipe 키포인트를 직접 매핑할 수 있으며, `@pixiv/three-vrm` 의존성 없이 Three.js 표준 `GLTFLoader`로 직접 로드한다.

> **본 조작 규칙**: 본 스켈레톤 조작은 회전(rotation)만 허용한다. 본 스케일(scale) 및 위치(position) 변경은 금지한다. (root 본의 위치 이동만 예외)

### 4.2 MediaPipe → UniRig 매핑 계약

PoseMapper는 MediaPipe 33 키포인트를 UniRig 52-joint 스켈레톤의 본 회전으로 변환한다. 핵심 매핑 테이블:

| MediaPipe 키포인트 | UniRig Joint | 설명 |
|-------------------|-------------|------|
| 23, 24 (힙 중점) | root | 루트 본 (위치 + 회전) |
| 11, 12 (어깨 중점) | spine_01~03 | 척추 체인 |
| 0 (코) + 눈/귀 | head | 머리 회전 |
| 11, 13 | l_shoulder, l_elbow | 왼쪽 팔 체인 |
| 12, 14 | r_shoulder, r_elbow | 오른쪽 팔 체인 |
| 15, 16 | l_wrist, r_wrist | 손목 (P1 확장) |
| 23, 25, 27 | l_hip, l_knee, l_ankle | 왼쪽 다리 체인 |
| 24, 26, 28 | r_hip, r_knee, r_ankle | 오른쪽 다리 체인 |

### 4.3 Masked-Rigged GLB의 WebAR 구동 방식

masked-rigged GLB는 Colab 파이프라인에서 배경이 제거되고 UniRig 52-joint로 리깅된 의류 3D 모델이다. 브라우저에서의 구동 흐름:

```
1. CDN/Nginx에서 masked-rigged GLB 다운로드 (Draco + KTX2 압축)
2. Three.js GLTFLoader로 SkinnedMesh + Skeleton 로드
3. 매 프레임: PoseMapper 출력 (52-joint 쿼터니언) → skeleton.bones 업데이트
4. 카메라 피드 배경 위에 masked GLB를 overlay 렌더링
```

> **사전 리깅 원칙**: 의류 GLB는 Colab에서 UniRig에 의해 자동 리깅된다. 런타임에서는 별도 리깅/weight 계산 없이 skeleton bone rotation만 업데이트한다.

### 4.4 Depth Anything V2 활용 (P2, 트래킹 보조)

> **⚠️ P2 기능**: Depth Anything V2 통합은 P2 단계 구현 예정. MVP에서는 depth 없이 운영한다.

Depth Anything V2는 트래킹 보조 목적으로만 활용한다. 카메라-사용자 거리 추정으로 의류 GLB의 z축 스케일/위치를 보정하는 데 사용할 수 있다. 신체 치수 측정 용도의 depth 활용은 본 문서 범위 밖이다.

---

## 5. 최적화 전략

### 5.1 트래킹 루프 최적화

```
┌──────────────────────────────────────────────────────────────────────┐
│                requestAnimationFrame 루프                             │
│                                                                      │
│  [프레임 캡처] ──┬──▶ [MediaPipe 추론] ──▶ [스무딩] ──┐              │
│                  │                                     │              │
│                  └──▶ [Depth 추론(1~5Hz, P2)] ─────────┤              │
│                                                        ▼              │
│                              [PoseMapper] ──▶ [본 업데이트 + 렌더]     │
│       ↑                                                               │
│       │                                                               │
│       └─────── 포즈 30~60Hz + Depth 1~5Hz (저주기 결합) ─────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

**프레임 버짓 분배**:

| 단계 | 타겟 시간 | 비고 |
|------|----------|------|
| 카메라 프레임 캡처 | < 1ms | drawImage로 canvas에 복사 |
| MediaPipe 추론 | < 12ms | GPU delegate 사용 시 |
| Depth Anything V2 추론(저주기) | 15~50ms | 1~5Hz로 실행, rAF 프레임과 분리(WebGPU/WebGL) |
| 스무딩 필터 | < 0.5ms | 1-Euro Filter (EMA 수준 비용, 적응형 컷오프) |
| PoseMapper 매핑 | < 0.5ms | 쿼터니언 계산 + 1-Euro 필터 (UniRig 52-joint) |
| 본 업데이트 + 렌더 | < 3ms | Three.js 씬 그래프 갱신 (masked-rigged GLB overlay) |
| PersonTracker (기준 사용자 선택) | < 0.5ms | IoU 계산 + 특징 벡터 비교 |
| LightEstimator (조명 추정, 1Hz) | < 0.3ms | 1Hz 실행 시 프레임당 평균 < 0.01ms |
| **총계(포즈 루프 기준)** | **< 18ms** | **Depth는 별도 저주기 작업으로 결합. PersonTracker + LightEstimator 포함** |

> **디바이스별 FPS 목표**:
>
> | 디바이스 티어 | 목표 FPS | 프레임 버짓 | 비고 |
> |-------------|----------|-----------|------|
> | 데스크톱 (dGPU/iGPU) | 50-60fps | ~17-20ms | WebGPU delegate 기대, 풀 파이프라인 |
> | 모바일 고성능 (A15+/SD8gen2+) | 30-40fps | ~25-33ms | GPU delegate, Depth 1Hz |
> | 모바일 중간 (A13/SD7gen1) | 25-35fps | ~29-40ms | Lite 모델, Depth 비활성화 가능 |
> | 모바일 저사양 | 15-25fps | ~40-67ms | Lite + 렌더 75% + Depth 비활성화 |
>
> 상기 "< 21ms" 총계는 **데스크톱 60fps 기준 이상적 목표**이며,
> 모바일에서는 MediaPipe 추론 시간이 20-40ms로 증가하여 실제 30fps 전후를 목표로 한다.

### 5.2 1-Euro Filter 적응형 스무딩

키포인트 좌표의 프레임간 떨림(지터)을 제거하기 위해 1-Euro Filter를 적용한다.

> **EMA 대비 장점**: 고정 alpha EMA는 정지 시 떨림과 빠른 동작 시 지연 사이에서
> 타협할 수밖에 없다. 1-Euro Filter는 입력 신호의 속도(dx/dt)에 따라 컷오프 주파수를
> 적응적으로 조절하여, **저속 → 강한 스무딩(지터 제거)**, **고속 → 약한 스무딩(지연 최소화)**
> 를 동시에 달성한다.
>
> - **논문**: Casiez, Roussel, Vogel. "1€ Filter: A Simple Speed-based Low-pass Filter
>   for Noisy Input in Interactive Systems" (CHI 2012)
> - **구현 참고**: `@webarkit/oneeurofilter-ts` (TypeScript, MIT)

```typescript
class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xFilter: LowPassFilter;
  private dxFilter: LowPassFilter;
  private lastTime: number | null = null;

  constructor(minCutoff: number = 1.0, beta: number = 0.5, dCutoff: number = 1.0) {
    // minCutoff: 최소 컷오프 주파수 (정지 시 스무딩 강도, 낮을수록 부드러움)
    // beta: 속도 계수 (높을수록 빠른 동작에 민감하게 반응)
    // dCutoff: 도함수 컷오프 주파수 (속도 추정 스무딩)
    // 권장 시작값: minCutoff=1.0, beta=0.5, dCutoff=1.0
    // → 정지 시 지터 < 1px, 빠른 제스처 시 지연 < 2프레임 (30fps 기준)
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter();
    this.dxFilter = new LowPassFilter();
  }

  filter(value: number, timestamp: number): number {
    const dt = this.lastTime !== null ? timestamp - this.lastTime : 1 / 60;
    this.lastTime = timestamp;

    // 속도(도함수) 추정
    const dx = this.xFilter.hasLastValue()
      ? (value - this.xFilter.lastValue()) / dt
      : 0;
    const smoothedDx = this.dxFilter.filter(dx, this.alpha(this.dCutoff, dt));

    // 속도에 따른 적응형 컷오프 주파수
    const cutoff = this.minCutoff + this.beta * Math.abs(smoothedDx);

    return this.xFilter.filter(value, this.alpha(cutoff, dt));
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }
}

class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  filter(value: number, alpha: number): number {
    if (this.s === null) {
      this.s = value;
    } else {
      this.s = alpha * value + (1 - alpha) * this.s;
    }
    this.y = value;
    return this.s;
  }

  hasLastValue(): boolean { return this.y !== null; }
  lastValue(): number { return this.y!; }
}

// 33개 키포인트 × 3축(x, y, z) = 99개 필터 인스턴스
class PoseSmoother {
  private filters: OneEuroFilter[][];

  constructor(minCutoff = 1.0, beta = 0.5, dCutoff = 1.0) {
    this.filters = Array.from({ length: 33 }, () =>
      [new OneEuroFilter(minCutoff, beta, dCutoff),  // x
       new OneEuroFilter(minCutoff, beta, dCutoff),  // y
       new OneEuroFilter(minCutoff, beta, dCutoff)]  // z
    );
  }

  apply(current: NormalizedLandmark[], timestamp: number): NormalizedLandmark[] {
    return current.map((landmark, i) => {
      // visibility가 낮은 키포인트는 필터 건너뜀 (이전 출력 유지)
      if (landmark.visibility < 0.5) return landmark;

      return {
        x: this.filters[i][0].filter(landmark.x, timestamp),
        y: this.filters[i][1].filter(landmark.y, timestamp),
        z: this.filters[i][2].filter(landmark.z, timestamp),
        visibility: landmark.visibility,
        presence: landmark.presence,
      };
    });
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
  private currentModel: 'heavy' | 'full' | 'lite' = 'lite'; // MVP: Lite 기본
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

  // MVP: Lite 시작이므로 모델 다운그레이드 대신 렌더 품질 저감으로 전환
  // P1: Heavy 전환 구현 시 heavy → full → lite 체인 활성화
  private downgradeModel(): void {
    if (this.currentModel === 'heavy') {
      this.currentModel = 'full';
      this.reinitialize('full');
    } else if (this.currentModel === 'full') {
      this.currentModel = 'lite';
      this.reinitialize('lite');
    }
    // lite에서는 더 이상 다운그레이드 불가 → Thermal Level 2/3 대응으로 전환
  }

  private reinitialize(model: string): void {
    // MediaPipe 모델 재로드
    // 사용자에게 "품질 최적화 중..." 알림 표시
  }
}
```

### 5.5 GPU 리소스 경합 관리 (OPT-02)

MediaPipe Pose + Depth Anything V2 + Three.js 렌더러가 동일 GPU를 공유하므로, 리소스 경합을 방지하기 위한 전략이 필요하다.

| 리소스 | MediaPipe Pose | Depth Anything V2 | Three.js 렌더러 | 경합 관리 |
|--------|---------------|-------------------|----------------|----------|
| GPU 컴퓨트 | 매 프레임 (30-60Hz) | 저주기 (1-5Hz) | 매 프레임 | Depth를 rAF 사이 유휴 구간에 스케줄링 |
| WebGL 컨텍스트 | delegate 내부 관리 | ONNX Runtime 세션 | 단일 렌더러 | 컨텍스트 수 ≤ 8 (브라우저 제한) |
| GPU 메모리 | ~50MB (Lite) | ~25MB (FP16 Small) | 씬 의존 (~20-50MB) | 합계 < 200MB 목표, 초과 시 Depth 비활성화 |
| 텍스처 슬롯 | 카메라 프레임 텍스처 | depth map 텍스처 | 씬 텍스처 | 공유 카메라 텍스처 1장 (복사 최소화) |

> **구현 전략**:
> - `DepthScheduler`가 rAF 콜백 후 `requestIdleCallback` 또는 다음 프레임 간 유휴 시간에 Depth 추론 실행
> - GPU 메모리 압박 감지 시(`performance.memory` 또는 FPS 급락) Depth 추론 자동 중단
> - **현재 미구현** — DepthScheduler 셸만 존재, P2에서 구현 예정

### 5.6 Thermal Throttling 단계별 대응 (OPT-04)

장시간 AR 실행 시 디바이스 발열로 인한 성능 저하에 단계적으로 대응한다.

| 레벨 | 트리거 조건 | 대응 행동 | 복구 조건 |
|------|-----------|----------|----------|
| Level 0 (정상) | FPS ≥ 목표의 80% | 모든 기능 활성 | — |
| Level 1 (경고) | FPS < 목표의 80%, 3초 지속 | Depth 추론 주기 ½ + P1 기능 비활성화 | FPS ≥ 85%, 5초 |
| Level 2 (절전) | FPS < 목표의 60%, 5초 지속 | Depth 비활성화 + 렌더 해상도 75% | FPS ≥ 70%, 10초 |
| Level 3 (비상) | FPS < 목표의 50%, 5초 지속 | 3D 비활성화 → 카탈로그+수동 입력 모드 전환 | 사용자 수동 재시작 |

> **SRS NFR-002-07과 동일**. `AdaptiveTracker.checkPerformance()`에서 FPS 히스토리 기반으로 레벨 전이 판정.
> **현재 미구현** — Level 0-1 판정 로직 우선 구현 예정.

### 5.7 의류 GLB 로드 → 본 구동 흐름

masked-rigged GLB 로드로부터 렌더링까지의 데이터 흐름:

```
CDN/Nginx에서 masked-rigged GLB 다운로드
  → GLTFLoader.loadAsync()
    → SkinnedMesh + UniRig 52-joint Skeleton 추출
      → PoseMapper 출력 (52-joint 쿼터니언) → skeleton.bones 업데이트
        → Three.js WebGL 2.0 렌더링 (카메라 배경 + GLB overlay)
```

| 단계 | 입력 | 출력 | 구현 파일 | 상태 |
|------|------|------|----------|------|
| GLB 로드 | masked-rigged GLB URL | SkinnedMesh + Skeleton | `GarmentLoader.ts` | 구현 예정 |
| 포즈 매핑 | MediaPipe landmarks | UniRig 52-joint 쿼터니언 | `PoseMapper.ts` | 구현 중 |
| 본 업데이트 | 쿼터니언 배열 | Three.js bone rotation | `BodyTracker.ts` | 구현 중 |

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

## 7. Three.js 본 리깅 통합 (UniRig 52-joint)

### 7.1 UniRig 스켈레톤 구조

Colab 파이프라인(External VTON → Trellis.2 → UniRig → Masking AI)에서 자동 리깅된 masked-rigged GLB는 UniRig 52-joint 스켈레톤을 사용한다. `@pixiv/three-vrm`은 사용하지 않으며, Three.js 표준 `GLTFLoader`로 직접 로드한다.

```
root (루트)
├── spine_01
│   ├── spine_02
│   │   ├── spine_03
│   │   │   ├── head
│   │   │   ├── l_shoulder
│   │   │   │   └── l_elbow
│   │   │   │       └── l_wrist
│   │   │   │           └── l_hand
│   │   │   └── r_shoulder
│   │   │       └── r_elbow
│   │   │           └── r_wrist
│   │   │               └── r_hand
├── l_hip
│   └── l_knee
│       └── l_ankle
│           └── l_foot
└── r_hip
    └── r_knee
        └── r_ankle
            └── r_foot
```

> **UniRig 52-joint**: UniRig 자동 리깅 파이프라인에서 생성된 스켈레톤으로, 의류 메쉬에 최적화된 joint 배치를 제공한다. 정확한 joint 이름과 계층은 UniRig 출력에 따라 달라질 수 있으며, PoseMapper의 매핑 테이블에서 런타임에 대응한다.

### 7.2 masked-rigged GLB 로드 및 본 업데이트

```typescript
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import * as THREE from 'three';

// GLB 모델 로드 (VRMLoaderPlugin 미사용)
const loader = new GLTFLoader();

// masked-rigged GLB 경로: assets/garments/{variant_id}.glb (UniRig 52-joint)
const gltf = await loader.loadAsync(`assets/garments/${variantId}.glb`);
const garmentScene = gltf.scene;

// 스켈레톤 추출
let skeleton: THREE.Skeleton | null = null;
garmentScene.traverse((child) => {
  if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
    skeleton = (child as THREE.SkinnedMesh).skeleton;
  }
});

// PoseMapper 출력 → UniRig 52-joint 본 이름 매핑 테이블
const POSE_TO_UNIRIG_JOINT: Record<string, string> = {
  // ── 주요 구동 본 ──
  Hips:          'root',
  Spine:         'spine_01',
  Chest:         'spine_02',
  Neck:          'spine_03',
  Head:          'head',
  LeftUpperArm:  'l_shoulder',
  LeftLowerArm:  'l_elbow',
  LeftHand:      'l_wrist',        // P1 확장
  RightUpperArm: 'r_shoulder',
  RightLowerArm: 'r_elbow',
  RightHand:     'r_wrist',        // P1 확장
  LeftUpperLeg:  'l_hip',
  LeftLowerLeg:  'l_knee',
  LeftFoot:      'l_ankle',        // P2 확장
  RightUpperLeg: 'r_hip',
  RightLowerLeg: 'r_knee',
  RightFoot:     'r_ankle',        // P2 확장
};

// UniRig 스켈레톤 본 업데이트
function updateUniRigBones(
  skeleton: THREE.Skeleton,
  poseRig: PoseRigResult
): void {
  // bone name → bone index 캐시 (초기화 시 1회 생성)
  const boneIndex = new Map<string, THREE.Bone>();
  for (const bone of skeleton.bones) {
    boneIndex.set(bone.name, bone);
  }

  for (const [poseName, unirigJointName] of Object.entries(POSE_TO_UNIRIG_JOINT)) {
    const rigData = poseRig[poseName as keyof PoseRigResult];
    if (!rigData) continue;

    const bone = boneIndex.get(unirigJointName);
    if (!bone) continue;

    // 쿼터니언 회전 적용
    if ('rotation' in rigData) {
      const q = rigData.rotation;
      bone.quaternion.set(q.x, q.y, q.z, q.w);
    }

    // 위치 적용 (root 본만)
    if ('position' in rigData && unirigJointName === 'root') {
      const { x, y, z } = rigData.position;
      bone.position.set(x, y, z);
    }
  }
}

```

> **사전 리깅 원칙**: 의류 GLB는 Colab에서 UniRig에 의해 자동 리깅된다. 런타임에서는 별도 리깅/weight 계산 없이 GLB 내장 skeleton의 bone rotation만 업데이트한다.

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
| 데스크톱 고사양 | RTX 3060+ | Lite (MVP) / Heavy 캡처(P1) | 60fps |
| 데스크톱 저사양 | Intel UHD | Lite | 45fps |
| 모바일 고사양 | Galaxy S24, iPhone 15 | Lite | 45fps |
| 모바일 중사양 | Galaxy A54, iPhone 13 | Lite | 30fps |
| 모바일 저사양 | 3년+ 구형 | Lite + 해상도 축소 | 25fps |

### Depth 모델 성능 벤치마크

| 디바이스 분류 | 예시 | Depth 백엔드 | 추론 시간 | 결합 FPS |
|-------------|------|-------------|----------|---------|
| 데스크톱 고사양 | RTX 3060+ | WebGPU | ~12ms | 50fps |
| 데스크톱 저사양 | Intel UHD | WebGL | ~30ms | 35fps |
| 모바일 고사양 | Galaxy S24, iPhone 15 | WebGL | ~35ms | 30fps |
| 모바일 중사양 | Galaxy A54, iPhone 13 | WebGL | ~50ms | 25fps |
| 모바일 저사양 | 3년+ 구형 | 비활성화 | N/A | 30fps (Depth 미사용) |

---

## 부록 B: 참고 프로젝트

| 프로젝트 | 설명 | 관련 기술 |
|---------|------|----------|
| **Wawa Sensei VTuber Tutorial** | MediaPipe + Kalidokit 풀스택 튜토리얼 | 초기 설계 참고용. Kalidokit은 PoseMapper로 대체됨 |
| Kalidokit 공식 데모 | MediaPipe v1 → 본 매핑 데모 | 쿼터니언 계산 로직 참고. v2 비호환으로 직접 솔버(PoseMapper) 채택 |
| UniRig | 자동 리깅 파이프라인 | Colab에서 의류 3D 모델에 52-joint 스켈레톤 자동 리깅 |
| Three.js SkinnedMesh 예제 | GLTFLoader + Skeleton API | UniRig GLB 로드 + 본 구동 참고 |
