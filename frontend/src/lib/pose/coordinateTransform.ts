/**
 * MediaPipe ↔ Three.js 좌표계 변환.
 *
 * - MediaPipe: x (0→1, 좌→우), y (0→1, 상→하), z (깊이, 카메라 방향 음수)
 * - Three.js OrthographicCamera: x (좌→우), y (하→상), z (카메라 방향)
 */
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { computeCoverRect } from '@/lib/compositing/videoCover';

export interface CoordinateTransformOptions {
  mirrorX?: boolean;
  sourceWidth?: number;
  sourceHeight?: number;
  target?: THREE.Vector3;
}

function resolveCoordinateTransformOptions(
  mirrorXOrOptions: boolean | CoordinateTransformOptions,
  target?: THREE.Vector3,
): Required<CoordinateTransformOptions> {
  if (typeof mirrorXOrOptions === 'boolean') {
    return {
      mirrorX: mirrorXOrOptions,
      sourceWidth: 0,
      sourceHeight: 0,
      target: target ?? new THREE.Vector3(),
    };
  }

  return {
    mirrorX: mirrorXOrOptions.mirrorX ?? false,
    sourceWidth: mirrorXOrOptions.sourceWidth ?? 0,
    sourceHeight: mirrorXOrOptions.sourceHeight ?? 0,
    target: mirrorXOrOptions.target ?? target ?? new THREE.Vector3(),
  };
}

/**
 * MediaPipe 정규화 좌표를 Three.js OrthographicCamera 좌표로 변환.
 * @param landmark - MediaPipe 랜드마크 (0-1 정규화)
 * @param viewportWidth - R3F viewport 너비 (Three.js 월드 단위)
 * @param viewportHeight - R3F viewport 높이 (Three.js 월드 단위)
 */
export function landmarkToThreePosition(
  landmark: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
  mirrorXOrOptions: boolean | CoordinateTransformOptions = false,
  target?: THREE.Vector3,
): THREE.Vector3 {
  const options = resolveCoordinateTransformOptions(mirrorXOrOptions, target);
  const sourceWidth = options.sourceWidth || viewportWidth;
  const sourceHeight = options.sourceHeight || viewportHeight;
  const coverRect = computeCoverRect(
    viewportWidth,
    viewportHeight,
    sourceWidth,
    sourceHeight,
  );
  const normalizedX = options.mirrorX ? 1 - landmark.x : landmark.x;
  const coverX = coverRect.x + normalizedX * coverRect.width;
  const coverY = coverRect.y + landmark.y * coverRect.height;
  // x: cover 배치까지 반영한 화면 좌표를 월드 좌표로 변환한다.
  const x = coverX - viewportWidth * 0.5;
  // y: 화면 상단 원점을 중심 원점으로 변환한다.
  const y = viewportHeight * 0.5 - coverY;
  // z: MediaPipe의 z는 깊이 (작을수록 카메라에 가까움)
  const z = -(landmark.z ?? 0) * coverRect.width * 0.5;

  return options.target.set(x, y, z);
}

/**
 * 두 랜드마크의 중간점을 Three.js 좌표로 반환.
 */
export function midpointToThree(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
  mirrorXOrOptions: boolean | CoordinateTransformOptions = false,
  target?: THREE.Vector3,
): THREE.Vector3 {
  const mid: NormalizedLandmark = {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: ((a.z ?? 0) + (b.z ?? 0)) / 2,
    visibility: Math.min(a.visibility ?? 0, b.visibility ?? 0),
  };
  return landmarkToThreePosition(
    mid,
    viewportWidth,
    viewportHeight,
    mirrorXOrOptions,
    target,
  );
}

/**
 * 두 랜드마크 간 거리를 viewport 단위로 반환.
 */
export function landmarkDistance(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
): number {
  const dx = (a.x - b.x) * viewportWidth;
  const dy = (a.y - b.y) * viewportHeight;
  return Math.sqrt(dx * dx + dy * dy);
}
