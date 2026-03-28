import { useEffect, useMemo, useState } from "react";

import { EverClient } from "../api/EverClient";
import type { BodyMeasurements } from "../types/measurement";
import type {
  BodyPresetGender,
  BodyPresetSelectionState,
  UseBodyPresetSelectionOptions,
} from "../types/bodyPreset";
import {
  buildBodyPresetMatchRequest,
  createFallbackBodyPresetSelection,
  normalizeBodyPresetGender,
  pickDefaultBodyPreset,
  toBodyPresetSelection,
  toBodyPresetSummary,
} from "../bodyPreset/presetSelection";

const everClient = new EverClient();

function createInitialState(
  gender: BodyPresetGender,
  options: UseBodyPresetSelectionOptions,
): BodyPresetSelectionState {
  return {
    selection: createFallbackBodyPresetSelection(gender, options),
    loading: true,
    error: null,
  };
}

export function useBodyPresetSelection(
  measurements: BodyMeasurements | null,
  options: UseBodyPresetSelectionOptions = {},
): BodyPresetSelectionState {
  const gender = normalizeBodyPresetGender(options.gender);
  const renderMode = options.renderMode;
  const legacyPresetId = options.legacyPresetId;
  const resolvedOptions = useMemo(
    () =>
      ({
        gender,
        renderMode,
        legacyPresetId,
      }) satisfies UseBodyPresetSelectionOptions,
    [gender, legacyPresetId, renderMode],
  );
  const [state, setState] = useState<BodyPresetSelectionState>(() =>
    createInitialState(gender, resolvedOptions),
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
                buildBodyPresetMatchRequest(measurements, resolvedOptions.gender),
              ),
              everClient,
            ),
            "match",
            resolvedOptions,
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
          await everClient.listBodyPresets(resolvedOptions.gender)
        ).map((preset) => toBodyPresetSummary(preset, everClient));

        if (controller.signal.aborted) {
          return;
        }

        const defaultPreset = pickDefaultBodyPreset(presets, resolvedOptions);
        if (defaultPreset) {
          setState({
            selection: toBodyPresetSelection(defaultPreset, "default", resolvedOptions),
            loading: false,
            error: null,
          });
          return;
        }

        setState({
          selection: createFallbackBodyPresetSelection(
            resolvedOptions.gender,
            resolvedOptions,
          ),
          loading: false,
          error: "바디 프리셋 응답이 비어 있어 기본 프리셋으로 대체했습니다.",
        });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setState({
          selection: createFallbackBodyPresetSelection(
            resolvedOptions.gender,
            resolvedOptions,
          ),
          loading: false,
          error:
            error instanceof Error
              ? error.message
              : "바디 프리셋을 불러오지 못해 기본 프리셋으로 대체했습니다.",
        });
      }
    }

    void resolveSelection();

    return () => {
      controller.abort();
    };
  }, [measurements, resolvedOptions]);

  return state;
}
