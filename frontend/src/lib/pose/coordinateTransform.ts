/**
 * MediaPipe ↔ Three.js 좌표계 변환.
 *
 * - MediaPipe: x (0→1, 좌→우), y (0→1, 상→하), z (깊이, 카메라 방향 음수)
 * - Three.js OrthographicCamera: x (좌→우), y (하→상), z (카메라 방향)
 */
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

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
  mirrorX: boolean = false,
  target?: THREE.Vector3,
): THREE.Vector3 {
  // x: 0→1을 -width/2→+width/2로 변환하고, 필요 시 좌우를 반전한다.
  const x = (mirrorX ? -(landmark.x - 0.5) : landmark.x - 0.5) * viewportWidth;
  // y: 0→1을 +height/2→-height/2로 (상하 반전)
  const y = -(landmark.y - 0.5) * viewportHeight;
  // z: MediaPipe의 z는 깊이 (작을수록 카메라에 가까움)
  const z = -(landmark.z ?? 0) * viewportWidth * 0.5;

  if (target) {
    return target.set(x, y, z);
  }
  return new THREE.Vector3(x, y, z);
}

/**
 * 두 랜드마크의 중간점을 Three.js 좌표로 반환.
 */
export function midpointToThree(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
  mirrorX: boolean = false,
  target?: THREE.Vector3,
): THREE.Vector3 {
  const mid: NormalizedLandmark = {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: ((a.z ?? 0) + (b.z ?? 0)) / 2,
    visibility: Math.min(a.visibility ?? 0, b.visibility ?? 0),
  };
  return landmarkToThreePosition(mid, viewportWidth, viewportHeight, mirrorX, target);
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
