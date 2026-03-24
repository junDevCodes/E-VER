import { describe, expect, it } from 'vitest';
import {
  landmarkDistance,
  landmarkToThreePosition,
  midpointToThree,
} from '@/lib/ar/pose/coordinateTransform';

const VIEWPORT_WIDTH = 10;
const VIEWPORT_HEIGHT = 20;

describe('coordinateTransform', () => {
  it('랜드마크 중앙값 변환 시 원점을 반환해야 한다', () => {
    const result = midpointToThree(
      { x: 0.5, y: 0.5, z: 0, visibility: 1 },
      { x: 0.5, y: 0.5, z: 0, visibility: 1 },
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
    );

    expect(result.x).toBeCloseTo(0);
    expect(result.y).toBeCloseTo(0);
    expect(result.z).toBeCloseTo(0);
  });

  it('좌상단 랜드마크 변환 시 음수 X와 양수 Y를 반환해야 한다', () => {
    const result = landmarkToThreePosition(
      { x: 0, y: 0, z: 0, visibility: 1 },
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
    );

    expect(result.x).toBeLessThan(0);
    expect(result.y).toBeGreaterThan(0);
  });

  it('미러링 적용 시 좌우가 반전되어야 한다', () => {
    const original = landmarkToThreePosition(
      { x: 0.2, y: 0.5, z: 0, visibility: 1 },
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
    );
    const mirrored = landmarkToThreePosition(
      { x: 0.2, y: 0.5, z: 0, visibility: 1 },
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      true,
    );

    expect(mirrored.x).toBeCloseTo(-original.x);
    expect(mirrored.y).toBeCloseTo(original.y);
  });

  it('두 랜드마크 거리 계산값을 반환해야 한다', () => {
    const distance = landmarkDistance(
      { x: 0.1, y: 0.2, z: 0, visibility: 1 },
      { x: 0.4, y: 0.6, z: 0, visibility: 1 },
      100,
      200,
    );

    expect(distance).toBeCloseTo(Math.hypot(30, 80));
  });

  it('viewport와 소스 종횡비가 같으면 기존 중심 정렬을 유지해야 한다', () => {
    const position = landmarkToThreePosition(
      { x: 0.25, y: 0.75, z: -0.2, visibility: 1 },
      10,
      10,
      {
        mirrorX: true,
        sourceWidth: 10,
        sourceHeight: 10,
      },
    );

    expect(position.x).toBeCloseTo(2.5);
    expect(position.y).toBeCloseTo(-2.5);
    expect(position.z).toBeCloseTo(1);
  });

  it('cover crop이 걸린 화면에서도 실제 비디오 위치로 변환해야 한다', () => {
    const position = landmarkToThreePosition(
      { x: 0.2, y: 0.5, z: 0, visibility: 1 },
      10,
      10,
      {
        mirrorX: true,
        sourceWidth: 16,
        sourceHeight: 9,
      },
    );

    expect(position.x).toBeCloseTo(5.3333333);
    expect(position.y).toBeCloseTo(0);
  });
});
