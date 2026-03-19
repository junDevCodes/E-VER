/** 핏 평가 상태 슬라이스.
 *
 * 현재는 기본 타입만 정의한다.
 * M6에서 fit_evaluations API 연동 시 확장 예정이다.
 */
import type { StateCreator } from 'zustand';

/** 핏 타입. */
export type FitType = 'slim' | 'regular' | 'oversize';

/** 핏 평가 결과. */
export interface FitEvaluation {
  suitabilityPct: number;
  fitType: FitType;
  shoulderDiff: number | null;
  chestDiff: number | null;
  waistDiff: number | null;
  hipDiff: number | null;
}

export interface FitSlice {
  /** 현재 선택된 핏 타입. */
  selectedFitType: FitType;
  setSelectedFitType: (fitType: FitType) => void;
  /** 최근 핏 평가 결과. */
  fitEvaluation: FitEvaluation | null;
  setFitEvaluation: (evaluation: FitEvaluation | null) => void;
}

export const createFitSlice: StateCreator<FitSlice, [], [], FitSlice> = (set) => ({
  selectedFitType: 'regular',
  setSelectedFitType: (fitType) => set({ selectedFitType: fitType }),
  fitEvaluation: null,
  setFitEvaluation: (evaluation) => set({ fitEvaluation: evaluation }),
});
