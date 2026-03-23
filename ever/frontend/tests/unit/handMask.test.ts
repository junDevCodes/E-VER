import { describe, expect, it } from 'vitest';

import { computeHandForegroundMask } from '@/lib/ar/compositing/handMask';

function createLandmarks() {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));
}

describe('handMask', () => {
  it('손목과 손가락 좌표로 손 전경 마스크를 계산해야 한다', () => {
    const landmarks = createLandmarks();

    landmarks[11] = { x: 0.35, y: 0.36, z: 0, visibility: 0.95 };
    landmarks[12] = { x: 0.65, y: 0.36, z: 0, visibility: 0.95 };
    landmarks[13] = { x: 0.28, y: 0.5, z: 0, visibility: 0.95 };
    landmarks[15] = { x: 0.2, y: 0.64, z: 0, visibility: 0.95 };
    landmarks[19] = { x: 0.17, y: 0.63, z: 0, visibility: 0.95 };
    landmarks[21] = { x: 0.22, y: 0.67, z: 0, visibility: 0.95 };
    landmarks[17] = { x: 0.16, y: 0.66, z: 0, visibility: 0.95 };

    const mask = computeHandForegroundMask(
      landmarks,
      { x: 0, y: 0, width: 1000, height: 1000 },
      false,
    );

    expect(mask.left).not.toBeNull();
    expect(mask.left?.elbow?.x).toBeCloseTo(280);
    expect(mask.left?.wrist.x).toBeCloseTo(200);
    expect(mask.left?.handCenter.x).toBeLessThan(mask.left?.wrist.x ?? 0);
    expect(mask.left?.handRadius).toBeGreaterThan(0);
    expect(mask.left?.forearmRadius).toBeGreaterThan(0);
  });

  it('손목이 보이지 않으면 해당 손 마스크를 만들지 않아야 한다', () => {
    const landmarks = createLandmarks();

    landmarks[11] = { x: 0.35, y: 0.36, z: 0, visibility: 0.95 };
    landmarks[12] = { x: 0.65, y: 0.36, z: 0, visibility: 0.95 };
    landmarks[15] = { x: 0.2, y: 0.64, z: 0, visibility: 0.2 };

    const mask = computeHandForegroundMask(
      landmarks,
      { x: 0, y: 0, width: 1000, height: 1000 },
      false,
    );

    expect(mask.left).toBeNull();
  });
});
