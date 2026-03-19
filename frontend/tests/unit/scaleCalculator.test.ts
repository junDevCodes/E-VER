import { describe, expect, it } from 'vitest';

import {
  computeScale,
  computeBmiCorrectionFactor,
  measureBody,
} from '@/lib/measurement/scaleCalculator';
import { recommendSize } from '@/lib/measurement/sizeRecommender';
import { createLandmarks, createMeasurements } from '@general/fixtures';
import { LANDMARK } from '@/types/pose';

describe('scaleCalculator', () => {
  it('키 170cm 기준 스케일을 계산해야 한다', () => {
    const landmarks = createLandmarks({
      [LANDMARK.NOSE]: { x: 0.5, y: 0.2 },
      [LANDMARK.LEFT_EYE]: { x: 0.47, y: 0.25 },
      [LANDMARK.LEFT_ANKLE]: { x: 0.45, y: 0.95 },
      [LANDMARK.RIGHT_ANKLE]: { x: 0.55, y: 0.95 },
    });

    expect(computeScale(landmarks, 170, 1000)).toBeCloseTo(0.2);
  });

  it('BMI 보정 계수가 허용 범위 안에 있어야 한다', () => {
    const factor = computeBmiCorrectionFactor(24);

    expect(factor).toBeGreaterThanOrEqual(0.8);
    expect(factor).toBeLessThanOrEqual(0.96);
  });

  it('사이즈 추천이 S M L 중 하나로 매핑되어야 한다', () => {
    const recommendation = recommendSize(createMeasurements());

    expect(recommendation).not.toBeNull();
    expect(['S', 'M', 'L']).toContain(recommendation?.size);
  });

  it('신체 측정값이 계산 가능하면 주요 치수를 반환해야 한다', () => {
    const landmarks = createLandmarks({
      [LANDMARK.NOSE]: { x: 0.5, y: 0.2 },
      [LANDMARK.LEFT_EYE]: { x: 0.47, y: 0.25 },
      [LANDMARK.LEFT_SHOULDER]: { x: 0.4, y: 0.32 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.6, y: 0.32 },
      [LANDMARK.LEFT_ELBOW]: { x: 0.35, y: 0.46 },
      [LANDMARK.RIGHT_ELBOW]: { x: 0.65, y: 0.46 },
      [LANDMARK.LEFT_WRIST]: { x: 0.3, y: 0.61 },
      [LANDMARK.RIGHT_WRIST]: { x: 0.7, y: 0.61 },
      [LANDMARK.LEFT_HIP]: { x: 0.44, y: 0.58 },
      [LANDMARK.RIGHT_HIP]: { x: 0.56, y: 0.58 },
      [LANDMARK.LEFT_KNEE]: { x: 0.44, y: 0.76 },
      [LANDMARK.RIGHT_KNEE]: { x: 0.56, y: 0.76 },
      [LANDMARK.LEFT_ANKLE]: { x: 0.44, y: 0.95 },
      [LANDMARK.RIGHT_ANKLE]: { x: 0.56, y: 0.95 },
    });

    const result = measureBody(
      landmarks,
      170,
      65,
      {
        shoulderWidthPx: 230,
        chestWidthPx: 240,
        waistWidthPx: 190,
        hipWidthPx: 210,
      },
      1000,
      1000,
    );

    expect(result.heightCm).toBe(170);
    expect(result.shoulderWidthCm).toBeGreaterThan(0);
    expect(result.chestCircumferenceCm).toBeGreaterThan(0);
    expect(result.waistCircumferenceCm).toBeGreaterThan(0);
    expect(result.armLengthCm).toBeGreaterThan(0);
    expect(result.legLengthCm).toBeGreaterThan(0);
    expect(result.accuracyGrade).toBe('standard');
    expect(result.confidenceScore).toBeGreaterThan(0.8);
    expect(result.measurementMethod).toBe('silhouette_bmi');
  });

  it('측정 스케일을 구할 수 없으면 null 치수를 반환해야 한다', () => {
    const landmarks = createLandmarks({
      [LANDMARK.NOSE]: { visibility: 0 },
      [LANDMARK.LEFT_EYE]: { visibility: 0 },
      [LANDMARK.LEFT_ANKLE]: { visibility: 0 },
      [LANDMARK.RIGHT_ANKLE]: { visibility: 0 },
    });

    const result = measureBody(landmarks, 170);

    expect(result.heightCm).toBe(170);
    expect(result.shoulderWidthCm).toBeNull();
    expect(result.chestCircumferenceCm).toBeNull();
    expect(result.waistCircumferenceCm).toBeNull();
    expect(result.accuracyGrade).toBe('estimate');
    expect(result.confidenceScore).toBe(0);
    expect(result.measurementMethod).toBe('keypoint');
  });
});
