'use client';

import { useEffect, useMemo, useState } from 'react';
import type { BodyPresetGender } from '@/lib/api';
import {
  createFallbackBodyPresetSelection,
  normalizeBodyPresetGender,
} from '@/lib/bodyPreset/presetSelection';
import type { BodyMeasurements, BodyPresetSelection } from '@/types/measurement';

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
  _measurements: BodyMeasurements | null,
): BodyPresetSelectionState {
  const [state, setState] = useState<BodyPresetSelectionState>(() =>
    createInitialState(DEFAULT_BODY_GENDER),
  );
  const fixedSelection = useMemo(
    () => createFallbackBodyPresetSelection(DEFAULT_BODY_GENDER),
    [],
  );

  useEffect(() => {
    // 현재 서비스는 rigged_avatar 기준으로 포즈/리깅을 고정 검증한다.
    // 측정값은 garment fitting 입력으로만 사용하고 body preset 교체는 하지 않는다.
    setState({
      selection: fixedSelection,
      loading: false,
      error: null,
    });
  }, [fixedSelection]);

  return state;
}
