import { describe, expect, it } from 'vitest';

import { getBoneRotation, normalizeBoneName } from '@/lib/ar/pose/boneMapping';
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
  it('롤(X)과 피치(Z)는 좌우 반전하고 요(Y)는 유지해야 한다', () => {
    const hipsRotation = getBoneRotation('Hips', TEST_POSE_RIG);
    const spineRotation = getBoneRotation('Spine', TEST_POSE_RIG);
    const chestRotation = getBoneRotation('Chest', TEST_POSE_RIG);

    // Hips: rotation={x:0.5,y:1,z:-0.25}, scale={x:0.7,y:0.3,z:0.7}
    expect(hipsRotation?.x).toBeCloseTo(0.35);
    expect(hipsRotation?.y).toBeCloseTo(0.3);
    expect(hipsRotation?.z).toBeCloseTo(-0.175);
    expect(spineRotation?.x).toBeCloseTo(0.34);
    expect(spineRotation?.y).toBeCloseTo(0.32);
    expect(spineRotation?.z).toBeCloseTo(-0.255);
    expect(chestRotation?.x).toBeCloseTo(0.15);
    expect(chestRotation?.y).toBeCloseTo(0.245);
    expect(chestRotation?.z).toBeCloseTo(-0.075);
  });

  it('다양한 리깅 명명 규칙을 표준 이름으로 변환해야 한다', () => {
    expect(normalizeBoneName('l_uparm')).toBe('LeftUpperArm');
    expect(normalizeBoneName('r_lowleg')).toBe('RightLowerLeg');
    expect(normalizeBoneName('c_spine2')).toBe('Chest');
    expect(normalizeBoneName('root')).toBe('Hips');
    expect(normalizeBoneName('l_clavicle')).toBe('LeftShoulder');
    expect(normalizeBoneName('LeftUpperArm')).toBe('LeftUpperArm');
  });

  it('별칭 본 이름으로도 회전값을 추출할 수 있어야 한다', () => {
    // l_uparm → LeftUpperArm → leftUpperArm={x:0.1,y:0.2,z:0.3}, scale=1.0
    const rotation = getBoneRotation('l_uparm', TEST_POSE_RIG);
    expect(rotation).not.toBeNull();
    expect(rotation?.x).toBeCloseTo(0.1);
    expect(rotation?.y).toBeCloseTo(0.2);
    expect(rotation?.z).toBeCloseTo(0.3);
  });
});
