import { describe, expect, it } from 'vitest';

import { getBoneRotation } from '@/lib/pose/boneMapping';
import type { PoseRig } from '@/types/pose';

const TEST_POSE_RIG: PoseRig = {
  hips: {
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0.5, y: 1, z: -0.25 },
  },
  spine: { x: 0.4, y: 0.8, z: -0.3 },
  chest: { x: 0.2, y: 0.7, z: -0.1 },
  leftUpperArm: { x: 0.1, y: 0.2, z: 0.3 },
  leftLowerArm: { x: 0.2, y: 0.1, z: 0.1 },
  rightUpperArm: { x: 0.1, y: -0.2, z: -0.3 },
  rightLowerArm: { x: 0.2, y: -0.1, z: -0.1 },
  leftUpperLeg: { x: 0.1, y: 0, z: 0 },
  leftLowerLeg: { x: 0.05, y: 0, z: 0 },
  rightUpperLeg: { x: 0.1, y: 0, z: 0 },
  rightLowerLeg: { x: 0.05, y: 0, z: 0 },
};

describe('boneMapping', () => {
  it('torso yaw는 그룹 회전과 겹치지 않도록 약하게만 반영해야 한다', () => {
    const hipsRotation = getBoneRotation('Hips', TEST_POSE_RIG);
    const spineRotation = getBoneRotation('Spine', TEST_POSE_RIG);
    const chestRotation = getBoneRotation('Chest', TEST_POSE_RIG);

    expect(hipsRotation?.x).toBeCloseTo(0.2);
    expect(hipsRotation?.y).toBeCloseTo(0.05);
    expect(hipsRotation?.z).toBeCloseTo(-0.1);
    expect(spineRotation?.x).toBeCloseTo(0.28);
    expect(spineRotation?.y).toBeCloseTo(0.144);
    expect(spineRotation?.z).toBeCloseTo(-0.21);
    expect(chestRotation?.x).toBeCloseTo(0.1);
    expect(chestRotation?.y).toBeCloseTo(0.084);
    expect(chestRotation?.z).toBeCloseTo(-0.05);
  });
});
