import {
  resolveApiAssetUrl,
  type BodyPresetGender,
  type BodyPresetMatchRequest,
  type BodyPresetSummary,
} from '@/lib/api';
import type { BodyMeasurements, BodyPresetSelection } from '@/types/measurement';

const DEFAULT_SIZE_BAND = 'M';
export const FIXED_BODY_PRESET_ID = 'rigged_avatar';

export function normalizeBodyPresetGender(value?: string | null): BodyPresetGender {
  return value === 'female' ? 'female' : 'male';
}

export function buildBodyPresetAssetUrl(_presetId: string): string {
  return resolveApiAssetUrl(`/assets/body-presets/${FIXED_BODY_PRESET_ID}.glb`);
}

export function getDefaultBodyPresetId(_gender: BodyPresetGender): string {
  return FIXED_BODY_PRESET_ID;
}

export function ensureBodyPresetModelUrl(
  preset: BodyPresetSummary,
): BodyPresetSummary {
  if (preset.modelUrl) {
    return preset;
  }

  return {
    ...preset,
    modelUrl: buildBodyPresetAssetUrl(preset.presetId),
  };
}

export function pickDefaultBodyPreset(
  presets: BodyPresetSummary[],
): BodyPresetSummary | null {
  if (presets.length === 0) {
    return null;
  }

  const preferredMedium = presets.find((preset) => preset.sizeBand === DEFAULT_SIZE_BAND);
  if (preferredMedium) {
    return ensureBodyPresetModelUrl(preferredMedium);
  }

  return ensureBodyPresetModelUrl(presets[Math.floor(presets.length / 2)]);
}

export function createFallbackBodyPresetSelection(
  gender: BodyPresetGender,
): BodyPresetSelection {
  const presetId = getDefaultBodyPresetId(gender);

  return {
    id: null,
    presetId,
    label: `${gender === 'female' ? '여성' : '남성'} 기본 ${DEFAULT_SIZE_BAND}`,
    modelUrl: buildBodyPresetAssetUrl(presetId),
    gender,
    source: 'fallback',
    taxonomy: {
      sizeBand: DEFAULT_SIZE_BAND,
      upperBodySilhouette: 'balanced',
      torsoOrPelvisProfile: 'balanced',
    },
    metrics: {
      heightCm: null,
      chestCm: null,
      waistCm: null,
      hipCm: null,
      shoulderWidthCm: null,
      armLengthCm: null,
      inseamCm: null,
      torsoLengthCm: null,
      neckToHipCm: null,
    },
  };
}

export function toBodyPresetSelection(
  preset: BodyPresetSummary,
  source: BodyPresetSelection['source'],
): BodyPresetSelection {
  const normalizedPreset = ensureBodyPresetModelUrl(preset);
  return {
    id: normalizedPreset.id,
    presetId: normalizedPreset.presetId,
    label: `${normalizedPreset.baseGender === 'female' ? '여성' : '남성'} ${normalizedPreset.sizeBand}`,
    modelUrl: normalizedPreset.modelUrl,
    gender: normalizedPreset.baseGender,
    source,
    taxonomy: {
      sizeBand: normalizedPreset.sizeBand,
      upperBodySilhouette: normalizedPreset.upperBodySilhouette,
      torsoOrPelvisProfile: normalizedPreset.torsoOrPelvisProfile,
    },
    metrics: {
      heightCm: normalizedPreset.heightCm,
      chestCm: normalizedPreset.chestCm,
      waistCm: normalizedPreset.waistCm,
      hipCm: normalizedPreset.hipCm,
      shoulderWidthCm: normalizedPreset.shoulderWidthCm,
      armLengthCm: normalizedPreset.armLengthCm,
      inseamCm: normalizedPreset.inseamCm,
      torsoLengthCm: normalizedPreset.torsoLengthCm,
      neckToHipCm: normalizedPreset.neckToHipCm,
    },
  };
}

export function buildBodyPresetMatchRequest(
  measurements: BodyMeasurements,
  gender: BodyPresetGender,
): BodyPresetMatchRequest {
  const payload: BodyPresetMatchRequest = {
    gender,
  };

  if (Number.isFinite(measurements.heightCm)) {
    payload.height_cm = measurements.heightCm;
  }
  if (measurements.chestCircumferenceCm !== null) {
    payload.chest_cm = measurements.chestCircumferenceCm;
  }
  if (measurements.waistCircumferenceCm !== null) {
    payload.waist_cm = measurements.waistCircumferenceCm;
  }
  if (measurements.shoulderWidthCm !== null) {
    payload.shoulder_width_cm = measurements.shoulderWidthCm;
  }

  return payload;
}
