/** 신체 측정 상태 슬라이스. */
import type { StateCreator } from 'zustand';

import type {
  BodyPresetSelection,
  BodyMeasurements,
  GarmentScaleParams,
  SizeRecommendation,
} from '@/types/measurement';

export interface MeasurementSlice {
  measurements: BodyMeasurements | null;
  setMeasurements: (m: BodyMeasurements | null) => void;
  sizeRecommendation: SizeRecommendation | null;
  setSizeRecommendation: (s: SizeRecommendation | null) => void;
  garmentScale: GarmentScaleParams | null;
  setGarmentScale: (s: GarmentScaleParams | null) => void;
  isMeasuring: boolean;
  setIsMeasuring: (measuring: boolean) => void;
  bodyPresetSelection: BodyPresetSelection | null;
  setBodyPresetSelection: (selection: BodyPresetSelection | null) => void;
  bodyPresetError: string | null;
  setBodyPresetError: (error: string | null) => void;
}

export const createMeasurementSlice: StateCreator<
  MeasurementSlice,
  [],
  [],
  MeasurementSlice
> = (set) => ({
  measurements: null,
  setMeasurements: (m) => set({ measurements: m }),
  sizeRecommendation: null,
  setSizeRecommendation: (s) => set({ sizeRecommendation: s }),
  garmentScale: null,
  setGarmentScale: (s) => set({ garmentScale: s }),
  isMeasuring: false,
  setIsMeasuring: (measuring) => set({ isMeasuring: measuring }),
  bodyPresetSelection: null,
  setBodyPresetSelection: (selection) => set({ bodyPresetSelection: selection }),
  bodyPresetError: null,
  setBodyPresetError: (error) => set({ bodyPresetError: error }),
});
