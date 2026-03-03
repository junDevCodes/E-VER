import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

/**
 * Convert MediaPipe normalized landmark (0-1 range) to Three.js world coordinates.
 *
 * MediaPipe coordinate system:
 *   x: 0 (left) → 1 (right)  — from camera's perspective
 *   y: 0 (top) → 1 (bottom)
 *   z: depth (negative = closer to camera)
 *
 * Three.js coordinate system:
 *   x: -1 (left) → 1 (right) — from viewer's perspective (mirrored)
 *   y: -1 (bottom) → 1 (top)
 *   z: negative = into screen
 */
export function landmarkToWorld(
  lm: NormalizedLandmark,
  aspect: number,
  fov: number,
): THREE.Vector3 {
  // Scale factor based on camera FOV and assumed distance
  const fovRad = (fov * Math.PI) / 180;
  const halfH = Math.tan(fovRad / 2);
  const halfW = halfH * aspect;

  // Mirror X for selfie view, flip Y for Three.js up
  const x = -(lm.x - 0.5) * 2 * halfW;
  const y = -(lm.y - 0.5) * 2 * halfH;
  const z = -(lm.z ?? 0) * 2;

  return new THREE.Vector3(x, y, z);
}

/**
 * Compute the position to anchor the hips based on MediaPipe landmarks.
 * Uses landmarks 23 (left hip) and 24 (right hip).
 */
export function computeHipsPosition(
  landmarks: NormalizedLandmark[],
  aspect: number,
  fov: number,
): THREE.Vector3 {
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  if (!leftHip || !rightHip) return new THREE.Vector3(0, 0, 0);

  const mid = {
    x: (leftHip.x + rightHip.x) / 2,
    y: (leftHip.y + rightHip.y) / 2,
    z: ((leftHip.z ?? 0) + (rightHip.z ?? 0)) / 2,
  } as NormalizedLandmark;

  return landmarkToWorld(mid, aspect, fov);
}

/**
 * Compute shoulder width in normalized coordinates (0-1 range).
 * Useful for scaling the avatar/garment to match the user's body size.
 */
export function computeShoulderWidth(
  landmarks: NormalizedLandmark[],
): number {
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  if (!leftShoulder || !rightShoulder) return 0.3;

  const dx = leftShoulder.x - rightShoulder.x;
  const dy = leftShoulder.y - rightShoulder.y;
  return Math.sqrt(dx * dx + dy * dy);
}
