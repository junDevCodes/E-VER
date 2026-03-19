import type { BodyMeasurements, GarmentScaleParams } from '@/types/measurement';

/** 의류 모델 기준 치수와 기본 여유치이다. */
export interface GarmentSpec {
  refShoulderWidthCm: number;
  refHeightCm: number;
  refArmLengthCm: number;
  refChestCircumferenceCm: number;
  refWaistCircumferenceCm: number;
  refHipWidthCm: number;
  refTorsoLengthCm: number;
  shoulderEaseCm: number;
  chestEaseCm: number;
  waistEaseCm: number;
  hipEaseCm: number;
  torsoEaseCm: number;
  armEaseCm: number;
  fitEaseScale: number;
}

export const DEFAULT_GARMENT_SPEC: GarmentSpec = {
  refShoulderWidthCm: 44,
  refHeightCm: 170,
  refArmLengthCm: 58,
  refChestCircumferenceCm: 96,
  refWaistCircumferenceCm: 84,
  refHipWidthCm: 36,
  refTorsoLengthCm: 52,
  shoulderEaseCm: 4.5,
  chestEaseCm: 10,
  waistEaseCm: 8,
  hipEaseCm: 5,
  torsoEaseCm: 2.5,
  armEaseCm: 2,
  fitEaseScale: 1.03,
};

/** 기준 치수 대비 여유치를 포함한 스케일 비율을 계산한다. */
function computeRelaxedScale(
  measurement: number | null,
  reference: number,
  easeCm: number,
): number {
  if (!measurement || reference <= 0) {
    return 1;
  }

  return (measurement + easeCm) / reference;
}

/** 측정값을 의류 스케일 파라미터로 변환한다. */
export function computeGarmentScale(
  measurements: BodyMeasurements,
  spec: GarmentSpec = DEFAULT_GARMENT_SPEC,
): GarmentScaleParams {
  const shoulderScale = computeRelaxedScale(
    measurements.shoulderWidthCm,
    spec.refShoulderWidthCm,
    spec.shoulderEaseCm,
  );
  const chestScale = computeRelaxedScale(
    measurements.chestCircumferenceCm,
    spec.refChestCircumferenceCm,
    spec.chestEaseCm,
  );
  const waistScale = computeRelaxedScale(
    measurements.waistCircumferenceCm,
    spec.refWaistCircumferenceCm,
    spec.waistEaseCm,
  );
  const hipScale = computeRelaxedScale(
    measurements.hipWidthCm,
    spec.refHipWidthCm,
    spec.hipEaseCm,
  );
  const torsoScale = computeRelaxedScale(
    measurements.torsoLengthCm,
    spec.refTorsoLengthCm,
    spec.torsoEaseCm,
  );
  const heightScale =
    spec.refHeightCm > 0 ? measurements.heightCm / spec.refHeightCm : 1;
  const sleeveScale = computeRelaxedScale(
    measurements.armLengthCm,
    spec.refArmLengthCm,
    spec.armEaseCm,
  );

  const widthScale = Math.max(shoulderScale, chestScale, hipScale);
  const depthScale = Math.max(chestScale, waistScale, hipScale * 0.98);
  const verticalScale = Math.max(heightScale, torsoScale, widthScale * 0.94);

  return {
    scaleX: clamp(widthScale, 0.82, 1.85),
    scaleY: clamp(verticalScale, 0.85, 1.55),
    scaleZ: clamp(depthScale, 0.84, 1.9),
    sleeveScale: clamp(sleeveScale, 0.8, 1.55),
    fitEaseScale: clamp(spec.fitEaseScale, 1, 1.2),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
