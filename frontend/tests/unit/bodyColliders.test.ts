import { describe, expect, it } from 'vitest';

import { createBodyColliders } from '@/lib/physics/bodyColliders';
import { LANDMARK } from '@/types/pose';

interface PointLike {
  x: number;
  y: number;
  z: number;
}

function createLandmarks(): PointLike[] {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));

  landmarks[LANDMARK.NOSE] = { x: 0, y: 2.25, z: 0.2 };
  landmarks[LANDMARK.LEFT_EAR] = { x: 0.3, y: 2.2, z: 0.18 };
  landmarks[LANDMARK.RIGHT_EAR] = { x: -0.3, y: 2.2, z: 0.18 };
  landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.9, y: 1.4, z: 0.08 };
  landmarks[LANDMARK.RIGHT_SHOULDER] = { x: -0.9, y: 1.4, z: 0.08 };
  landmarks[LANDMARK.LEFT_ELBOW] = { x: 1.45, y: 0.75, z: 0.1 };
  landmarks[LANDMARK.RIGHT_ELBOW] = { x: -1.45, y: 0.75, z: 0.1 };
  landmarks[LANDMARK.LEFT_WRIST] = { x: 1.7, y: 0.15, z: 0.12 };
  landmarks[LANDMARK.RIGHT_WRIST] = { x: -1.7, y: 0.15, z: 0.12 };
  landmarks[LANDMARK.LEFT_HIP] = { x: 0.55, y: 0.1, z: 0.02 };
  landmarks[LANDMARK.RIGHT_HIP] = { x: -0.55, y: 0.1, z: 0.02 };
  landmarks[LANDMARK.LEFT_KNEE] = { x: 0.45, y: -1.2, z: 0.02 };
  landmarks[LANDMARK.RIGHT_KNEE] = { x: -0.45, y: -1.2, z: 0.02 };
  landmarks[LANDMARK.LEFT_ANKLE] = { x: 0.4, y: -2.3, z: 0.05 };
  landmarks[LANDMARK.RIGHT_ANKLE] = { x: -0.4, y: -2.3, z: 0.05 };

  return landmarks;
}

describe('bodyColliders', () => {
  it('상체와 하체를 포함한 다중 캡슐 충돌체를 생성해야 한다', () => {
    const colliders = createBodyColliders(createLandmarks(), 0.05);

    expect(colliders).toHaveLength(13);
    expect(colliders[0].start[1]).toBeGreaterThan(colliders[1].start[1]);
    expect(colliders[3].start[0]).toBeGreaterThan(0);
    expect(colliders[3].end[0]).toBeLessThan(0);
    expect(colliders[9].end[1]).toBeLessThan(colliders[9].start[1]);
    expect(colliders[12].end[1]).toBeLessThan(colliders[12].start[1]);
  });
});
