import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { createFitSlice } from '@/lib/ar/stores/fitSlice';
import type { FitSlice, FitEvaluation } from '@/lib/ar/stores/fitSlice';

function createFitStore() {
  return create<FitSlice>()((...args) => createFitSlice(...args));
}

describe('fitSlice', () => {
  it('초기 상태: selectedFitType이 regular이다', () => {
    const store = createFitStore();
    expect(store.getState().selectedFitType).toBe('regular');
  });

  it('초기 상태: fitEvaluation이 null이다', () => {
    const store = createFitStore();
    expect(store.getState().fitEvaluation).toBeNull();
  });

  it('setSelectedFitType으로 slim 변경', () => {
    const store = createFitStore();
    store.getState().setSelectedFitType('slim');
    expect(store.getState().selectedFitType).toBe('slim');
  });

  it('setSelectedFitType으로 oversize 변경', () => {
    const store = createFitStore();
    store.getState().setSelectedFitType('oversize');
    expect(store.getState().selectedFitType).toBe('oversize');
  });

  it('setFitEvaluation이 평가 결과를 설정한다', () => {
    const store = createFitStore();
    const evaluation: FitEvaluation = {
      suitabilityPct: 85,
      fitType: 'regular',
      shoulderDiff: 1.5,
      chestDiff: -0.5,
      waistDiff: 2.0,
      hipDiff: null,
    };

    store.getState().setFitEvaluation(evaluation);
    const result = store.getState().fitEvaluation;
    expect(result).not.toBeNull();
    expect(result!.suitabilityPct).toBe(85);
    expect(result!.fitType).toBe('regular');
    expect(result!.shoulderDiff).toBe(1.5);
    expect(result!.hipDiff).toBeNull();
  });

  it('setFitEvaluation(null)로 평가를 클리어한다', () => {
    const store = createFitStore();
    store.getState().setFitEvaluation({
      suitabilityPct: 50,
      fitType: 'slim',
      shoulderDiff: 0,
      chestDiff: 0,
      waistDiff: 0,
      hipDiff: 0,
    });
    store.getState().setFitEvaluation(null);
    expect(store.getState().fitEvaluation).toBeNull();
  });
});
