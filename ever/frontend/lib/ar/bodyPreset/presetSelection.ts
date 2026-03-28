import {
  buildBodyPresetAssetUrl as buildSdkBodyPresetAssetUrl,
  buildBodyPresetMatchRequest,
  createFallbackBodyPresetSelection as createSdkFallbackBodyPresetSelection,
  DEFAULT_FEMALE_BODY_PRESET_ID,
  DEFAULT_MALE_BODY_PRESET_ID,
  ensureBodyPresetModelUrl as ensureSdkBodyPresetModelUrl,
  getDefaultBodyPresetId,
  LEGACY_RIGGED_BODY_PRESET_ID,
  normalizeBodyPresetGender,
  pickDefaultBodyPreset as pickSdkDefaultBodyPreset,
  toBodyPresetSelection as toSdkBodyPresetSelection,
} from '@ssafy-mhk/e-ver';

import type {
  BodyPresetGender,
  BodyPresetSummary,
} from '@/lib/ar/api';
import type { BodyMeasurements, BodyPresetSelection } from '@/types/ar-measurement';

const BODY_PRESET_RENDER_MODE =
  process.env.NEXT_PUBLIC_BODY_PRESET_RENDER_MODE === 'preset-native'
    ? 'preset-native'
    : 'rigged_avatar';

export {
  buildBodyPresetMatchRequest,
  DEFAULT_FEMALE_BODY_PRESET_ID,
  DEFAULT_MALE_BODY_PRESET_ID,
  getDefaultBodyPresetId,
  LEGACY_RIGGED_BODY_PRESET_ID,
  normalizeBodyPresetGender,
};

export function buildBodyPresetAssetUrl(presetId: string): string {
  return buildSdkBodyPresetAssetUrl(presetId, {
    renderMode: BODY_PRESET_RENDER_MODE,
  });
}

export function ensureBodyPresetModelUrl(
  preset: BodyPresetSummary,
): BodyPresetSummary {
  return ensureSdkBodyPresetModelUrl(preset, {
    renderMode: BODY_PRESET_RENDER_MODE,
  });
}

export function pickDefaultBodyPreset(
  presets: BodyPresetSummary[],
): BodyPresetSummary | null {
  return pickSdkDefaultBodyPreset(presets, {
    renderMode: BODY_PRESET_RENDER_MODE,
  });
}

export function createFallbackBodyPresetSelection(
  gender: BodyPresetGender,
): BodyPresetSelection {
  return createSdkFallbackBodyPresetSelection(gender, {
    renderMode: BODY_PRESET_RENDER_MODE,
  });
}

export function toBodyPresetSelection(
  preset: BodyPresetSummary,
  source: BodyPresetSelection['source'],
): BodyPresetSelection {
  return toSdkBodyPresetSelection(preset, source, {
    renderMode: BODY_PRESET_RENDER_MODE,
  });
}

export type { BodyMeasurements };
