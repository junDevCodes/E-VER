# STEP 4 - TASK 2: 신체 측정 모듈 통합

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP4_TASK2 |
| 선행 작업 | STEP3_TASK1 완료 |
| 병렬 그룹 | STEP 4 (TASK 1,3과 동시 실행 가능) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend` |

## 프로젝트 컨텍스트
`feat/LJY_body_measure` 브랜치에서 구현된 웹캠 기반 신체 측정 로직을 TypeScript 모듈로 변환하고, AR 피팅 프론트엔드에 통합한다. 측정된 신체 치수를 기반으로 의류 3D 모델의 스케일을 자동 조정하고 사이즈를 추천한다.

원본 코드 위치: `measurement/webcam-baseline/app.js` (STEP1에서 복사됨)
원본 측정 서비스: `measurement/contract_api/service.py`

## 작업 목표
1. 핵심 측정 로직을 JavaScript → TypeScript로 포팅
2. 실루엣 기반 너비 추출 (MediaPipe Selfie Segmentation)
3. 키 기반 스케일 계산 + BMI 보정
4. 측정 결과 → 의류 스케일 파라미터 매핑
5. 사이즈 추천 로직
6. 측정 결과 표시 UI 훅

## 상세 작업 지시

### 1. 측정 타입 정의

`frontend/src/types/measurement.ts`:

```typescript
/** 신체 측정 결과 */
export interface BodyMeasurements {
  heightCm: number;
  shoulderWidthCm: number | null;
  chestCircumferenceCm: number | null;
  waistCircumferenceCm: number | null;
  hipWidthCm: number | null;
  armLengthCm: number | null;
  legLengthCm: number | null;
  torsoLengthCm: number | null;
}

/** 실루엣 너비 추출 결과 */
export interface SilhouetteWidths {
  shoulderWidthPx: number;
  chestWidthPx: number;
  waistWidthPx: number;
  hipWidthPx: number;
}

/** 의류 스케일 파라미터 */
export interface GarmentScaleParams {
  scaleX: number;    // 좌우 (어깨 기준)
  scaleY: number;    // 상하 (키 기준)
  scaleZ: number;    // 전후 (깊이)
  sleeveScale: number; // 소매 길이
}

/** 사이즈 추천 */
export type ClothingSize = 'S' | 'M' | 'L' | 'XL' | '2XL';

export interface SizeRecommendation {
  size: ClothingSize;
  confidence: number; // 0-1
  fitDescription: string; // "정사이즈", "약간 여유", "타이트할 수 있음"
}

/** 측정 설정 */
export interface MeasurementConfig {
  referenceHeightCm: number;
  weightKg: number | null;
  /** 프레임 안정화 기준 (연속 N프레임 안정 시 측정) */
  stableFrameCount: number;
  /** 포즈 안정성 임계값 (낮을수록 엄격) */
  motionThreshold: number;
}

export const DEFAULT_MEASUREMENT_CONFIG: MeasurementConfig = {
  referenceHeightCm: 170,
  weightKg: null,
  stableFrameCount: 15,
  motionThreshold: 0.015,
};
```

### 2. 스케일 계산 유틸리티

`frontend/src/lib/measurement/scaleCalculator.ts`:

```typescript
/**
 * 키 기반 px→cm 스케일 변환 + 신체 치수 추정.
 *
 * 원본 로직 출처: measurement/webcam-baseline/app.js → computeScaleCmPerPx()
 * 원본 보정 출처: measurement/contract_api/service.py → BMI 연속 보간
 */
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { BodyMeasurements, SilhouetteWidths } from '@/types/measurement';
import { LANDMARK } from '@/types/pose';

/**
 * 랜드마크에서 신체 픽셀 높이를 계산한다.
 * 머리 꼭대기(추정) ~ 발목 사이의 픽셀 거리.
 */
function getBodyHeightPx(
  landmarks: NormalizedLandmark[],
  imageHeight: number
): number {
  // 머리 위: 코(0)에서 이마 방향으로 추정
  const nose = landmarks[LANDMARK.NOSE];
  const leftEye = landmarks[LANDMARK.LEFT_EYE];
  const headTopY = nose.y - (leftEye.y - nose.y) * 2; // 이마 위 추정

  // 발: 왼발/오른발 중 낮은 쪽
  const leftAnkle = landmarks[LANDMARK.LEFT_ANKLE];
  const rightAnkle = landmarks[LANDMARK.RIGHT_ANKLE];
  const footY = Math.max(leftAnkle.y, rightAnkle.y);

  return (footY - headTopY) * imageHeight;
}

/**
 * px→cm 스케일 계산.
 * scale = 실제 키(cm) / 픽셀 높이(px)
 */
export function computeScale(
  landmarks: NormalizedLandmark[],
  referenceHeightCm: number,
  imageHeight: number = 720
): number {
  const bodyHeightPx = getBodyHeightPx(landmarks, imageHeight);
  if (bodyHeightPx <= 0) return 0;
  return referenceHeightCm / bodyHeightPx;
}

/**
 * BMI 기반 둘레 보정 계수.
 * 연속 선형 보간 (measurement/contract_api/service.py 참조).
 */
function bmiCorrectionFactor(bmi: number): number {
  const breakpoints: [number, number][] = [
    [15.0, 0.80],
    [18.5, 0.84],
    [22.0, 0.88],
    [25.0, 0.91],
    [30.0, 0.94],
    [40.0, 0.96],
  ];

  if (bmi <= breakpoints[0][0]) return breakpoints[0][1];
  if (bmi >= breakpoints[breakpoints.length - 1][0]) return breakpoints[breakpoints.length - 1][1];

  for (let i = 0; i < breakpoints.length - 1; i++) {
    const [bmi0, k0] = breakpoints[i];
    const [bmi1, k1] = breakpoints[i + 1];
    if (bmi >= bmi0 && bmi <= bmi1) {
      const t = (bmi - bmi0) / (bmi1 - bmi0);
      return k0 + t * (k1 - k0);
    }
  }

  return 0.88; // 기본값
}

/**
 * 랜드마크 기반 키포인트 거리 측정.
 */
function landmarkDistancePx(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  imageWidth: number
): number {
  const dx = (a.x - b.x) * imageWidth;
  const dy = (a.y - b.y) * imageWidth;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * 전체 신체 측정 실행.
 */
export function measureBody(
  landmarks: NormalizedLandmark[],
  referenceHeightCm: number,
  weightKg: number | null = null,
  silhouetteWidths: SilhouetteWidths | null = null,
  imageWidth: number = 1280,
  imageHeight: number = 720
): BodyMeasurements {
  const scale = computeScale(landmarks, referenceHeightCm, imageHeight);

  // 키포인트 기반 측정
  const shoulderWidthPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_SHOULDER],
    landmarks[LANDMARK.RIGHT_SHOULDER],
    imageWidth
  );
  const hipWidthPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_HIP],
    landmarks[LANDMARK.RIGHT_HIP],
    imageWidth
  );

  // 팔 길이 (어깨 → 팔꿈치 → 손목)
  const leftArmPx =
    landmarkDistancePx(landmarks[LANDMARK.LEFT_SHOULDER], landmarks[LANDMARK.LEFT_ELBOW], imageWidth) +
    landmarkDistancePx(landmarks[LANDMARK.LEFT_ELBOW], landmarks[LANDMARK.LEFT_WRIST], imageWidth);
  const rightArmPx =
    landmarkDistancePx(landmarks[LANDMARK.RIGHT_SHOULDER], landmarks[LANDMARK.RIGHT_ELBOW], imageWidth) +
    landmarkDistancePx(landmarks[LANDMARK.RIGHT_ELBOW], landmarks[LANDMARK.RIGHT_WRIST], imageWidth);
  const avgArmPx = (leftArmPx + rightArmPx) / 2;

  // 토르소 길이 (어깨 중심 → 엉덩이 중심)
  const shoulderCenterY = (landmarks[LANDMARK.LEFT_SHOULDER].y + landmarks[LANDMARK.RIGHT_SHOULDER].y) / 2;
  const hipCenterY = (landmarks[LANDMARK.LEFT_HIP].y + landmarks[LANDMARK.RIGHT_HIP].y) / 2;
  const torsoPx = Math.abs(hipCenterY - shoulderCenterY) * imageHeight;

  // 다리 길이 (엉덩이 → 무릎 → 발목)
  const leftLegPx =
    landmarkDistancePx(landmarks[LANDMARK.LEFT_HIP], landmarks[LANDMARK.LEFT_KNEE], imageWidth) +
    landmarkDistancePx(landmarks[LANDMARK.LEFT_KNEE], landmarks[LANDMARK.LEFT_ANKLE], imageWidth);
  const rightLegPx =
    landmarkDistancePx(landmarks[LANDMARK.RIGHT_HIP], landmarks[LANDMARK.RIGHT_KNEE], imageWidth) +
    landmarkDistancePx(landmarks[LANDMARK.RIGHT_KNEE], landmarks[LANDMARK.RIGHT_ANKLE], imageWidth);
  const avgLegPx = (leftLegPx + rightLegPx) / 2;

  // 실루엣 너비 사용 (있는 경우)
  const finalShoulderPx = silhouetteWidths?.shoulderWidthPx ?? shoulderWidthPx;
  const finalHipPx = silhouetteWidths?.hipWidthPx ?? hipWidthPx;

  // px → cm 변환
  let shoulderWidthCm = finalShoulderPx * scale;
  let hipWidthCm = finalHipPx * scale;
  const armLengthCm = avgArmPx * scale;
  const legLengthCm = avgLegPx * scale;
  const torsoLengthCm = torsoPx * scale;

  // 둘레 추정 (타원 근사: C ≈ π * (3(a+b) - √((3a+b)(a+3b))) * k)
  // a = 너비/2, b = 깊이/2 (깊이는 너비의 약 0.7 추정)
  const depthRatio = 0.7;
  let chestA = (silhouetteWidths?.chestWidthPx ?? shoulderWidthPx * 0.9) * scale / 2;
  let chestB = chestA * depthRatio;
  let waistA = (silhouetteWidths?.waistWidthPx ?? shoulderWidthPx * 0.7) * scale / 2;
  let waistB = waistA * depthRatio;

  // BMI 보정
  let bmiK = 0.88;
  if (weightKg && referenceHeightCm) {
    const bmi = weightKg / ((referenceHeightCm / 100) ** 2);
    bmiK = bmiCorrectionFactor(bmi);
  }

  const chestCircumferenceCm = ramanujanEllipse(chestA, chestB) * bmiK;
  const waistCircumferenceCm = ramanujanEllipse(waistA, waistB) * bmiK;

  return {
    heightCm: referenceHeightCm,
    shoulderWidthCm: round1(shoulderWidthCm),
    chestCircumferenceCm: round1(chestCircumferenceCm),
    waistCircumferenceCm: round1(waistCircumferenceCm),
    hipWidthCm: round1(hipWidthCm),
    armLengthCm: round1(armLengthCm),
    legLengthCm: round1(legLengthCm),
    torsoLengthCm: round1(torsoLengthCm),
  };
}

/** Ramanujan 타원 둘레 근사 */
function ramanujanEllipse(a: number, b: number): number {
  const h = ((a - b) ** 2) / ((a + b) ** 2);
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
```

### 3. 사이즈 추천 로직

`frontend/src/lib/measurement/sizeRecommender.ts`:

```typescript
/**
 * 측정 결과 기반 의류 사이즈 추천.
 */
import type { BodyMeasurements, ClothingSize, SizeRecommendation } from '@/types/measurement';

interface SizeRange {
  shoulder: [number, number];  // cm
  chest: [number, number];
  waist: [number, number];
}

const SIZE_CHART: Record<ClothingSize, SizeRange> = {
  'S':   { shoulder: [40, 42], chest: [86, 92],   waist: [72, 78] },
  'M':   { shoulder: [42, 44], chest: [92, 98],   waist: [78, 84] },
  'L':   { shoulder: [44, 46], chest: [98, 104],  waist: [84, 90] },
  'XL':  { shoulder: [46, 48], chest: [104, 110], waist: [90, 96] },
  '2XL': { shoulder: [48, 50], chest: [110, 118], waist: [96, 104] },
};

export function recommendSize(measurements: BodyMeasurements): SizeRecommendation {
  const sizes: ClothingSize[] = ['S', 'M', 'L', 'XL', '2XL'];
  let bestSize: ClothingSize = 'M';
  let bestScore = -Infinity;

  for (const size of sizes) {
    const range = SIZE_CHART[size];
    let score = 0;
    let checks = 0;

    if (measurements.shoulderWidthCm !== null) {
      const mid = (range.shoulder[0] + range.shoulder[1]) / 2;
      score -= Math.abs(measurements.shoulderWidthCm - mid);
      checks++;
    }
    if (measurements.chestCircumferenceCm !== null) {
      const mid = (range.chest[0] + range.chest[1]) / 2;
      score -= Math.abs(measurements.chestCircumferenceCm - mid);
      checks++;
    }
    if (measurements.waistCircumferenceCm !== null) {
      const mid = (range.waist[0] + range.waist[1]) / 2;
      score -= Math.abs(measurements.waistCircumferenceCm - mid);
      checks++;
    }

    if (checks > 0) score /= checks;

    if (score > bestScore) {
      bestScore = score;
      bestSize = size;
    }
  }

  // 피팅 설명
  const range = SIZE_CHART[bestSize];
  let fitDescription = '정사이즈';
  if (measurements.chestCircumferenceCm !== null) {
    const chestMid = (range.chest[0] + range.chest[1]) / 2;
    if (measurements.chestCircumferenceCm > chestMid + 3) fitDescription = '타이트할 수 있음';
    else if (measurements.chestCircumferenceCm < chestMid - 3) fitDescription = '약간 여유';
  }

  return {
    size: bestSize,
    confidence: Math.min(1, Math.max(0, 1 + bestScore / 10)),
    fitDescription,
  };
}
```

### 4. 의류 스케일 매핑

`frontend/src/lib/measurement/garmentScaler.ts`:

```typescript
/**
 * 측정 결과 → 의류 3D 모델 스케일 파라미터 변환.
 */
import type { BodyMeasurements, GarmentScaleParams } from '@/types/measurement';

/** 의류 모델 기준 치수 (리깅된 모델의 디자인 기준) */
interface GarmentSpec {
  refShoulderWidthCm: number;
  refHeightCm: number;
  refArmLengthCm: number;
}

const DEFAULT_GARMENT_SPEC: GarmentSpec = {
  refShoulderWidthCm: 44,   // M 사이즈 기준
  refHeightCm: 170,
  refArmLengthCm: 58,
};

export function computeGarmentScale(
  measurements: BodyMeasurements,
  spec: GarmentSpec = DEFAULT_GARMENT_SPEC
): GarmentScaleParams {
  const scaleX = measurements.shoulderWidthCm
    ? measurements.shoulderWidthCm / spec.refShoulderWidthCm
    : 1.0;

  const scaleY = measurements.heightCm / spec.refHeightCm;

  // Z축 (전후)은 X축과 비례하되 약간 감쇠
  const scaleZ = 1 + (scaleX - 1) * 0.7;

  const sleeveScale = measurements.armLengthCm
    ? measurements.armLengthCm / spec.refArmLengthCm
    : 1.0;

  return {
    scaleX: clamp(scaleX, 0.7, 1.5),
    scaleY: clamp(scaleY, 0.8, 1.3),
    scaleZ: clamp(scaleZ, 0.7, 1.5),
    sleeveScale: clamp(sleeveScale, 0.7, 1.4),
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
```

### 5. 측정 React 훅

`frontend/src/hooks/useMeasurement.ts`:

```typescript
/**
 * 신체 측정 통합 훅.
 * 포즈 랜드마크가 안정화되면 측정을 수행하고 결과를 반환한다.
 */
'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type {
  BodyMeasurements,
  MeasurementConfig,
  SizeRecommendation,
  GarmentScaleParams,
} from '@/types/measurement';
import { DEFAULT_MEASUREMENT_CONFIG } from '@/types/measurement';
import { measureBody } from '@/lib/measurement/scaleCalculator';
import { recommendSize } from '@/lib/measurement/sizeRecommender';
import { computeGarmentScale } from '@/lib/measurement/garmentScaler';

interface UseMeasurementResult {
  /** 측정 실행 */
  measure: (landmarks: NormalizedLandmark[]) => void;
  /** 최신 측정 결과 */
  measurements: BodyMeasurements | null;
  /** 사이즈 추천 */
  sizeRecommendation: SizeRecommendation | null;
  /** 의류 스케일 파라미터 */
  garmentScale: GarmentScaleParams | null;
  /** 측정 진행 중 여부 */
  isMeasuring: boolean;
  /** 설정 업데이트 */
  updateConfig: (config: Partial<MeasurementConfig>) => void;
  /** 현재 설정 */
  config: MeasurementConfig;
}

export function useMeasurement(): UseMeasurementResult {
  const [config, setConfig] = useState<MeasurementConfig>(DEFAULT_MEASUREMENT_CONFIG);
  const [measurements, setMeasurements] = useState<BodyMeasurements | null>(null);
  const [sizeRecommendation, setSizeRecommendation] = useState<SizeRecommendation | null>(null);
  const [garmentScale, setGarmentScale] = useState<GarmentScaleParams | null>(null);
  const [isMeasuring, setIsMeasuring] = useState(false);

  const stableCountRef = useRef(0);
  const prevLandmarksRef = useRef<NormalizedLandmark[] | null>(null);

  const measure = useCallback(
    (landmarks: NormalizedLandmark[]) => {
      if (landmarks.length < 33) return;

      // 포즈 안정성 체크
      if (prevLandmarksRef.current) {
        let motion = 0;
        for (let i = 0; i < 33; i++) {
          const prev = prevLandmarksRef.current[i];
          const curr = landmarks[i];
          motion += Math.abs(curr.x - prev.x) + Math.abs(curr.y - prev.y);
        }
        motion /= 33;

        if (motion < config.motionThreshold) {
          stableCountRef.current++;
        } else {
          stableCountRef.current = 0;
        }
      }
      prevLandmarksRef.current = landmarks;

      // 안정 프레임 충족 시 측정 실행
      if (stableCountRef.current >= config.stableFrameCount && !isMeasuring) {
        setIsMeasuring(true);

        const result = measureBody(
          landmarks,
          config.referenceHeightCm,
          config.weightKg,
          null, // 실루엣 (추후 통합)
        );

        const sizeRec = recommendSize(result);
        const scale = computeGarmentScale(result);

        setMeasurements(result);
        setSizeRecommendation(sizeRec);
        setGarmentScale(scale);
        setIsMeasuring(false);
        stableCountRef.current = 0;

        console.log('[Measurement] Result:', result, 'Size:', sizeRec);
      }
    },
    [config, isMeasuring]
  );

  const updateConfig = useCallback((partial: Partial<MeasurementConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  }, []);

  return {
    measure,
    measurements,
    sizeRecommendation,
    garmentScale,
    isMeasuring,
    updateConfig,
    config,
  };
}
```

### 6. 측정 결과 표시 컴포넌트

`frontend/src/components/measurement/MeasurementPanel.tsx`:

```typescript
/**
 * 측정 결과 및 사이즈 추천 표시 패널.
 */
'use client';

import type { BodyMeasurements, SizeRecommendation } from '@/types/measurement';

interface MeasurementPanelProps {
  measurements: BodyMeasurements | null;
  sizeRecommendation: SizeRecommendation | null;
  referenceHeight: number;
  onHeightChange: (cm: number) => void;
  weight: number | null;
  onWeightChange: (kg: number | null) => void;
  onMeasure: () => void;
  isMeasuring: boolean;
}

export function MeasurementPanel({
  measurements,
  sizeRecommendation,
  referenceHeight,
  onHeightChange,
  weight,
  onWeightChange,
  onMeasure,
  isMeasuring,
}: MeasurementPanelProps) {
  return (
    <div className="bg-gray-900/90 text-white p-4 rounded-lg w-64 space-y-3 text-sm">
      <h3 className="font-bold text-base border-b border-gray-700 pb-2">Body Measurement</h3>

      {/* 입력 */}
      <div className="space-y-2">
        <label className="block">
          <span className="text-gray-400 text-xs">Height (cm)</span>
          <input
            type="number"
            value={referenceHeight}
            onChange={(e) => onHeightChange(Number(e.target.value))}
            className="w-full mt-1 px-2 py-1 bg-gray-800 rounded text-white text-sm"
            min={100}
            max={250}
          />
        </label>
        <label className="block">
          <span className="text-gray-400 text-xs">Weight (kg, optional)</span>
          <input
            type="number"
            value={weight ?? ''}
            onChange={(e) => onWeightChange(e.target.value ? Number(e.target.value) : null)}
            className="w-full mt-1 px-2 py-1 bg-gray-800 rounded text-white text-sm"
            min={20}
            max={300}
          />
        </label>
      </div>

      <button
        onClick={onMeasure}
        disabled={isMeasuring}
        className="w-full py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 rounded text-sm font-medium"
      >
        {isMeasuring ? 'Measuring...' : 'Measure Now'}
      </button>

      {/* 결과 */}
      {measurements && (
        <div className="space-y-1 border-t border-gray-700 pt-2">
          <Row label="Shoulder" value={measurements.shoulderWidthCm} unit="cm" />
          <Row label="Chest" value={measurements.chestCircumferenceCm} unit="cm" />
          <Row label="Waist" value={measurements.waistCircumferenceCm} unit="cm" />
          <Row label="Hip" value={measurements.hipWidthCm} unit="cm" />
          <Row label="Arm" value={measurements.armLengthCm} unit="cm" />
          <Row label="Torso" value={measurements.torsoLengthCm} unit="cm" />
        </div>
      )}

      {/* 사이즈 추천 */}
      {sizeRecommendation && (
        <div className="border-t border-gray-700 pt-2">
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold text-blue-400">
              {sizeRecommendation.size}
            </span>
            <span className="text-xs text-gray-400">
              {sizeRecommendation.fitDescription}
            </span>
          </div>
          <div className="text-xs text-gray-500 mt-1">
            Confidence: {(sizeRecommendation.confidence * 100).toFixed(0)}%
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, unit }: { label: string; value: number | null; unit: string }) {
  return (
    <div className="flex justify-between text-xs">
      <span className="text-gray-400">{label}</span>
      <span>{value !== null ? `${value} ${unit}` : '-'}</span>
    </div>
  );
}
```

## 생성/수정 파일 목록

```
frontend/src/
├── types/
│   └── measurement.ts                (신규)
├── lib/measurement/
│   ├── scaleCalculator.ts            (신규)
│   ├── sizeRecommender.ts            (신규)
│   └── garmentScaler.ts              (신규)
├── hooks/
│   └── useMeasurement.ts             (신규)
└── components/measurement/
    └── MeasurementPanel.tsx           (신규)
```

## 검증 체크리스트

- [ ] TypeScript 컴파일 에러 없음
- [ ] `measureBody()` 함수가 랜드마크 + 키 입력 → 신체 치수 출력
- [ ] BMI 보정 계수가 연속 보간으로 동작
- [ ] `recommendSize()`가 측정값 → S/M/L/XL/2XL 추천
- [ ] `computeGarmentScale()`가 측정값 → 3D 스케일 파라미터 반환
- [ ] `useMeasurement` 훅이 안정 프레임 감지 후 자동 측정
- [ ] `MeasurementPanel`에 키/체중 입력, 측정 버튼, 결과 표시
- [ ] 사이즈 추천 결과에 신뢰도와 피팅 설명 포함

## 주의사항
- 키포인트 기반 측정은 관절 중심을 추적하므로 실제 체표면보다 좁게 측정된다 (어깨 -17%, 엉덩이 -54% — GT 벤치마크 결과). 실루엣 기반 보정이 향후 필요하다.
- `computeScale`의 정확도는 사용자가 입력한 `referenceHeightCm`에 전적으로 의존한다. 부정확한 키 입력 = 모든 측정값 비례 오차.
- `stableFrameCount` 파라미터로 측정 안정성과 반응 속도를 트레이드오프한다. 높으면 정확하지만 느리고, 낮으면 빠르지만 떨릴 수 있다.
- 원본 `measurement/contract_api/service.py`의 전체 로직을 포팅하지 않는다. 프로토타입에 필요한 핵심 추정 로직만 가져온다.
