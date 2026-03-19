# STEP 2 - TASK 4: MediaPipe Pose + Kalidokit 포즈 모듈

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP2_TASK4 |
| 선행 작업 | STEP1_TASK1 완료 |
| 병렬 그룹 | STEP 2 (TASK 1,2,3과 동시 실행 가능) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend` |

## 프로젝트 컨텍스트
AR 가상 피팅에서 사용자의 신체 포즈를 실시간으로 추적하여 3D 의류를 동기화하는 핵심 모듈이다. MediaPipe Pose Landmarker로 33개 랜드마크를 추출하고, Kalidokit으로 관절 회전(Quaternion)을 계산한다.

이 모듈은 독립적인 라이브러리로 구현하여 STEP 3에서 R3F 씬과 통합한다.

## 작업 목표
1. MediaPipe Pose Landmarker 초기화 및 실시간 추론
2. Kalidokit 기반 관절 회전 계산
3. 랜드마크 스무딩/필터링
4. 포즈 데이터를 Zustand 스토어에 발행
5. 디버그용 랜드마크 시각화 오버레이
6. 포즈 관련 타입 정의

## 상세 작업 지시

### 1. 타입 정의

`frontend/src/types/pose.ts`:

```typescript
/**
 * 포즈 추적 관련 타입 정의.
 * MediaPipe 33 랜드마크 + Kalidokit 관절 회전 데이터.
 */
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

/** MediaPipe 33 랜드마크 인덱스 */
export const LANDMARK = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

/** 관절 회전 데이터 (Euler angles in radians) */
export interface JointRotation {
  x: number;
  y: number;
  z: number;
}

/** Kalidokit 출력 기반 포즈 리그 데이터 */
export interface PoseRig {
  // 몸통
  hips: { position: { x: number; y: number; z: number }; rotation: JointRotation };
  spine: JointRotation;
  chest: JointRotation;

  // 팔
  leftUpperArm: JointRotation;
  leftLowerArm: JointRotation;
  rightUpperArm: JointRotation;
  rightLowerArm: JointRotation;

  // 다리 (옵션)
  leftUpperLeg?: JointRotation;
  leftLowerLeg?: JointRotation;
  rightUpperLeg?: JointRotation;
  rightLowerLeg?: JointRotation;
}

/** 포즈 추적 상태 */
export interface PoseState {
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseRig: PoseRig | null;
  confidence: number;
  fps: number;
  isTracking: boolean;
}

/** 스무딩 설정 */
export interface SmoothingConfig {
  /** EMA 알파 (0=이전값 유지, 1=즉시 반영) */
  positionAlpha: number;
  /** 회전 slerp 팩터 */
  rotationAlpha: number;
  /** visibility 임계값 (이하면 이전값 유지) */
  visibilityThreshold: number;
}

export const DEFAULT_SMOOTHING: SmoothingConfig = {
  positionAlpha: 0.7,
  rotationAlpha: 0.6,
  visibilityThreshold: 0.5,
};
```

### 2. 랜드마크 스무딩 유틸리티

`frontend/src/lib/pose/smoothing.ts`:

```typescript
/**
 * 랜드마크 스무딩 — Exponential Moving Average.
 * 떨림(jitter) 방지 + 급격한 변화 감쇠.
 */
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { SmoothingConfig, JointRotation } from '@/types/pose';
import { DEFAULT_SMOOTHING } from '@/types/pose';

export class LandmarkSmoother {
  private prev: NormalizedLandmark[] | null = null;
  private config: SmoothingConfig;

  constructor(config: SmoothingConfig = DEFAULT_SMOOTHING) {
    this.config = config;
  }

  smooth(current: NormalizedLandmark[]): NormalizedLandmark[] {
    if (!this.prev) {
      this.prev = current.map((lm) => ({ ...lm }));
      return current;
    }

    const alpha = this.config.positionAlpha;
    const result: NormalizedLandmark[] = current.map((lm, i) => {
      const prev = this.prev![i];

      // visibility가 낮으면 이전 값 유지
      if ((lm.visibility ?? 0) < this.config.visibilityThreshold) {
        return { ...prev };
      }

      return {
        x: prev.x + alpha * (lm.x - prev.x),
        y: prev.y + alpha * (lm.y - prev.y),
        z: prev.z + alpha * (lm.z - prev.z),
        visibility: lm.visibility,
      };
    });

    this.prev = result.map((lm) => ({ ...lm }));
    return result;
  }

  reset(): void {
    this.prev = null;
  }
}

/** 회전값 선형 보간 */
export function lerpRotation(
  prev: JointRotation,
  next: JointRotation,
  alpha: number
): JointRotation {
  return {
    x: prev.x + alpha * (next.x - prev.x),
    y: prev.y + alpha * (next.y - prev.y),
    z: prev.z + alpha * (next.z - prev.z),
  };
}
```

### 3. Kalidokit 포즈 솔버 래퍼

`frontend/src/lib/pose/poseSolver.ts`:

```typescript
/**
 * Kalidokit 기반 포즈 솔버.
 * MediaPipe 33 랜드마크 → 관절 회전(Euler) 변환.
 */
import * as Kalidokit from 'kalidokit';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { PoseRig, JointRotation } from '@/types/pose';

/** 2D 랜드마크 배열을 Kalidokit 입력 형식으로 변환 */
function toKalidokitFormat(landmarks: NormalizedLandmark[]) {
  return landmarks.map((lm) => ({
    x: lm.x,
    y: lm.y,
    z: lm.z,
    visibility: lm.visibility ?? 0,
  }));
}

/** Kalidokit 출력 → PoseRig 변환 */
export function solvePose(
  landmarks: NormalizedLandmark[],
  worldLandmarks?: NormalizedLandmark[] | null
): PoseRig | null {
  if (!landmarks || landmarks.length < 33) return null;

  try {
    const input2d = toKalidokitFormat(landmarks);
    const input3d = worldLandmarks ? toKalidokitFormat(worldLandmarks) : undefined;

    const result = Kalidokit.Pose.solve(input3d || input2d, input2d, {
      runtime: 'mediapipe',
      enableLegs: true,
    });

    if (!result) return null;

    // Hips 위치 (어깨-엉덩이 중간점 기반)
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lHip = landmarks[23];
    const rHip = landmarks[24];
    const hipCenter = {
      x: (lHip.x + rHip.x) / 2,
      y: (lHip.y + rHip.y) / 2,
      z: (lHip.z + rHip.z) / 2,
    };

    return {
      hips: {
        position: hipCenter,
        rotation: toJointRotation(result.Hips.rotation),
      },
      spine: toJointRotation(result.Spine),
      chest: { x: 0, y: 0, z: 0 }, // Kalidokit에서 직접 제공하지 않음

      leftUpperArm: toJointRotation(result.LeftUpperArm),
      leftLowerArm: toJointRotation(result.LeftLowerArm),
      rightUpperArm: toJointRotation(result.RightUpperArm),
      rightLowerArm: toJointRotation(result.RightLowerArm),

      leftUpperLeg: result.LeftUpperLeg ? toJointRotation(result.LeftUpperLeg) : undefined,
      leftLowerLeg: result.LeftLowerLeg ? toJointRotation(result.LeftLowerLeg) : undefined,
      rightUpperLeg: result.RightUpperLeg ? toJointRotation(result.RightUpperLeg) : undefined,
      rightLowerLeg: result.RightLowerLeg ? toJointRotation(result.RightLowerLeg) : undefined,
    };
  } catch (err) {
    console.warn('[poseSolver] solve failed:', err);
    return null;
  }
}

function toJointRotation(input: any): JointRotation {
  if (!input) return { x: 0, y: 0, z: 0 };
  // Kalidokit 출력이 객체/배열 모두 가능
  if (typeof input.x === 'number') {
    return { x: input.x, y: input.y, z: input.z };
  }
  return { x: 0, y: 0, z: 0 };
}
```

### 4. MediaPipe Pose Tracker 훅

`frontend/src/hooks/usePoseTracker.ts`:

```typescript
/**
 * MediaPipe Pose Landmarker 기반 실시간 포즈 추적 훅.
 * 웹캠 비디오 프레임에서 33개 랜드마크를 추출하고 Kalidokit으로 관절 회전을 계산한다.
 */
'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { PoseLandmarker, FilesetResolver, DrawingUtils } from '@mediapipe/tasks-vision';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useAppStore } from '@/lib/store';
import { LandmarkSmoother } from '@/lib/pose/smoothing';
import { solvePose } from '@/lib/pose/poseSolver';
import type { PoseRig } from '@/types/pose';
import { DEFAULT_SMOOTHING } from '@/types/pose';

interface UsePoseTrackerOptions {
  /** 추적 활성화 여부 */
  enabled?: boolean;
  /** 모델 복잡도: 'lite' | 'full' | 'heavy' */
  modelComplexity?: 'lite' | 'full' | 'heavy';
  /** 최소 감지 신뢰도 (0-1) */
  minDetectionConfidence?: number;
  /** 최소 추적 신뢰도 (0-1) */
  minTrackingConfidence?: number;
}

interface PoseTrackerResult {
  /** 최신 랜드마크 (스무딩 적용) */
  landmarks: NormalizedLandmark[] | null;
  /** 월드 좌표 랜드마크 */
  worldLandmarks: NormalizedLandmark[] | null;
  /** 관절 회전 데이터 */
  poseRig: PoseRig | null;
  /** 추적 신뢰도 (0-1) */
  confidence: number;
  /** 현재 FPS */
  fps: number;
  /** 추적 중 여부 */
  isTracking: boolean;
  /** 디버그 캔버스에 랜드마크 그리기 */
  drawLandmarks: (canvas: HTMLCanvasElement) => void;
}

export function usePoseTracker(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  options: UsePoseTrackerOptions = {}
): PoseTrackerResult {
  const {
    enabled = true,
    modelComplexity = 'lite',
    minDetectionConfidence = 0.5,
    minTrackingConfidence = 0.5,
  } = options;

  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const smootherRef = useRef(new LandmarkSmoother(DEFAULT_SMOOTHING));
  const rafRef = useRef<number>(0);
  const fpsCounterRef = useRef({ frames: 0, lastTime: performance.now(), fps: 0 });

  const [landmarks, setLandmarks] = useState<NormalizedLandmark[] | null>(null);
  const [worldLandmarks, setWorldLandmarks] = useState<NormalizedLandmark[] | null>(null);
  const [poseRig, setPoseRig] = useState<PoseRig | null>(null);
  const [confidence, setConfidence] = useState(0);
  const [fps, setFps] = useState(0);
  const [isTracking, setIsTracking] = useState(false);

  const setStoreLandmarks = useAppStore((s) => s.setLandmarks);

  // MediaPipe 초기화
  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    async function init() {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );

        const modelAsset = modelComplexity === 'heavy'
          ? 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task'
          : modelComplexity === 'full'
          ? 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task'
          : 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';

        if (cancelled) return;

        const landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: modelAsset,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: minDetectionConfidence,
          minPosePresenceConfidence: minTrackingConfidence,
          minTrackingConfidence: minTrackingConfidence,
        });

        if (cancelled) {
          landmarker.close();
          return;
        }

        landmarkerRef.current = landmarker;
        console.log(`[PoseTracker] Initialized (${modelComplexity} model)`);
      } catch (err) {
        console.error('[PoseTracker] Init failed:', err);
      }
    }

    init();

    return () => {
      cancelled = true;
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, [enabled, modelComplexity, minDetectionConfidence, minTrackingConfidence]);

  // 추론 루프
  useEffect(() => {
    if (!enabled || !landmarkerRef.current) return;

    let lastTimestamp = -1;

    function detectFrame() {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (!video || !landmarker || video.readyState < 2) {
        rafRef.current = requestAnimationFrame(detectFrame);
        return;
      }

      const now = performance.now();

      // 동일 프레임 중복 처리 방지
      if (video.currentTime === lastTimestamp) {
        rafRef.current = requestAnimationFrame(detectFrame);
        return;
      }
      lastTimestamp = video.currentTime;

      try {
        const result = landmarker.detectForVideo(video, now);

        if (result.landmarks && result.landmarks.length > 0) {
          const rawLandmarks = result.landmarks[0];
          const rawWorldLandmarks = result.worldLandmarks?.[0] ?? null;

          // 스무딩 적용
          const smoothed = smootherRef.current.smooth(rawLandmarks);

          // 평균 신뢰도 계산
          const avgConf = smoothed.reduce((sum, lm) => sum + (lm.visibility ?? 0), 0) / smoothed.length;

          // Kalidokit 포즈 솔버
          const rig = solvePose(smoothed, rawWorldLandmarks);

          // 상태 업데이트
          setLandmarks(smoothed);
          setWorldLandmarks(rawWorldLandmarks);
          setPoseRig(rig);
          setConfidence(avgConf);
          setIsTracking(true);
          setStoreLandmarks(smoothed);
        } else {
          setIsTracking(false);
        }
      } catch (err) {
        // 간헐적 에러 무시 (프레임 스킵)
      }

      // FPS 계산
      const counter = fpsCounterRef.current;
      counter.frames++;
      if (now - counter.lastTime >= 1000) {
        counter.fps = counter.frames;
        counter.frames = 0;
        counter.lastTime = now;
        setFps(counter.fps);
      }

      rafRef.current = requestAnimationFrame(detectFrame);
    }

    // landmarker 준비 후 약간의 딜레이
    const timer = setTimeout(() => {
      rafRef.current = requestAnimationFrame(detectFrame);
    }, 100);

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(rafRef.current);
    };
  }, [enabled, videoRef, setStoreLandmarks]);

  // 디버그 드로잉 함수
  const drawLandmarks = useCallback(
    (canvas: HTMLCanvasElement) => {
      if (!landmarks) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const video = videoRef.current;
      if (!video) return;

      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const drawingUtils = new DrawingUtils(ctx);

      // 랜드마크 점 그리기
      drawingUtils.drawLandmarks(landmarks, {
        radius: 3,
        color: '#00FF00',
        fillColor: '#00FF00',
      });

      // 연결선 그리기
      drawingUtils.drawConnectors(landmarks, PoseLandmarker.POSE_CONNECTIONS, {
        color: '#00CCFF',
        lineWidth: 2,
      });
    },
    [landmarks, videoRef]
  );

  return {
    landmarks,
    worldLandmarks,
    poseRig,
    confidence,
    fps,
    isTracking,
    drawLandmarks,
  };
}
```

### 5. 포즈 디버그 오버레이 컴포넌트

`frontend/src/components/pose/PoseDebugOverlay.tsx`:

```typescript
/**
 * 포즈 랜드마크 시각화 오버레이.
 * 웹캠 위에 Canvas 2D로 랜드마크 점과 연결선을 그린다.
 */
'use client';

import { useRef, useEffect } from 'react';

interface PoseDebugOverlayProps {
  drawLandmarks: (canvas: HTMLCanvasElement) => void;
  visible: boolean;
  fps: number;
  confidence: number;
  isTracking: boolean;
}

export function PoseDebugOverlay({
  drawLandmarks,
  visible,
  fps,
  confidence,
  isTracking,
}: PoseDebugOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;

    let rafId: number;

    function draw() {
      if (canvasRef.current) {
        drawLandmarks(canvasRef.current);
      }
      rafId = requestAnimationFrame(draw);
    }

    rafId = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(rafId);
  }, [visible, drawLandmarks]);

  if (!visible) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-20"
        style={{ objectFit: 'cover' }}
      />
      <div className="absolute bottom-4 left-4 z-30 bg-black/70 text-white px-3 py-2 rounded text-xs font-mono space-y-1">
        <div>FPS: {fps}</div>
        <div>Confidence: {(confidence * 100).toFixed(0)}%</div>
        <div>Tracking: {isTracking ? 'YES' : 'NO'}</div>
      </div>
    </>
  );
}
```

### 6. 스토어 확장 (poseRig 추가)

`frontend/src/lib/store.ts`에 poseRig 상태를 추가한다. STEP2_TASK1에서 생성한 스토어를 확장:

```typescript
// 기존 store.ts의 AppState 인터페이스에 추가할 필드:
// poseRig: PoseRig | null;
// setPoseRig: (rig: PoseRig | null) => void;
// poseConfidence: number;
// setPoseConfidence: (conf: number) => void;
// poseFps: number;
// setPoseFps: (fps: number) => void;
```

주의: 이 필드는 store.ts에 직접 추가한다. STEP2_TASK1의 store.ts 파일을 읽고 수정한다. 충돌을 피하기 위해 STEP2_TASK1이 이미 생성한 필드는 변경하지 않고 새 필드만 추가한다.

### 7. 패키지 의존성 확인

`frontend/package.json`에 다음이 설치되어 있는지 확인:

```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend
npm list @mediapipe/tasks-vision kalidokit
```

없으면 설치:
```bash
npm install @mediapipe/tasks-vision kalidokit
```

## 생성/수정 파일 목록

```
frontend/src/
├── types/
│   └── pose.ts                      (신규)
├── lib/pose/
│   ├── smoothing.ts                 (신규)
│   └── poseSolver.ts                (신규)
├── hooks/
│   └── usePoseTracker.ts            (신규)
├── components/pose/
│   └── PoseDebugOverlay.tsx         (신규)
└── lib/
    └── store.ts                     (수정 - poseRig 필드 추가)
```

## 검증 체크리스트

- [ ] `npm run build` 시 TypeScript 컴파일 에러 없음
- [ ] `@mediapipe/tasks-vision` 패키지가 설치되어 있음
- [ ] `kalidokit` 패키지가 설치되어 있음
- [ ] `pose.ts` 타입 파일에 33개 랜드마크 상수 정의됨
- [ ] `LandmarkSmoother` 클래스의 smooth() 메서드가 정상 동작
- [ ] `solvePose()` 함수가 랜드마크 입력 → PoseRig 출력 변환
- [ ] `usePoseTracker` 훅이 videoRef를 받아 랜드마크를 반환
- [ ] `PoseDebugOverlay`가 Canvas에 랜드마크를 그림
- [ ] store.ts에 poseRig 관련 상태가 추가됨

## 주의사항
- MediaPipe WASM 파일은 CDN에서 로드된다. 오프라인 환경에서는 WASM 파일을 로컬에 배치해야 한다.
- `delegate: 'GPU'`는 WebGL 기반 GPU 가속이다. GPU가 없으면 자동으로 CPU로 폴백된다.
- Kalidokit의 타입 정의가 불완전할 수 있다. `@ts-ignore` 또는 자체 타입 선언이 필요할 수 있다.
- MediaPipe 모델 로딩에 첫 실행 시 2-5초가 소요된다. 로딩 상태를 UI에 표시해야 한다.
- `detectForVideo`는 동일 타임스탬프로 중복 호출하면 에러가 발생한다. `lastTimestamp` 체크가 필수.
- STEP 3에서 이 모듈의 출력(poseRig)이 Three.js SkinnedMesh 본에 매핑된다. bone name 매핑은 STEP 3에서 처리한다.
