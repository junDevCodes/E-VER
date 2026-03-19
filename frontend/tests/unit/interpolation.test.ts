import { describe, expect, it } from 'vitest';

import {
  createInitialPoseSnapshot,
  interpolateLandmarks,
  interpolatePoseRig,
  interpolatePoseSnapshot,
  interpolateSilhouetteWidths,
  lerpValue,
} from '@/lib/pose/interpolation';
import type { JointRotation, PoseRig } from '@/types/pose';
import type { SilhouetteWidths } from '@/types/measurement';

// === 보간 유틸리티 테스트 ===

describe('lerpValue', () => {
  it('alpha 0일 때 시작값을 반환해야 한다', () => {
    expect(lerpValue(10, 20, 0)).toBe(10);
  });

  it('alpha 1일 때 끝값을 반환해야 한다', () => {
    expect(lerpValue(10, 20, 1)).toBe(20);
  });

  it('alpha 0.5일 때 중간값을 반환해야 한다', () => {
    expect(lerpValue(0, 100, 0.5)).toBe(50);
  });
});

describe('interpolateLandmarks', () => {
  const makeLandmark = (x: number, y: number, z: number, visibility: number) => ({
    x,
    y,
    z,
    visibility,
  });

  it('next가 null이면 null을 반환해야 한다', () => {
    const prev = [makeLandmark(0, 0, 0, 1)];
    expect(interpolateLandmarks(prev, null, 0.5)).toBeNull();
  });

  it('previous가 null이면 next를 그대로 반환해야 한다', () => {
    const next = [makeLandmark(1, 1, 1, 1)];
    expect(interpolateLandmarks(null, next, 0.5)).toBe(next);
  });

  it('길이가 다르면 next를 그대로 반환해야 한다', () => {
    const prev = [makeLandmark(0, 0, 0, 1)];
    const next = [makeLandmark(1, 1, 1, 1), makeLandmark(2, 2, 2, 1)];
    expect(interpolateLandmarks(prev, next, 0.5)).toBe(next);
  });

  it('동일 길이일 때 보간된 좌표를 반환해야 한다', () => {
    const prev = [makeLandmark(0, 0, 0, 0)];
    const next = [makeLandmark(10, 10, 10, 1)];
    const result = interpolateLandmarks(prev, next, 0.5);

    expect(result).not.toBeNull();
    expect(result![0].x).toBe(5);
    expect(result![0].y).toBe(5);
    expect(result![0].z).toBe(5);
    expect(result![0].visibility).toBe(0.5);
  });
});

describe('interpolatePoseRig', () => {
  const makeRotation = (x: number, y: number, z: number): JointRotation => ({ x, y, z });
  const makeRig = (val: number): PoseRig => ({
    hips: {
      position: { x: val, y: val, z: val },
      rotation: makeRotation(val, val, val),
    },
    spine: makeRotation(val, val, val),
    chest: makeRotation(val, val, val),
    leftUpperArm: makeRotation(val, val, val),
    leftLowerArm: makeRotation(val, val, val),
    rightUpperArm: makeRotation(val, val, val),
    rightLowerArm: makeRotation(val, val, val),
  });

  it('next가 null이면 null을 반환해야 한다', () => {
    expect(interpolatePoseRig(makeRig(0), null, 0.5)).toBeNull();
  });

  it('previous가 null이면 next를 그대로 반환해야 한다', () => {
    const next = makeRig(10);
    expect(interpolatePoseRig(null, next, 0.5)).toBe(next);
  });

  it('두 리그 사이를 보간해야 한다', () => {
    const prev = makeRig(0);
    const next = makeRig(10);
    const result = interpolatePoseRig(prev, next, 0.5);

    expect(result).not.toBeNull();
    expect(result!.hips.position.x).toBe(5);
    expect(result!.spine.x).toBe(5);
    expect(result!.chest.y).toBe(5);
  });

  it('optional 레그 회전이 없으면 undefined를 유지해야 한다', () => {
    const prev = makeRig(0);
    const next = makeRig(10);
    const result = interpolatePoseRig(prev, next, 0.5);

    expect(result!.leftUpperLeg).toBeUndefined();
  });

  it('optional 레그 회전이 있으면 보간해야 한다', () => {
    const prev = { ...makeRig(0), leftUpperLeg: makeRotation(0, 0, 0) };
    const next = { ...makeRig(10), leftUpperLeg: makeRotation(10, 10, 10) };
    const result = interpolatePoseRig(prev, next, 0.5);

    expect(result!.leftUpperLeg).toBeDefined();
    expect(result!.leftUpperLeg!.x).toBe(5);
  });
});

describe('interpolateSilhouetteWidths', () => {
  const makeWidths = (val: number): SilhouetteWidths => ({
    shoulderWidthPx: val,
    chestWidthPx: val,
    waistWidthPx: val,
    hipWidthPx: val,
  });

  it('next가 null이면 null을 반환해야 한다', () => {
    expect(interpolateSilhouetteWidths(makeWidths(10), null, 0.5)).toBeNull();
  });

  it('previous가 null이면 next를 그대로 반환해야 한다', () => {
    const next = makeWidths(100);
    expect(interpolateSilhouetteWidths(null, next, 0.5)).toBe(next);
  });

  it('두 너비 사이를 보간해야 한다', () => {
    const result = interpolateSilhouetteWidths(makeWidths(0), makeWidths(100), 0.5);

    expect(result).not.toBeNull();
    expect(result!.shoulderWidthPx).toBe(50);
    expect(result!.chestWidthPx).toBe(50);
  });
});

describe('interpolatePoseSnapshot', () => {
  it('previous가 null이면 next를 그대로 반환해야 한다', () => {
    const next = createInitialPoseSnapshot();
    expect(interpolatePoseSnapshot(null, next, 0.5)).toBe(next);
  });

  it('이전 또는 다음이 추적 중이 아니면 next를 그대로 반환해야 한다', () => {
    const prev = { ...createInitialPoseSnapshot(), isTracking: false };
    const next = { ...createInitialPoseSnapshot(), isTracking: true };
    expect(interpolatePoseSnapshot(prev, next, 0.5)).toBe(next);
  });
});

describe('createInitialPoseSnapshot', () => {
  it('모든 필드가 초기 상태여야 한다', () => {
    const snapshot = createInitialPoseSnapshot();

    expect(snapshot.landmarks).toBeNull();
    expect(snapshot.worldLandmarks).toBeNull();
    expect(snapshot.poseRig).toBeNull();
    expect(snapshot.confidence).toBe(0);
    expect(snapshot.isTracking).toBe(false);
    expect(snapshot.silhouetteWidths).toBeNull();
  });
});
