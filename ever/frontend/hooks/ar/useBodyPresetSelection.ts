'use client';

import { useEffect, useState } from 'react';
import { EverClient, type BodyPreset as SdkBodyPreset } from '@ssafy-mhk/e-ver';
import {
  type BodyPresetGender,
  type BodyPresetSummary,
} from '@/lib/ar/api';
import {
  buildBodyPresetMatchRequest,
  createFallbackBodyPresetSelection,
  pickDefaultBodyPreset,
  normalizeBodyPresetGender,
  toBodyPresetSelection,
} from '@/lib/ar/bodyPreset/presetSelection';
import type { BodyMeasurements, BodyPresetSelection } from '@/types/ar-measurement';

interface BodyPresetSelectionState {
  selection: BodyPresetSelection;
  loading: boolean;
  error: string | null;
}

const DEFAULT_BODY_GENDER = normalizeBodyPresetGender(
  process.env.NEXT_PUBLIC_DEFAULT_BODY_GENDER,
);
const everClient = new EverClient();

function toBodyPresetSummary(preset: SdkBodyPreset): BodyPresetSummary {
  return {
    id: preset.id,
    presetId: preset.preset_id,
    baseGender: normalizeBodyPresetGender(preset.base_gender),
    sizeBand: preset.size_band,
    upperBodySilhouette: preset.upper_body_silhouette,
    torsoOrPelvisProfile: preset.torso_or_pelvis_profile,
    modelUrl: preset.model_url ?? '',
    heightCm: preset.height_cm ?? null,
    chestCm: preset.chest_cm ?? null,
    waistCm: preset.waist_cm ?? null,
    hipCm: preset.hip_cm ?? null,
    shoulderWidthCm: preset.shoulder_width_cm ?? null,
    armLengthCm: preset.arm_length_cm ?? null,
    inseamCm: preset.inseam_cm ?? null,
    torsoLengthCm: preset.torso_length_cm ?? null,
    neckToHipCm: preset.neck_to_hip_cm ?? null,
  };
}

function createInitialState(gender: BodyPresetGender): BodyPresetSelectionState {
  return {
    selection: createFallbackBodyPresetSelection(gender),
    loading: true,
    error: null,
  };
}

/** 측정값을 기반으로 사용할 바디 프리셋을 자동 선택한다. */
export function useBodyPresetSelection(
  measurements: BodyMeasurements | null,
): BodyPresetSelectionState {
  const [state, setState] = useState<BodyPresetSelectionState>(() =>
    createInitialState(DEFAULT_BODY_GENDER),
  );

  useEffect(() => {
    const controller = new AbortController();

    async function resolveSelection(): Promise<void> {
      setState((current) => ({
        ...current,
        loading: true,
        error: null,
      }));

      try {
        if (measurements) {
          const matchedPreset = toBodyPresetSelection(
            toBodyPresetSummary(
              await everClient.matchBodyPreset(
                buildBodyPresetMatchRequest(measurements, DEFAULT_BODY_GENDER),
              ),
            ),
            'match',
          );

          if (controller.signal.aborted) {
            return;
          }

          setState({
            selection: matchedPreset,
            loading: false,
            error: null,
          });
          return;
        }

        const presets = (
          await everClient.listBodyPresets(DEFAULT_BODY_GENDER)
        ).map(toBodyPresetSummary);
        if (controller.signal.aborted) {
          return;
        }

        const defaultPreset = pickDefaultBodyPreset(presets);
        if (defaultPreset) {
          setState({
            selection: toBodyPresetSelection(defaultPreset, 'default'),
            loading: false,
            error: null,
          });
          return;
        }

        setState({
          selection: createFallbackBodyPresetSelection(DEFAULT_BODY_GENDER),
          loading: false,
          error: '바디 프리셋 응답이 비어 있어 기본 프리셋으로 대체했습니다.',
        });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setState({
          selection: createFallbackBodyPresetSelection(DEFAULT_BODY_GENDER),
          loading: false,
          error:
            error instanceof Error
              ? error.message
              : '바디 프리셋을 불러오지 못해 기본 프리셋으로 대체했습니다.',
        });
      }
    }

    void resolveSelection();

    return () => {
      controller.abort();
    };
  }, [measurements]);

  return state;
}
