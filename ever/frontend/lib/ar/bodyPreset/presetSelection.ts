import {
  resolveApiAssetUrl,
  type BodyPresetGender,
  type BodyPresetMatchRequest,
  type BodyPresetSummary,
} from '@/lib/ar/api';
import type { BodyMeasurements, BodyPresetSelection } from '@/types/ar-measurement';

const DEFAULT_SIZE_BAND = 'M';
export const DEFAULT_MALE_BODY_PRESET_ID = 'male-m-balanced-balanced';
export const DEFAULT_FEMALE_BODY_PRESET_ID = 'female-m-balanced-balanced';
export const LEGACY_RIGGED_BODY_PRESET_ID = 'rigged_avatar';
const BODY_PRESET_RENDER_MODE = process.env.NEXT_PUBLIC_BODY_PRESET_RENDER_MODE ?? 'rigged_avatar';

export function normalizeBodyPresetGender(value?: string | null): BodyPresetGender {
  return value === 'female' ? 'female' : 'male';
}

export function buildBodyPresetAssetUrl(presetId: string): string {
  const legacyRiggedAssetUrl = resolveApiAssetUrl(
    `/assets/body-presets/${LEGACY_RIGGED_BODY_PRESET_ID}.glb`,
  );

  // 현재 서비스는 rigged_avatar 단일 바디를 렌더링 자산으로 사용한다.
  // 추후 12개 body preset 자산이 준비되면 env 전환만으로 preset 개별 GLB를 사용한다.
  if (
    presetId === LEGACY_RIGGED_BODY_PRESET_ID ||
    BODY_PRESET_RENDER_MODE !== 'preset-native'
  ) {
    return legacyRiggedAssetUrl;
  }

  return resolveApiAssetUrl(`/assets/body-presets/archive/${presetId}.glb`);
}

export function getDefaultBodyPresetId(gender: BodyPresetGender): string {
  return gender === 'female'
    ? DEFAULT_FEMALE_BODY_PRESET_ID
    : DEFAULT_MALE_BODY_PRESET_ID;
}

export function ensureBodyPresetModelUrl(
  preset: BodyPresetSummary,
): BodyPresetSummary {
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
