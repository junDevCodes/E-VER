import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import { FacingDetector, type FacingState } from "../pose/facingDetector";
import { YawFreezeController } from "../pose/yawFreezeController";
import type { GarmentBoneBindingMap, GarmentFitProfile } from "./garmentFitProfile";
import {
  createTrackedModelTransformScratch,
  updateTrackedModelTransform,
  type TrackedModelTransformScratch,
} from "./trackedModelTransform";
import {
  applyLandmarkPoseToGarment,
  blendBonesToRest,
  type PoseApplicationRefs,
} from "./poseApplication";

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const HAND_EXCLUDE = new Set(["LeftHand", "RightHand"]);
const TORSO_BONES = new Set(["Hips", "Spine", "Chest"]);
const DISPLAY_YAW_MAX_SPEED = 20;
const PITCH_BLEND_START = 0.436;
const PITCH_BLEND_RANGE = 0.175;
const SIDE_YAW_BLEND_START = 1.396;
const SIDE_YAW_BLEND_RANGE = 0.349;
const POSITION_BLEND_FACTOR = 0.35;

export interface TrackedGarmentMotionState {
  transformScratch: TrackedModelTransformScratch;
  facingDetector: FacingDetector;
  yawFreezeController: YawFreezeController;
  displayYaw: number | null;
  lastFacingState: FacingState | null;
  hasInitialPosition: boolean;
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

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalizeAngle(angle: number): number {
  let normalized = angle;
  while (normalized <= -Math.PI) normalized += Math.PI * 2;
  while (normalized > Math.PI) normalized -= Math.PI * 2;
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
    hasInitialPosition: false,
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
  state.hasInitialPosition = false;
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
}: UpdateTrackedGarmentMotionParams): FacingState | null {
  if (!landmarks || landmarks.length < 33) {
    return null;
  }

  const scratch = motionState.transformScratch;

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

  if (facingState.zone !== "back") {
    if (!isYawFrozen) {
      garmentRoot.scale.copy(scratch.scale);
      if (!motionState.hasInitialPosition) {
        garmentRoot.position.copy(scratch.position);
        motionState.hasInitialPosition = true;
      } else {
        garmentRoot.position.lerp(scratch.position, POSITION_BLEND_FACTOR);
      }
    }

    garmentRoot.quaternion.setFromAxisAngle(Y_AXIS, displayYaw);
  }

  if (facingState.zone === "front" && !isYawFrozen) {
    applyLandmarkPoseToGarment(landmarks, boneBindingMap, poseRefs, {
      coordinateSpace: "normalized",
      excludeBones: HAND_EXCLUDE,
    });

    if (facingState.pitchClamped) {
      const pitchBlendFactor = clamp(
        (Math.abs(pitch) - PITCH_BLEND_START) / PITCH_BLEND_RANGE,
        0,
        1,
      );
      blendBonesToRest(boneBindingMap, pitchBlendFactor, delta, TORSO_BONES);
    }
  } else if (facingState.zone === "side" && !isYawFrozen) {
    applyLandmarkPoseToGarment(landmarks, boneBindingMap, poseRefs, {
      coordinateSpace: "normalized",
      excludeBones: HAND_EXCLUDE,
    });

    const yawBlend = clamp(
      (Math.abs(stableYaw) - SIDE_YAW_BLEND_START) / SIDE_YAW_BLEND_RANGE,
      0,
      1,
    );
    blendBonesToRest(boneBindingMap, yawBlend, delta);
  }

  return facingState;
}
