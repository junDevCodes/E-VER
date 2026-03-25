import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { createMeasurementSlice } from '@/lib/ar/stores/measurementSlice';
import type { MeasurementSlice } from '@/lib/ar/stores/measurementSlice';
import type {
  BodyMeasurements,
  BodyPresetSelection,
  GarmentScaleParams,
  SizeRecommendation,
} from '@/types/ar-measurement';

function createMeasurementStore() {
  return create<MeasurementSlice>()((...args) => createMeasurementSlice(...args));
}

describe('measurementSlice', () => {
  it('초기 상태가 올바르다', () => {
    const store = createMeasurementStore();
    const state = store.getState();

    expect(state.measurements).toBeNull();
    expect(state.sizeRecommendation).toBeNull();
    expect(state.garmentScale).toBeNull();
    expect(state.isMeasuring).toBe(false);
    expect(state.bodyPresetSelection).toBeNull();
    expect(state.bodyPresetError).toBeNull();
  });

  it('setMeasurements가 측정 데이터를 설정한다', () => {
    const store = createMeasurementStore();
    const measurements: BodyMeasurements = {
      heightCm: 172,
      shoulderWidthCm: 42,
      chestCircumferenceCm: 95,
      waistCircumferenceCm: 80,
      hipWidthCm: 40,
      armLengthCm: 60,
      legLengthCm: 100,
      torsoLengthCm: 55,
    };

    store.getState().setMeasurements(measurements);
    expect(store.getState().measurements).toBe(measurements);
  });

  it('setMeasurements(null)로 측정 데이터를 클리어한다', () => {
    const store = createMeasurementStore();
    store.getState().setMeasurements({
      heightCm: 170,
      shoulderWidthCm: 42,
      chestCircumferenceCm: 95,
      waistCircumferenceCm: 80,
      hipWidthCm: 40,
      armLengthCm: 60,
      legLengthCm: 98,
      torsoLengthCm: 54,
    });
    store.getState().setMeasurements(null);
    expect(store.getState().measurements).toBeNull();
  });

  it('setSizeRecommendation이 사이즈 추천을 설정한다', () => {
    const store = createMeasurementStore();
    const rec: SizeRecommendation = { size: 'M', confidence: 0.9, fitDescription: 'regular' };
    store.getState().setSizeRecommendation(rec);
    expect(store.getState().sizeRecommendation).toBe(rec);
  });

  it('setGarmentScale이 스케일 파라미터를 설정한다', () => {
    const store = createMeasurementStore();
    const scale: GarmentScaleParams = {
      scaleX: 1.0,
      scaleY: 1.1,
      scaleZ: 1.0,
      sleeveScale: 1.0,
      fitEaseScale: 1.0,
    };
    store.getState().setGarmentScale(scale);
    expect(store.getState().garmentScale).toBe(scale);
  });

  it('setIsMeasuring이 측정 상태를 토글한다', () => {
    const store = createMeasurementStore();
    store.getState().setIsMeasuring(true);
    expect(store.getState().isMeasuring).toBe(true);
    store.getState().setIsMeasuring(false);
    expect(store.getState().isMeasuring).toBe(false);
  });

  it('setBodyPresetSelection이 프리셋을 설정한다', () => {
    const store = createMeasurementStore();
    const selection: BodyPresetSelection = {
      id: 'p1',
      presetId: 'preset-1',
      label: 'Preset 1',
      modelUrl: '/preset-1.glb',
      gender: 'male',
      source: 'match',
      taxonomy: {
        sizeBand: 'M',
        upperBodySilhouette: 'regular',
        torsoOrPelvisProfile: 'balanced',
      },
      metrics: {
        heightCm: 172,
        chestCm: 95,
        waistCm: 80,
        hipCm: 96,
        shoulderWidthCm: 42,
        armLengthCm: 60,
        inseamCm: 78,
        torsoLengthCm: 54,
        neckToHipCm: 56,
      },
    };
    store.getState().setBodyPresetSelection(selection);
    expect(store.getState().bodyPresetSelection).toBe(selection);
  });

  it('setBodyPresetError가 에러 메시지를 설정한다', () => {
    const store = createMeasurementStore();
    store.getState().setBodyPresetError('매칭 실패');
    expect(store.getState().bodyPresetError).toBe('매칭 실패');
  });
});
