import { describe, expect, it } from 'vitest';

import { LandmarkSmoother, smoothPoseRig } from '@/lib/pose/smoothing';
import { createLandmarks, createPoseRig } from '@general/fixtures';

describe('smoothing', () => {
  it('EMA 스무딩이 목표값으로 수렴해야 한다', () => {
    const smoother = new LandmarkSmoother({
      positionAlpha: 0.5,
      rotationAlpha: 0.5,
      visibilityThreshold: 0,
    });

    smoother.smooth(createLandmarks({ 0: { x: 0 } }));

    let result = createLandmarks({ 0: { x: 0 } });
    for (let index = 0; index < 6; index += 1) {
      result = smoother.smooth(createLandmarks({ 0: { x: 1 } }));
    }

    expect(result[0].x).toBeGreaterThan(0.95);
  });

  it('포즈 리그 보간이 중간값을 생성해야 한다', () => {
    const previous = createPoseRig();
    const next = createPoseRig();
    next.hips.position.x = 10;
    next.hips.rotation.z = 1;
    next.leftUpperArm.x = 1;

    const result = smoothPoseRig(previous, next, 0.5);

    expect(result.hips.position.x).toBeCloseTo(5);
    expect(result.hips.rotation.z).toBeCloseTo(0.5);
    expect(result.leftUpperArm.x).toBeCloseTo(0.5);
  });
});
