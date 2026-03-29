import { describe, expect, it } from 'vitest';

import { createInitialPoseSnapshot } from '@/lib/ar/pose/interpolation';
import {
  createHeldTrackingSnapshot,
  createTrackingLostRuntimeState,
  shouldHoldTrackingSnapshot,
  TRACKING_SNAPSHOT_HOLD_MS,
} from '@/lib/ar/tracking/trackingStability';

describe('trackingStability', () => {
  it('최근 추적 시각이 없으면 스냅샷을 유지하지 않아야 한다', () => {
    expect(shouldHoldTrackingSnapshot(null, 1000)).toBe(false);
  });

  it('완충 시간 안이면 마지막 추적 스냅샷을 유지해야 한다', () => {
    expect(shouldHoldTrackingSnapshot(1000, 1000 + TRACKING_SNAPSHOT_HOLD_MS)).toBe(true);
  });

  it('완충 시간을 넘기면 마지막 추적 스냅샷을 유지하지 않아야 한다', () => {
    expect(shouldHoldTrackingSnapshot(1000, 1001 + TRACKING_SNAPSHOT_HOLD_MS)).toBe(false);
  });

  it('정상 추적 스냅샷만 유지용 복사본을 생성해야 한다', () => {
    const snapshot = {
      ...createInitialPoseSnapshot(),
      landmarks: [{ x: 0.1, y: 0.2, z: 0.3, visibility: 0.9 }],
      worldLandmarks: [{ x: 0.1, y: 0.2, z: 0.3, visibility: 0.9 }],
      poseRig: {
        hips: {
          position: { x: 0, y: 0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
        },
        spine: { x: 0, y: 0, z: 0 },
        chest: { x: 0, y: 0, z: 0 },
        leftUpperArm: { x: 0, y: 0, z: 0 },
        leftLowerArm: { x: 0, y: 0, z: 0 },
        rightUpperArm: { x: 0, y: 0, z: 0 },
        rightLowerArm: { x: 0, y: 0, z: 0 },
      },
      confidence: 0.9,
      isTracking: true,
    };

    expect(createHeldTrackingSnapshot(snapshot)).toEqual(snapshot);
    expect(createHeldTrackingSnapshot(createInitialPoseSnapshot())).toBeNull();
  });

  it('추적 유실 완충 상태는 degraded 품질과 tracking_lost 사유를 반환해야 한다', () => {
    expect(createTrackingLostRuntimeState(1, 2500)).toEqual({
      detectedPersonCount: 1,
      lockedPersonId: 'pose-0',
      trackingQuality: {
        level: 'degraded',
        reasons: ['tracking_lost'],
        updatedAt: 2500,
      },
    });
  });

  it('유실 상태는 마지막 잠금 대상 ID를 유지할 수 있어야 한다', () => {
    expect(createTrackingLostRuntimeState(2, 2600, 'pose-2')).toEqual({
      detectedPersonCount: 2,
      lockedPersonId: 'pose-2',
      trackingQuality: {
        level: 'degraded',
        reasons: ['tracking_lost'],
        updatedAt: 2600,
      },
    });
  });
});
