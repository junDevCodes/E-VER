import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import {
  calcRectIoU,
  computeLandmarkBoundsNormalized,
  createPoseCandidates,
  selectLockedPoseCandidate,
  toLockedPoseCandidate,
} from '@ssafy-mhk/e-ver';

function createLandmarks(
  xOffset: number,
  yOffset: number,
  width: number,
  height: number,
): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: xOffset + width * 0.5,
    y: yOffset + height * 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[0] = { x: xOffset + width * 0.5, y: yOffset + height * 0.05, z: 0, visibility: 1 };
  landmarks[11] = { x: xOffset + width * 0.2, y: yOffset + height * 0.2, z: 0, visibility: 1 };
  landmarks[12] = { x: xOffset + width * 0.8, y: yOffset + height * 0.2, z: 0, visibility: 1 };
  landmarks[23] = { x: xOffset + width * 0.3, y: yOffset + height * 0.8, z: 0, visibility: 1 };
  landmarks[24] = { x: xOffset + width * 0.7, y: yOffset + height * 0.8, z: 0, visibility: 1 };
  landmarks[27] = { x: xOffset + width * 0.35, y: yOffset + height, z: 0, visibility: 1 };
  landmarks[28] = { x: xOffset + width * 0.65, y: yOffset + height, z: 0, visibility: 1 };

  return landmarks;
}

describe('personLock', () => {
  it('랜드마크로부터 정규화 바운딩 박스를 계산해야 한다', () => {
    const bounds = computeLandmarkBoundsNormalized(createLandmarks(0.2, 0.1, 0.3, 0.6));

    expect(bounds?.x).toBeCloseTo(0.26, 6);
    expect(bounds?.y).toBeCloseTo(0.13, 6);
    expect(bounds?.w).toBeCloseTo(0.18, 6);
    expect(bounds?.h).toBeCloseTo(0.45, 6);
  });

  it('하체 landmark가 사라져도 상체 기준 바운딩은 유지되어야 한다', () => {
    const fullBody = createLandmarks(0.2, 0.1, 0.3, 0.6);
    const upperBodyOnly = createLandmarks(0.2, 0.1, 0.3, 0.6);

    upperBodyOnly[27] = { ...upperBodyOnly[27], visibility: 0.05 };
    upperBodyOnly[28] = { ...upperBodyOnly[28], visibility: 0.04 };

    expect(computeLandmarkBoundsNormalized(upperBodyOnly)).toEqual(
      computeLandmarkBoundsNormalized(fullBody),
    );
  });

  it('IoU가 높으면 기존 잠금 대상을 유지해야 한다', () => {
    const firstFrame = createPoseCandidates([
      createLandmarks(0.1, 0.1, 0.3, 0.6),
      createLandmarks(0.6, 0.1, 0.25, 0.55),
    ]);
    const locked = toLockedPoseCandidate(firstFrame[0]);
    const nextFrame = createPoseCandidates([
      createLandmarks(0.12, 0.12, 0.3, 0.6),
      createLandmarks(0.58, 0.1, 0.25, 0.55),
    ]);

    const selected = selectLockedPoseCandidate(nextFrame, {
      previousCandidate: locked,
      allowRelock: false,
    });

    if (!locked || !selected) {
      throw new Error('locked candidate should be preserved');
    }

    expect(selected.personId).toBe('pose-0');
    expect(calcRectIoU(selected.expandedBounds, locked.expandedBounds)).toBeGreaterThan(0.5);
  });

  it('잠금 유지가 불가능한 동안에는 다른 사람으로 즉시 전환하지 않아야 한다', () => {
    const firstFrame = createPoseCandidates([
      createLandmarks(0.1, 0.1, 0.3, 0.6),
    ]);
    const locked = toLockedPoseCandidate(firstFrame[0]);
    const nextFrame = createPoseCandidates([
      createLandmarks(0.65, 0.1, 0.25, 0.55),
    ]);

    const selected = selectLockedPoseCandidate(nextFrame, {
      previousCandidate: locked,
      allowRelock: false,
    });

    expect(selected).toBeNull();
  });

  it('relock이 허용되면 가장 우선순위가 높은 후보를 새 기준 사용자로 선택해야 한다', () => {
    const firstFrame = createPoseCandidates([
      createLandmarks(0.1, 0.1, 0.3, 0.6),
    ]);
    const locked = toLockedPoseCandidate(firstFrame[0]);
    const nextFrame = createPoseCandidates([
      createLandmarks(0.62, 0.08, 0.28, 0.62),
      createLandmarks(0.45, 0.12, 0.15, 0.25),
    ]);

    const selected = selectLockedPoseCandidate(nextFrame, {
      previousCandidate: locked,
      allowRelock: true,
    });

    expect(selected?.personId).toBe('pose-0');
    expect(selected?.area).toBeGreaterThan(nextFrame[1].area);
  });
});
