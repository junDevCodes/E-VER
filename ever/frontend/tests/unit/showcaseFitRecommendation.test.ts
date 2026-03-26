import { describe, expect, it } from 'vitest';

import {
  clampRecommendationSize,
  compareSelectedSizeToRecommendation,
  formatMeasurementValue,
  hasCoreMeasurements,
} from '@/lib/showcase/fitRecommendation';

describe('showcase fit recommendation', () => {
  it('2XL 추천은 쇼케이스 최대 옵션인 XL로 보정한다', () => {
    expect(clampRecommendationSize('2XL')).toBe('XL');
  });

  it('현재 선택이 추천보다 작으면 타이트 경고를 준다', () => {
    const comparison = compareSelectedSizeToRecommendation('M', 'XL');

    expect(comparison.matchesRecommendation).toBe(false);
    expect(comparison.badge).toBe('현재 선택이 더 작음');
    expect(comparison.description).toContain('타이트');
  });

  it('핵심 측정값이 하나라도 있으면 유효한 측정으로 본다', () => {
    expect(
      hasCoreMeasurements({
        heightCm: 170,
        shoulderWidthCm: 44.5,
        chestCircumferenceCm: null,
        waistCircumferenceCm: null,
        hipWidthCm: null,
        armLengthCm: null,
        legLengthCm: null,
        torsoLengthCm: null,
        accuracyGrade: 'estimate',
        confidenceScore: 0.4,
        measurementMethod: 'keypoint',
        measuredAt: null,
      }),
    ).toBe(true);
  });

  it('측정값 포맷은 소수 첫째 자리 cm를 유지한다', () => {
    expect(formatMeasurementValue(44.37)).toBe('44.4 cm');
    expect(formatMeasurementValue(null)).toBe('-');
  });
});
