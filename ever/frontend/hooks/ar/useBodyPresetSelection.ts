'use client';

import { useEffect, useState } from 'react';
import {
  fetchBodyPresets,
  matchBodyPreset,
  type BodyPresetGender,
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
          const matchedPreset = await matchBodyPreset(
            buildBodyPresetMatchRequest(measurements, DEFAULT_BODY_GENDER),
            controller.signal,
          );

          if (controller.signal.aborted) {
            return;
          }

          setState({
            selection: toBodyPresetSelection(matchedPreset, 'match'),
            loading: false,
            error: null,
          });
          return;
        }

        const presets = await fetchBodyPresets(DEFAULT_BODY_GENDER, controller.signal);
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
