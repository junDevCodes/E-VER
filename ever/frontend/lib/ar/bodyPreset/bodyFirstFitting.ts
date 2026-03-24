import { DEFAULT_GARMENT_SPEC, type GarmentSpec } from '@/lib/ar/measurement/garmentScaler';
import type { FitType } from '@/lib/ar/stores/fitSlice';
import type {
  BodyMeasurements,
  BodyMorphResult,
  BodyPresetSelection,
  GarmentScaleParams,
} from '@/types/ar-measurement';

const MIN_SCALE_X = 0.82;
const MAX_SCALE_X = 2.1;
const MIN_SCALE_Y = 0.85;
const MAX_SCALE_Y = 1.8;
const MIN_SCALE_Z = 0.84;
const MAX_SCALE_Z = 2.1;
const MIN_SLEEVE_SCALE = 0.8;
const MAX_SLEEVE_SCALE = 1.7;
const MIN_EASE_SCALE = 1;
const MAX_EASE_SCALE = 1.25;

const IDENTITY_GARMENT_SCALE: GarmentScaleParams = {
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  sleeveScale: 1,
  fitEaseScale: 1.02,
};

const NEUTRAL_GARMENT_MULTIPLIER: GarmentScaleParams = {
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  sleeveScale: 1,
  fitEaseScale: 1,
};

const FIT_TYPE_FACTORS: Record<FitType, { x: number; y: number; z: number; ease: number }> = {
  slim: { x: 0.95, y: 0.95, z: 1, ease: 0.99 },
  regular: { x: 1, y: 1, z: 1, ease: 1 },
  oversize: { x: 1.08, y: 1.08, z: 1.02, ease: 1.03 },
};

const SILHOUETTE_FACTORS: Record<string, { width: number; shoulder: number }> = {
  narrow: { width: 0.97, shoulder: 0.97 },
  balanced: { width: 1, shoulder: 1 },
  broad: { width: 1.03, shoulder: 1.04 },
};

const PROFILE_FACTORS: Record<string, { depth: number; vertical: number; hip: number }> = {
  tapered: { depth: 0.98, vertical: 0.995, hip: 0.99 },
  balanced: { depth: 1, vertical: 1, hip: 1 },
  full: { depth: 1.04, vertical: 1.015, hip: 1.03 },
};

export interface BodyFirstFittingParams {
  measurements: BodyMeasurements | null;
  measurementScale: GarmentScaleParams | null;
  presetSelection: BodyPresetSelection | null;
  fitType?: FitType;
  garmentScaleHint?: number | null;
  spec?: GarmentSpec;
}

export interface BodyFirstFittingResult {
  scale: GarmentScaleParams;
  morph: BodyMorphResult | null;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function computeRatio(
  measured: number | null | undefined,
  reference: number | null | undefined,
  minimum: number,
  maximum: number,
): number {
  if (!measured || !reference || reference <= 0) {
    return 1;
  }

  return clamp(measured / reference, minimum, maximum);
}

function computeRatioWithEase(
  measured: number | null | undefined,
  reference: number,
  ease: number,
  minimum: number,
  maximum: number,
): number {
  if (!measured || reference <= 0) {
    return 1;
  }

  return clamp((measured + ease) / reference, minimum, maximum);
}

function getSilhouetteFactors(presetSelection: BodyPresetSelection | null): {
  width: number;
  shoulder: number;
} {
  return SILHOUETTE_FACTORS[
    presetSelection?.taxonomy.upperBodySilhouette ?? 'balanced'
  ] ?? SILHOUETTE_FACTORS.balanced;
}

function getProfileFactors(presetSelection: BodyPresetSelection | null): {
  depth: number;
  vertical: number;
  hip: number;
} {
  return PROFILE_FACTORS[
    presetSelection?.taxonomy.torsoOrPelvisProfile ?? 'balanced'
  ] ?? PROFILE_FACTORS.balanced;
}

function hasPresetMetrics(presetSelection: BodyPresetSelection | null): boolean {
  if (!presetSelection) {
    return false;
  }

  const { metrics } = presetSelection;
  return Boolean(
    metrics.heightCm ||
      metrics.chestCm ||
      metrics.waistCm ||
      metrics.shoulderWidthCm ||
      metrics.armLengthCm ||
      metrics.torsoLengthCm ||
      metrics.neckToHipCm,
  );
}

function computePresetAnchorScale(
  presetSelection: BodyPresetSelection,
  spec: GarmentSpec,
): GarmentScaleParams {
  const { metrics } = presetSelection;
  const silhouette = getSilhouetteFactors(presetSelection);
  const profile = getProfileFactors(presetSelection);
  const widthScale =
    Math.max(
      computeRatioWithEase(
        metrics.shoulderWidthCm,
        spec.refShoulderWidthCm,
        spec.shoulderEaseCm * 0.55,
        0.88,
        1.3,
      ),
      computeRatioWithEase(
        metrics.chestCm,
        spec.refChestCircumferenceCm,
        spec.chestEaseCm * 0.35,
        0.9,
        1.34,
      ),
      computeRatioWithEase(
        metrics.waistCm,
        spec.refWaistCircumferenceCm,
        spec.waistEaseCm * 0.3,
        0.9,
        1.3,
      ),
    ) * silhouette.width;
  const heightScale =
    Math.max(
      computeRatio(metrics.heightCm, spec.refHeightCm, 0.9, 1.18),
      computeRatioWithEase(
        metrics.torsoLengthCm ?? metrics.neckToHipCm,
        spec.refTorsoLengthCm,
        spec.torsoEaseCm * 0.2,
        0.9,
        1.16,
      ),
    ) * profile.vertical;
  const depthScale =
    Math.max(
      computeRatioWithEase(
        metrics.chestCm,
        spec.refChestCircumferenceCm,
        spec.chestEaseCm * 0.15,
        0.9,
        1.34,
      ),
      computeRatioWithEase(
        metrics.waistCm,
        spec.refWaistCircumferenceCm,
        spec.waistEaseCm * 0.1,
        0.9,
        1.28,
      ),
    ) * profile.depth;

  return {
    scaleX: clamp(widthScale, MIN_SCALE_X, MAX_SCALE_X),
    scaleY: clamp(heightScale, MIN_SCALE_Y, MAX_SCALE_Y),
    scaleZ: clamp(depthScale, MIN_SCALE_Z, MAX_SCALE_Z),
    sleeveScale: clamp(
      computeRatio(metrics.armLengthCm, spec.refArmLengthCm, 0.9, 1.16),
      MIN_SLEEVE_SCALE,
      MAX_SLEEVE_SCALE,
    ),
    fitEaseScale: clamp(
      spec.fitEaseScale * (silhouette.width * 0.5 + profile.depth * 0.5),
      MIN_EASE_SCALE,
      MAX_EASE_SCALE,
    ),
  };
}

/** hip 계측 계약이 아직 width/circumference로 분리되지 않아 waist/profile proxy를 사용한다. */
export function deriveBodyMorphResult(
  measurements: BodyMeasurements,
  presetSelection: BodyPresetSelection,
): BodyMorphResult {
  const { metrics } = presetSelection;
  const silhouette = getSilhouetteFactors(presetSelection);
  const profile = getProfileFactors(presetSelection);
  const shoulderScale =
    computeRatio(
      measurements.shoulderWidthCm,
      metrics.shoulderWidthCm,
      0.9,
      1.14,
    ) * silhouette.shoulder;
  const chestScale = computeRatio(
    measurements.chestCircumferenceCm,
    metrics.chestCm,
    0.9,
    1.15,
  );
  const waistScale = computeRatio(
    measurements.waistCircumferenceCm,
    metrics.waistCm,
    0.9,
    1.15,
  );
  const torsoScale = computeRatio(
    measurements.torsoLengthCm,
    metrics.torsoLengthCm ?? metrics.neckToHipCm,
    0.9,
    1.14,
  );
  const hipScale = clamp(waistScale * 0.6 + profile.hip * 0.4, 0.92, 1.14);

  return {
    torsoScale,
    chestScale,
    waistScale,
    hipScale,
    shoulderAdjust: clamp(shoulderScale - 1, -0.12, 0.12),
    postureAdjust: 'neutral',
  };
}

function computeResidualGarmentScale(
  measurements: BodyMeasurements,
  presetSelection: BodyPresetSelection,
  morph: BodyMorphResult,
): GarmentScaleParams {
  const profile = getProfileFactors(presetSelection);
  const shoulderScale = clamp(1 + morph.shoulderAdjust, 0.92, 1.14);
  const widthScale =
    shoulderScale * 0.3 + morph.chestScale * 0.45 + morph.waistScale * 0.25;
  const depthScale =
    morph.chestScale * 0.45 + morph.waistScale * 0.25 + morph.hipScale * 0.3;
  const sleeveScale = computeRatio(
    measurements.armLengthCm,
    presetSelection.metrics.armLengthCm,
    0.9,
    1.16,
  );
  const easePeak = Math.max(morph.chestScale, morph.waistScale, morph.hipScale);

  return {
    scaleX: clamp(widthScale, 0.92, 1.16),
    scaleY: clamp(morph.torsoScale * profile.vertical, 0.92, 1.14),
    scaleZ: clamp(depthScale * profile.depth, 0.92, 1.18),
    sleeveScale: clamp(sleeveScale, MIN_SLEEVE_SCALE, MAX_SLEEVE_SCALE),
    fitEaseScale: clamp(1 + (easePeak - 1) * 0.22, 0.99, 1.08),
  };
}

function applyGarmentScaleHint(
  scale: GarmentScaleParams,
  garmentScaleHint?: number | null,
): GarmentScaleParams {
  if (!garmentScaleHint || !Number.isFinite(garmentScaleHint) || garmentScaleHint <= 0) {
    return scale;
  }

  const hint = clamp(garmentScaleHint, 0.88, 1.2);
  const verticalHint = 1 + (hint - 1) * 0.35;

  return {
    scaleX: clamp(scale.scaleX * hint, MIN_SCALE_X, MAX_SCALE_X),
    scaleY: clamp(scale.scaleY * verticalHint, MIN_SCALE_Y, MAX_SCALE_Y),
    scaleZ: clamp(scale.scaleZ * hint, MIN_SCALE_Z, MAX_SCALE_Z),
    sleeveScale: clamp(scale.sleeveScale * verticalHint, MIN_SLEEVE_SCALE, MAX_SLEEVE_SCALE),
    fitEaseScale: clamp(scale.fitEaseScale * hint, MIN_EASE_SCALE, MAX_EASE_SCALE),
  };
}

function applyFitTypeFactors(
  scale: GarmentScaleParams,
  fitType: FitType,
): GarmentScaleParams {
  const factors = FIT_TYPE_FACTORS[fitType];

  return {
    scaleX: clamp(scale.scaleX * factors.x, MIN_SCALE_X, MAX_SCALE_X),
    scaleY: clamp(scale.scaleY * factors.y, MIN_SCALE_Y, MAX_SCALE_Y),
    scaleZ: clamp(scale.scaleZ * factors.z, MIN_SCALE_Z, MAX_SCALE_Z),
    sleeveScale: scale.sleeveScale,
    fitEaseScale: clamp(scale.fitEaseScale * factors.ease, MIN_EASE_SCALE, MAX_EASE_SCALE),
  };
}

function multiplyGarmentScales(
  base: GarmentScaleParams,
  multiplier: GarmentScaleParams,
): GarmentScaleParams {
  return {
    scaleX: clamp(base.scaleX * multiplier.scaleX, MIN_SCALE_X, MAX_SCALE_X),
    scaleY: clamp(base.scaleY * multiplier.scaleY, MIN_SCALE_Y, MAX_SCALE_Y),
    scaleZ: clamp(base.scaleZ * multiplier.scaleZ, MIN_SCALE_Z, MAX_SCALE_Z),
    sleeveScale: clamp(
      base.sleeveScale * multiplier.sleeveScale,
      MIN_SLEEVE_SCALE,
      MAX_SLEEVE_SCALE,
    ),
    fitEaseScale: clamp(
      base.fitEaseScale * multiplier.fitEaseScale,
      MIN_EASE_SCALE,
      MAX_EASE_SCALE,
    ),
  };
}

export function computeBodyFirstFitting({
  measurements,
  measurementScale,
  presetSelection,
  fitType = 'regular',
  garmentScaleHint = null,
  spec = DEFAULT_GARMENT_SPEC,
}: BodyFirstFittingParams): BodyFirstFittingResult {
  const hasPresetAnchor = hasPresetMetrics(presetSelection);
  const anchorScale =
    hasPresetAnchor && presetSelection
      ? computePresetAnchorScale(presetSelection, spec)
      : measurementScale ?? IDENTITY_GARMENT_SCALE;
  const morph =
    hasPresetAnchor && presetSelection && measurements
      ? deriveBodyMorphResult(measurements, presetSelection)
      : null;
  const residualScale =
    measurements && presetSelection && morph
      ? computeResidualGarmentScale(measurements, presetSelection, morph)
      : NEUTRAL_GARMENT_MULTIPLIER;
  const fittedScale = applyFitTypeFactors(
    applyGarmentScaleHint(
      multiplyGarmentScales(anchorScale, residualScale),
      garmentScaleHint,
    ),
    fitType,
  );

  return {
    scale: fittedScale,
    morph,
  };
}
