import { describe, expect, it } from 'vitest';

import {
  createInitialTrackingRuntimeState,
  createTrackingRuntimeState,
} from '@/lib/ar/tracking/trackingState';

describe('trackingState', () => {
  it('감지 인원이 없으면 대기 품질 상태를 유지해야 한다', () => {
    const state = createTrackingRuntimeState({
      detectedPersonCount: 0,
      isTracking: false,
      updatedAt: 1000,
    });

    expect(state.detectedPersonCount).toBe(0);
    expect(state.lockedPersonId).toBeNull();
    expect(state.trackingQuality).toEqual({
      level: 'idle',
      reasons: ['no_person_detected'],
      updatedAt: 1000,
    });
  });

  it('단일 인원을 안정적으로 추적하면 기본 잠금 대상과 good 품질을 반환해야 한다', () => {
    const state = createTrackingRuntimeState({
      detectedPersonCount: 1,
      isTracking: true,
      frameWidth: 1280,
      frameHeight: 720,
      updatedAt: 2000,
    });

    expect(state.detectedPersonCount).toBe(1);
    expect(state.lockedPersonId).toBe('pose-0');
    expect(state.trackingQuality).toEqual({
      level: 'good',
      reasons: [],
      updatedAt: 2000,
    });
  });

  it('인원은 보이지만 포즈가 잠기지 않으면 degraded 품질을 반환해야 한다', () => {
    const state = createTrackingRuntimeState({
      detectedPersonCount: 1,
      isTracking: false,
      frameWidth: 1280,
      frameHeight: 720,
      updatedAt: 3000,
    });

    expect(state.lockedPersonId).toBeNull();
    expect(state.trackingQuality).toEqual({
      level: 'degraded',
      reasons: ['pose_not_locked'],
      updatedAt: 3000,
    });
  });

  it('초기 런타임 상태는 인원 수 0과 빈 잠금 상태여야 한다', () => {
    const state = createInitialTrackingRuntimeState();

    expect(state.detectedPersonCount).toBe(0);
    expect(state.lockedPersonId).toBeNull();
    expect(state.trackingQuality.level).toBe('idle');
    expect(state.trackingQuality.reasons).toEqual(['no_person_detected']);
  });

  it('다중 인원과 낮은 가시성은 degraded 품질 사유에 함께 반영되어야 한다', () => {
    const state = createTrackingRuntimeState({
      detectedPersonCount: 2,
      isTracking: true,
      lockedPersonId: 'pose-1',
      meanVisibility: 0.42,
      frameWidth: 1280,
      frameHeight: 720,
      updatedAt: 3500,
    });

    expect(state.lockedPersonId).toBe('pose-1');
    expect(state.trackingQuality).toEqual({
      level: 'degraded',
      reasons: ['multi_person_detected', 'low_visibility'],
      updatedAt: 3500,
    });
  });

  it('해상도가 너무 낮으면 blocked 품질을 반환해야 한다', () => {
    const state = createTrackingRuntimeState({
      detectedPersonCount: 1,
      isTracking: true,
      lockedPersonId: 'pose-0',
      frameWidth: 480,
      frameHeight: 320,
      updatedAt: 3600,
    });

    expect(state.trackingQuality).toEqual({
      level: 'blocked',
      reasons: ['resolution_too_low'],
      updatedAt: 3600,
    });
  });
});
