import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import { projectPoseLandmarksToCanvas } from '@/lib/ar/compositing/poseDebugCanvas';

function createLandmark(
  x: number,
  y: number,
  visibility: number = 1,
): NormalizedLandmark {
  return {
    x,
    y,
    z: 0,
    visibility,
  };
}

describe('poseDebugCanvas', () => {
  it('cover 기준으로 세로 스테이지에 맞는 좌표를 계산한다 (셀피 미러)', () => {
    const [center] = projectPoseLandmarksToCanvas(
      [createLandmark(0.5, 0.5)],
      320,
      560,
      1280,
      720,
    );

    // 중앙 랜드마크는 미러링해도 중앙에 위치
    expect(center.x).toBeCloseTo(160);
    expect(center.y).toBeCloseTo(280);
    expect(center.visible).toBe(true);
  });

  it('미러링 시 원본 좌측 끝은 화면 우측으로, 원본 우측 끝은 화면 좌측으로 이동한다', () => {
    const [rawLeft, rawRight] = projectPoseLandmarksToCanvas(
      [createLandmark(0, 0.5), createLandmark(1, 0.5)],
      320,
      560,
      1280,
      720,
    );

    // 원본 x=0 (좌) → 미러 후 화면 우측으로 이동 (스테이지 바깥)
    expect(rawLeft.x).toBeGreaterThan(320);
    // 원본 x=1 (우) → 미러 후 화면 좌측으로 이동 (스테이지 바깥)
    expect(rawRight.x).toBeLessThan(0);
  });

  it('mirrorX=false 시 원본 좌표 그대로 투영한다', () => {
    const [left, right] = projectPoseLandmarksToCanvas(
      [createLandmark(0, 0.5), createLandmark(1, 0.5)],
      320,
      560,
      1280,
      720,
      false,
    );

    expect(left.x).toBeLessThan(0);
    expect(right.x).toBeGreaterThan(320);
  });
});
