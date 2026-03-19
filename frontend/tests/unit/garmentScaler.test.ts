import { describe, expect, it } from 'vitest';

import { computeGarmentScale } from '@/lib/measurement/garmentScaler';
import { createMeasurements } from '@general/fixtures';

describe('garmentScaler', () => {
  it('여유치를 포함한 의류 스케일을 계산해야 한다', () => {
    const result = computeGarmentScale(
      createMeasurements({
        heightCm: 175,
        shoulderWidthCm: 46,
        chestCircumferenceCm: 104,
        waistCircumferenceCm: 90,
        hipWidthCm: 38,
        armLengthCm: 60,
        torsoLengthCm: 54,
      }),
    );

    expect(result.scaleX).toBeGreaterThan(1.05);
    expect(result.scaleY).toBeGreaterThan(1.02);
    expect(result.scaleZ).toBeGreaterThan(1.05);
    expect(result.sleeveScale).toBeGreaterThan(1.02);
    expect(result.fitEaseScale).toBeGreaterThan(1);
  });

  it('일부 치수가 비어도 기본 스케일을 유지해야 한다', () => {
    const result = computeGarmentScale(
      createMeasurements({
        shoulderWidthCm: null,
        chestCircumferenceCm: null,
        waistCircumferenceCm: null,
        hipWidthCm: null,
        armLengthCm: null,
        torsoLengthCm: null,
      }),
    );

    expect(result.scaleX).toBeCloseTo(1);
    expect(result.scaleY).toBeCloseTo(1);
    expect(result.scaleZ).toBeCloseTo(1);
    expect(result.sleeveScale).toBeCloseTo(1);
    expect(result.fitEaseScale).toBeGreaterThan(1);
  });
});
