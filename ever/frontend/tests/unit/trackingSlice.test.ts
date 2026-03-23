import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { createTrackingSlice } from '@/lib/ar/stores/trackingSlice';
import type { TrackingSlice } from '@/lib/ar/stores/trackingSlice';

function createTrackingStore() {
  return create<TrackingSlice>()((...args) => createTrackingSlice(...args));
}

describe('trackingSlice', () => {
  it('스토어 초기화 시 T401 추적 런타임 필드를 기본값으로 가져야 한다', () => {
    const store = createTrackingStore();
    const state = store.getState();

    expect(state.detectedPersonCount).toBe(0);
    expect(state.lockedPersonId).toBeNull();
    expect(state.trackingQuality.level).toBe('idle');
    expect(state.trackingQuality.reasons).toEqual(['no_person_detected']);
  });

  it('배치 업데이트 시 추적 런타임 필드와 기존 추적 필드를 함께 갱신해야 한다', () => {
    const store = createTrackingStore();

    store.getState().setPoseTrackingState({
      isTracking: true,
      poseConfidence: 0.96,
      detectedPersonCount: 1,
      lockedPersonId: 'pose-0',
      trackingQuality: {
        level: 'good',
        reasons: [],
        updatedAt: 4000,
      },
    });

    const state = store.getState();
    expect(state.isTracking).toBe(true);
    expect(state.poseConfidence).toBe(0.96);
    expect(state.detectedPersonCount).toBe(1);
    expect(state.lockedPersonId).toBe('pose-0');
    expect(state.trackingQuality).toEqual({
      level: 'good',
      reasons: [],
      updatedAt: 4000,
    });
  });
});
