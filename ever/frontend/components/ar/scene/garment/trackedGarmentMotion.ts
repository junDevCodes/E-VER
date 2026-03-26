import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import * as THREE from 'three';
import type {
  GarmentBoneBindingMap,
  GarmentFitProfile,
} from '@/lib/ar/garment/garmentInstance';
import {
  applyTrackedModelTransform,
  createTrackedModelTransformScratch,
  updateTrackedModelTransform,
  type TrackedModelTransformScratch,
} from '@/lib/ar/garment/trackedModelTransform';
import {
  FacingDetector,
  type FacingState,
} from '@/lib/ar/pose/facing-detector';
import { YawFreezeController } from '@/lib/ar/pose/yaw-freeze-controller';
import {
  applyLandmarkPoseToGarment,
  blendBonesToRest,
  type PoseApplicationRefs,
} from './usePoseApplication';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const HAND_EXCLUDE = new Set(['LeftHand', 'RightHand']);
const TORSO_BONES = new Set(['Hips', 'Spine', 'Chest']);
const DISPLAY_YAW_MAX_SPEED = 20;
const PITCH_BLEND_START = 0.436;
const PITCH_BLEND_RANGE = 0.175;
const SIDE_YAW_BLEND_START = 1.396;
const SIDE_YAW_BLEND_RANGE = 0.349;

export interface TrackedGarmentMotionState {
  transformScratch: TrackedModelTransformScratch;
  facingDetector: FacingDetector;
  yawFreezeController: YawFreezeController;
  displayYaw: number | null;
  lastFacingState: FacingState | null;
}

export interface UpdateTrackedGarmentMotionParams {
  fitProfile: GarmentFitProfile;
  garmentRoot: THREE.Group;
  boneBindingMap: GarmentBoneBindingMap;
  poseRefs: PoseApplicationRefs;
  motionState: TrackedGarmentMotionState;
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks?: NormalizedLandmark[] | null;
  viewportWidth: number;
  viewportHeight: number;
  poseFrameWidth?: number;
  poseFrameHeight?: number;
  delta: number;
}

export interface TrackedGarmentMotionResult {
  facingState: FacingState;
  displayYaw: number;
  isYawFrozen: boolean;
  poseCoordinateSpace: 'normalized' | 'world';
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalizeAngle(angle: number): number {
  let normalized = angle;

  while (normalized <= -Math.PI) {
    normalized += Math.PI * 2;
  }

  while (normalized > Math.PI) {
    normalized -= Math.PI * 2;
  }

  return normalized;
}

function stepAngleToward(current: number, target: number, maxStep: number): number {
  const delta = normalizeAngle(target - current);

  if (Math.abs(delta) <= maxStep) {
    return normalizeAngle(target);
  }

  return normalizeAngle(current + Math.sign(delta) * maxStep);
}

export function createTrackedGarmentMotionState(): TrackedGarmentMotionState {
  return {
    transformScratch: createTrackedModelTransformScratch(),
    facingDetector: new FacingDetector(),
    yawFreezeController: new YawFreezeController(),
    displayYaw: null,
    lastFacingState: null,
  };
}

export function resetTrackedGarmentMotionState(
  state: TrackedGarmentMotionState,
): void {
  state.transformScratch = createTrackedModelTransformScratch();
  state.facingDetector.reset();
  state.yawFreezeController.reset();
  state.displayYaw = null;
  state.lastFacingState = null;
}

export function updateTrackedGarmentMotion({
  fitProfile,
  garmentRoot,
  boneBindingMap,
  poseRefs,
  motionState,
  landmarks,
  worldLandmarks = null,
  viewportWidth,
  viewportHeight,
  poseFrameWidth,
  poseFrameHeight,
  delta,
}: UpdateTrackedGarmentMotionParams): TrackedGarmentMotionResult | null {
  if (!landmarks || landmarks.length < 33) {
    return null;
  }

  const scratch = motionState.transformScratch;
  const poseCoordinateSpace =
    worldLandmarks && worldLandmarks.length >= 33 ? 'world' : 'normalized';
  const poseLandmarks =
    poseCoordinateSpace === 'world' ? worldLandmarks! : landmarks;

  updateTrackedModelTransform(
    fitProfile,
    landmarks,
    viewportWidth,
    viewportHeight,
    scratch,
    {
      sourceWidth: poseFrameWidth,
      sourceHeight: poseFrameHeight,
      worldLandmarks,
    },
  );

  const deltaY = scratch.shoulderCenter.y - scratch.hipCenter.y;
  const bodyAxisLength = scratch.shoulderCenter.distanceTo(scratch.hipCenter);
  const pitch = Math.acos(
    clamp(Math.abs(deltaY) / Math.max(bodyAxisLength, 0.001), 0, 1),
  );

  const rawYaw = scratch.effectiveYaw;
  const yaw = rawYaw > 0 ? rawYaw - Math.PI : rawYaw + Math.PI;
  const facingState = motionState.facingDetector.update(landmarks, yaw, pitch);
  const stableYaw = facingState.bodyYaw;
  const nextDisplayYaw =
    motionState.displayYaw === null
      ? stableYaw
      : stepAngleToward(
          motionState.displayYaw,
          stableYaw,
          DISPLAY_YAW_MAX_SPEED * delta,
        );
  const yawFreezeState = motionState.yawFreezeController.update(
    facingState.zone,
    stableYaw,
    nextDisplayYaw,
  );
  const isYawFrozen = yawFreezeState.isFrozen;
  const displayYaw = isYawFrozen
    ? (yawFreezeState.frozenYaw ?? nextDisplayYaw)
    : nextDisplayYaw;

  motionState.displayYaw = displayYaw;
  motionState.lastFacingState = facingState;

  if (facingState.zone !== 'back' && !isYawFrozen) {
    applyTrackedModelTransform(garmentRoot, scratch);
  }

  garmentRoot.quaternion.setFromAxisAngle(Y_AXIS, displayYaw);

  if (facingState.zone === 'front' && !isYawFrozen) {
    applyLandmarkPoseToGarment(
      poseLandmarks,
      boneBindingMap,
      poseRefs,
      {
        coordinateSpace: poseCoordinateSpace,
        excludeBones: HAND_EXCLUDE,
      },
    );

    if (facingState.pitchClamped) {
      const pitchBlendFactor = clamp(
        (Math.abs(pitch) - PITCH_BLEND_START) / PITCH_BLEND_RANGE,
        0,
        1,
      );
      blendBonesToRest(
        boneBindingMap,
        pitchBlendFactor,
        delta,
        TORSO_BONES,
      );
    }
  } else if (facingState.zone === 'side' && !isYawFrozen) {
    applyLandmarkPoseToGarment(
      poseLandmarks,
      boneBindingMap,
      poseRefs,
      {
        coordinateSpace: poseCoordinateSpace,
        excludeBones: HAND_EXCLUDE,
      },
    );

    const yawBlend = clamp(
      (Math.abs(stableYaw) - SIDE_YAW_BLEND_START) / SIDE_YAW_BLEND_RANGE,
      0,
      1,
    );
    blendBonesToRest(boneBindingMap, yawBlend, delta);
  }

  return {
    facingState,
    displayYaw,
    isYawFrozen,
    poseCoordinateSpace,
  };
}
