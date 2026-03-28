'use client';

import { useBodyPresetSelection as useSdkBodyPresetSelection } from '@ssafy-mhk/e-ver';

import type { BodyMeasurements } from '@/types/ar-measurement';

const DEFAULT_BODY_GENDER =
  process.env.NEXT_PUBLIC_DEFAULT_BODY_GENDER === 'female' ? 'female' : 'male';
const BODY_PRESET_RENDER_MODE =
  process.env.NEXT_PUBLIC_BODY_PRESET_RENDER_MODE === 'preset-native'
    ? 'preset-native'
    : 'rigged_avatar';

export function useBodyPresetSelection(measurements: BodyMeasurements | null) {
  return useSdkBodyPresetSelection(measurements, {
    gender: DEFAULT_BODY_GENDER,
    renderMode: BODY_PRESET_RENDER_MODE,
  });
}
