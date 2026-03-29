import { describe, expect, it } from 'vitest';

import { getShowcaseColorVariants } from '@/components/showcase/data';
import { formatFitDescription } from '@/lib/ar/measurement/measurementMetadata';
import {
  clampRecommendationSize,
  compareSelectedSizeToRecommendation,
  formatMeasurementValue,
  hasCoreMeasurements,
} from '@/lib/showcase/fitRecommendation';
import {
  recommendShowcaseSize,
  resolveShowcaseSizeRecommendation,
} from '@/lib/showcase/sizeRecommender';

describe('showcase fit recommendation', () => {
  const liveMeasurements = {
    heightCm: 170,
    shoulderWidthCm: 43.5,
    chestCircumferenceCm: 95,
    waistCircumferenceCm: 80,
    hipWidthCm: null,
    armLengthCm: null,
    legLengthCm: null,
    torsoLengthCm: null,
    accuracyGrade: 'estimate' as const,
    confidenceScore: 0.6,
    measurementMethod: 'keypoint' as const,
    measuredAt: null,
  };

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

  it('SDK 영문 핏 설명을 쇼케이스 한글 문구로 정규화한다', () => {
    expect(formatFitDescription('true-to-size')).toBe('정사이즈 권장');
    expect(formatFitDescription('slim')).toBe('타이트할 수 있음');
    expect(formatFitDescription('relaxed')).toBe('약간 여유');
  });

  it('동일 색상 중복 variant는 현재 상품 기준으로 하나만 노출한다', () => {
    const variants = getShowcaseColorVariants('oversized-logo-hoodie');

    expect(variants).toHaveLength(5);
    expect(variants[0]?.slug).toBe('oversized-logo-hoodie');
    expect(new Set(variants.map((variant) => variant.color)).size).toBe(variants.length);
  });

  it('SDK 추천이 있으면 기존 SDK 결과를 우선 사용한다', () => {
    const sdkRecommendation = {
      size: 'L' as const,
      confidence: 0.91,
      fitDescription: 'slim',
    };

    expect(
      resolveShowcaseSizeRecommendation(liveMeasurements, () => sdkRecommendation),
    ).toEqual(sdkRecommendation);
  });

  it('SDK 추천이 실패하면 쇼케이스 fallback 추천으로 안전하게 내려간다', () => {
    expect(
      resolveShowcaseSizeRecommendation(liveMeasurements, () => {
        throw new Error('sdk failed');
      }),
    ).toEqual(recommendShowcaseSize(liveMeasurements));
  });
});
