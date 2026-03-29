import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createHumanoidBoneBindings } from '@/lib/ar/avatar/humanoidBindings';

describe('humanoidBindings', () => {
  it('정규화된 humanoid 본을 표준 바인딩 맵으로 변환해야 한다', () => {
    const hips = new THREE.Bone();
    hips.name = 'hips';
    hips.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

    const leftUpperArm = new THREE.Bone();
    leftUpperArm.name = 'leftUpperArm';

    const bindings = createHumanoidBoneBindings({
      getNormalizedBoneNode(name: string) {
        if (name === 'hips') {
          return hips;
        }

        if (name === 'leftUpperArm') {
          return leftUpperArm;
        }

        return null;
      },
    });

    expect(bindings.get('Hips')?.[0].bone).toBe(hips);
    expect(bindings.get('Hips')?.[0].restQuaternion.x).toBeCloseTo(hips.quaternion.x);
    expect(bindings.get('LeftUpperArm')?.[0].bone).toBe(leftUpperArm);
    expect(bindings.has('Chest')).toBe(false);
  });

  it('chest가 없으면 upperChest를 가슴 바인딩으로 사용해야 한다', () => {
    const upperChest = new THREE.Bone();
    upperChest.name = 'upperChest';

    const bindings = createHumanoidBoneBindings({
      getNormalizedBoneNode(name: string) {
        if (name === 'upperChest') {
          return upperChest;
        }

        return null;
      },
    });

    expect(bindings.get('Chest')?.[0].bone).toBe(upperChest);
  });
});
