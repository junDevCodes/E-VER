import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import { computeFrameRateIndependentBlendFactor } from "../pose/frameSmoothing";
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

const HAND_EXCLUDE = new Set(["LeftHand", "RightHand"]);
const TORSO_BONES = new Set(["Hips", "Spine", "Chest"]);
const DISPLAY_YAW_MAX_SPEED = 20;
const PITCH_BLEND_START = 0.436;
const PITCH_BLEND_RANGE = 0.175;
const SIDE_YAW_BLEND_START = 1.396;
const SIDE_YAW_BLEND_RANGE = 0.349;
const ROOT_TILT_BLEND_FACTOR = 0.28;
const ROOT_PITCH_INFLUENCE = 0.55;
const ROOT_ROLL_INFLUENCE = 0.7;
const ROOT_PITCH_LIMIT = (24 * Math.PI) / 180;
const ROOT_ROLL_LIMIT = (22 * Math.PI) / 180;

// 위치 스무딩: 본 SLERP와의 위상 불일치 방지
const POSITION_BLEND_FACTOR = 0.35;
const ROOT_ROTATION_EULER = new THREE.Euler(0, 0, 0, 'YXZ');

export interface TrackedGarmentMotionState {
  transformScratch: TrackedModelTransformScratch;
  facingDetector: FacingDetector;
  yawFreezeController: YawFreezeController;
  displayYaw: number | null;
  displayPitch: number | null;
  displayRoll: number | null;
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
    displayPitch: null,
    displayRoll: null,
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
  state.displayPitch = null;
  state.displayRoll = null;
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
      deltaSeconds: delta,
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
  );
  const isYawFrozen = yawFreezeState.isFrozen;
  const displayYaw = isYawFrozen
    ? (yawFreezeState.frozenYaw ?? nextDisplayYaw)
    : nextDisplayYaw;
  const tiltZoneWeight = facingState.zone === 'side' ? 0.6 : 1;
  const targetPitch = clamp(
    scratch.bodyPitch * ROOT_PITCH_INFLUENCE,
    -ROOT_PITCH_LIMIT,
    ROOT_PITCH_LIMIT,
  );
  const targetRoll = clamp(
    scratch.bodyRoll * ROOT_ROLL_INFLUENCE * tiltZoneWeight,
    -ROOT_ROLL_LIMIT,
    ROOT_ROLL_LIMIT,
  );

  motionState.displayYaw = displayYaw;
  motionState.lastFacingState = facingState;

  if (facingState.zone !== "back") {
    if (!isYawFrozen) {
      garmentRoot.scale.copy(scratch.scale);
      if (!motionState.hasInitialPosition) {
        garmentRoot.position.copy(scratch.position);
        motionState.hasInitialPosition = true;
      } else {
        garmentRoot.position.lerp(
          scratch.position,
          computeFrameRateIndependentBlendFactor(POSITION_BLEND_FACTOR, delta),
        );
      }

      const rootTiltBlendFactor = computeFrameRateIndependentBlendFactor(
        ROOT_TILT_BLEND_FACTOR,
        delta,
      );
      motionState.displayPitch =
        motionState.displayPitch === null
          ? targetPitch
          : THREE.MathUtils.lerp(
              motionState.displayPitch,
              targetPitch,
              rootTiltBlendFactor,
            );
      motionState.displayRoll =
        motionState.displayRoll === null
          ? targetRoll
          : THREE.MathUtils.lerp(
              motionState.displayRoll,
              targetRoll,
              rootTiltBlendFactor,
            );
    }

    garmentRoot.quaternion.setFromEuler(
      ROOT_ROTATION_EULER.set(
        motionState.displayPitch ?? 0,
        displayYaw,
        motionState.displayRoll ?? 0,
      ),
    );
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
