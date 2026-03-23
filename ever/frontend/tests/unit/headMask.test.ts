import { describe, expect, it } from 'vitest';

import { computeHeadForegroundMask } from '@/lib/ar/compositing/headMask';
import {
  computeCoverRect,
  mapLandmarkToCoverPoint,
} from '@/lib/ar/compositing/videoCover';
import { createLandmarks } from '@general/fixtures';
import { LANDMARK } from '@/types/pose';

describe('videoCover', () => {
  it('cover 배치에서 좌우가 잘릴 때 음수 x 오프셋을 계산해야 한다', () => {
    const rect = computeCoverRect(500, 500, 1280, 720);

    expect(rect.width).toBeCloseTo(888.89, 1);
    expect(rect.height).toBe(500);
    expect(rect.x).toBeCloseTo(-194.44, 1);
    expect(rect.y).toBe(0);
  });

  it('mirrorX=true면 랜드마크 x 좌표를 반전해야 한다', () => {
    const rect = computeCoverRect(640, 360, 1280, 720);
    const point = mapLandmarkToCoverPoint({ x: 0.2, y: 0.25 }, rect, true);

    expect(point.x).toBeCloseTo(512);
    expect(point.y).toBeCloseTo(90);
  });
});

describe('headMask', () => {
  it('얼굴 복원용 머리/목 마스크를 계산해야 한다', () => {
    const rect = computeCoverRect(1280, 720, 1280, 720);
    const landmarks = createLandmarks({
      [LANDMARK.LEFT_EYE]: { x: 0.44, y: 0.2 },
      [LANDMARK.RIGHT_EYE]: { x: 0.56, y: 0.2 },
      [LANDMARK.LEFT_EAR]: { x: 0.37, y: 0.22 },
      [LANDMARK.RIGHT_EAR]: { x: 0.63, y: 0.22 },
      [LANDMARK.NOSE]: { x: 0.5, y: 0.24 },
      [LANDMARK.MOUTH_LEFT]: { x: 0.46, y: 0.31 },
      [LANDMARK.MOUTH_RIGHT]: { x: 0.54, y: 0.31 },
      [LANDMARK.LEFT_SHOULDER]: { x: 0.4, y: 0.42 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.6, y: 0.42 },
    });

    const mask = computeHeadForegroundMask(landmarks, rect, true);

    expect(mask).not.toBeNull();
    expect(mask!.head.radiusX).toBeGreaterThan(80);
    expect(mask!.head.radiusY).toBeGreaterThan(mask!.head.radiusX);
    expect(Math.abs(mask!.head.center.x - 640)).toBeLessThan(20);
    expect(Math.max(...mask!.neck.map((point) => point.y))).toBeGreaterThan(
      mask!.head.center.y + mask!.head.radiusY * 0.35,
    );
  });

  it('핵심 랜드마크 가시성이 부족하면 null을 반환해야 한다', () => {
    const rect = computeCoverRect(1280, 720, 1280, 720);
    const landmarks = createLandmarks({
      [LANDMARK.LEFT_EYE]: { visibility: 0.1 },
      [LANDMARK.RIGHT_EYE]: { visibility: 0.1 },
      [LANDMARK.NOSE]: { visibility: 0.1 },
    });

    const mask = computeHeadForegroundMask(landmarks, rect, true);

    expect(mask).toBeNull();
  });
});
