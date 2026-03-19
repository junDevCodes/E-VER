import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { landmarkToThreePosition } from '@/lib/pose/coordinateTransform';
import type { GarmentFitProfile } from '@/lib/garment/garmentInstance';
import { LANDMARK } from '@/types/pose';

const MIN_REFERENCE_SIZE = 0.0001;
const MIN_BASE_SCALE = 0.15;
const MAX_BASE_SCALE = 8;
const SHOULDER_SCALE_WEIGHT = 0.6;
const TORSO_SCALE_WEIGHT = 0.4;

export interface TrackedModelTransformScratch {
  leftShoulder: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  leftHip: THREE.Vector3;
  rightHip: THREE.Vector3;
  shoulderCenter: THREE.Vector3;
  hipCenter: THREE.Vector3;
  anchor: THREE.Vector3;
  scaledAnchor: THREE.Vector3;
  position: THREE.Vector3;
  scale: THREE.Vector3;
}

export interface TrackedModelTransformOptions {
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  scaleMultiplier?: number;
  depthOffset?: number;
  sourceWidth?: number;
  sourceHeight?: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function createTrackedModelTransformScratch(): TrackedModelTransformScratch {
  return {
    leftShoulder: new THREE.Vector3(),
    rightShoulder: new THREE.Vector3(),
    leftHip: new THREE.Vector3(),
    rightHip: new THREE.Vector3(),
    shoulderCenter: new THREE.Vector3(),
    hipCenter: new THREE.Vector3(),
    anchor: new THREE.Vector3(),
    scaledAnchor: new THREE.Vector3(),
    position: new THREE.Vector3(),
    scale: new THREE.Vector3(1, 1, 1),
  };
}

export function updateTrackedModelTransform(
  fitProfile: GarmentFitProfile,
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
  scratch: TrackedModelTransformScratch,
  options: TrackedModelTransformOptions = {},
): boolean {
  if (landmarks.length < 33) {
    return false;
  }

  landmarkToThreePosition(
    landmarks[LANDMARK.LEFT_SHOULDER],
    viewportWidth,
    viewportHeight,
    {
      mirrorX: true,
      sourceWidth: options.sourceWidth,
      sourceHeight: options.sourceHeight,
      target: scratch.leftShoulder,
    },
  );
  landmarkToThreePosition(
    landmarks[LANDMARK.RIGHT_SHOULDER],
    viewportWidth,
    viewportHeight,
    {
      mirrorX: true,
      sourceWidth: options.sourceWidth,
      sourceHeight: options.sourceHeight,
      target: scratch.rightShoulder,
    },
  );
  landmarkToThreePosition(
    landmarks[LANDMARK.LEFT_HIP],
    viewportWidth,
    viewportHeight,
    {
      mirrorX: true,
      sourceWidth: options.sourceWidth,
      sourceHeight: options.sourceHeight,
      target: scratch.leftHip,
    },
  );
  landmarkToThreePosition(
    landmarks[LANDMARK.RIGHT_HIP],
    viewportWidth,
    viewportHeight,
    {
      mirrorX: true,
      sourceWidth: options.sourceWidth,
      sourceHeight: options.sourceHeight,
      target: scratch.rightHip,
    },
  );
  scratch.shoulderCenter
    .copy(scratch.leftShoulder)
    .add(scratch.rightShoulder)
    .multiplyScalar(0.5);
  scratch.hipCenter
    .copy(scratch.leftHip)
    .add(scratch.rightHip)
    .multiplyScalar(0.5);

  const trackedShoulderWidth = scratch.leftShoulder.distanceTo(scratch.rightShoulder);
  const trackedTorsoHeight = scratch.shoulderCenter.distanceTo(scratch.hipCenter);
  const widthScale =
    trackedShoulderWidth / Math.max(fitProfile.referenceWidth, MIN_REFERENCE_SIZE);
  const torsoScale =
    trackedTorsoHeight / Math.max(fitProfile.referenceTorsoHeight, MIN_REFERENCE_SIZE);
  const baseScale = clamp(
    widthScale * SHOULDER_SCALE_WEIGHT + torsoScale * TORSO_SCALE_WEIGHT,
    MIN_BASE_SCALE,
    MAX_BASE_SCALE,
  );
  const globalScale = baseScale * (options.scaleMultiplier ?? 1);

  scratch.scale.set(
    globalScale * (options.scaleX ?? 1),
    globalScale * (options.scaleY ?? 1),
    globalScale * (options.scaleZ ?? 1),
  );
  scratch.anchor.copy(scratch.shoulderCenter).add(scratch.hipCenter).multiplyScalar(0.5);
  scratch.scaledAnchor.copy(fitProfile.anchor).multiply(scratch.scale);
  scratch.position.copy(scratch.anchor).sub(scratch.scaledAnchor);
  scratch.position.z += options.depthOffset ?? 0;

  return true;
}

export function applyTrackedModelTransform(
  target: THREE.Object3D,
  scratch: TrackedModelTransformScratch,
): void {
  target.position.copy(scratch.position);
  target.scale.copy(scratch.scale);
}
