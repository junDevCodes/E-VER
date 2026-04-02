import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import { clamp, normalizeAngle } from "../math";
import { computeFrameRateIndependentBlendFactor } from "../pose/frameSmoothing";
import { FacingDetector, type FacingState } from "../pose/facingDetector";
import { YawFreezeController } from "../pose/yawFreezeController";
import type { GarmentRenderAdjustment } from "../types/garment";
import type { GarmentScaleParams } from "../types/measurement";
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

// root group이 torso 회전을 이미 담당하므로 torso 본은 rest를 유지한다.
// shoulder는 제한적으로만 추종시켜
// 과한 보정 없이 팔 연결감은 남긴다.
const POSE_EXCLUDE_BONES = new Set([
  "Hips",
  "Spine",
  "Chest",
  "LeftHand",
  "RightHand",
]);
const SHOULDER_BONES = new Set(["LeftShoulder", "RightShoulder"]);
const TORSO_BONES = new Set(["Hips", "Spine", "Chest"]);
const DISPLAY_YAW_MAX_SPEED = 20;
const PITCH_BLEND_START = 0.436;
const PITCH_BLEND_RANGE = 0.175;
const SIDE_YAW_BLEND_START = 1.396;
const SIDE_YAW_BLEND_RANGE = 0.349;
const SHOULDER_REST_BLEND_FACTOR = 0.42;
const ROOT_TILT_BLEND_FACTOR = 0.28;
const ROOT_TILT_FAST_BLEND_FACTOR = 0.72;
const ROOT_TILT_DELTA_START = THREE.MathUtils.degToRad(2);
const ROOT_TILT_DELTA_RANGE = THREE.MathUtils.degToRad(14);
const ROOT_PITCH_INFLUENCE = 0.55;
const ROOT_ROLL_INFLUENCE = 0.7;
const ROOT_PITCH_LIMIT = (24 * Math.PI) / 180;
const ROOT_ROLL_LIMIT = (22 * Math.PI) / 180;

// 위치 스무딩: 빠른 이동에서는 더 빠르게 추종하되, 정지 시 잔떨림은 유지한다.
const POSITION_BLEND_FACTOR = 0.35;
const POSITION_FAST_BLEND_FACTOR = 0.85;
const POSITION_DELTA_RATIO_START = 0.02;
const POSITION_DELTA_RATIO_RANGE = 0.18;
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
  garmentScale?: GarmentScaleParams | null;
  renderAdjustment?: GarmentRenderAdjustment | null;
  viewportWidth: number;
  viewportHeight: number;
  poseFrameWidth?: number;
  poseFrameHeight?: number;
  delta: number;
}

function resolveScaleFactor(
  bodyScale: number | undefined,
  renderScale: number | undefined,
): number | undefined {
  const resolvedBodyScale = bodyScale ?? 1;
  const resolvedRenderScale = renderScale ?? 1;
  const combinedScale = resolvedBodyScale * resolvedRenderScale;

  return combinedScale === 1 ? undefined : combinedScale;
}


function stepAngleToward(current: number, target: number, maxStep: number): number {
  const delta = normalizeAngle(target - current);
  if (Math.abs(delta) <= maxStep) {
    return normalizeAngle(target);
  }
  return normalizeAngle(current + Math.sign(delta) * maxStep);
}

export function resolveAdaptiveBlendFactor(
  baseBlendFactorAt60Fps: number,
  maxBlendFactorAt60Fps: number,
  motionAmount: number,
  motionStart: number,
  motionRange: number,
  deltaSeconds: number,
): number {
  const motionWeight = clamp(
    (motionAmount - motionStart) / Math.max(motionRange, 1e-6),
    0,
    1,
  );
  const blendFactorAt60Fps = THREE.MathUtils.lerp(
    baseBlendFactorAt60Fps,
    maxBlendFactorAt60Fps,
    motionWeight,
  );

  return computeFrameRateIndependentBlendFactor(blendFactorAt60Fps, deltaSeconds);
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
  garmentScale = null,
  renderAdjustment = null,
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
      scaleX: resolveScaleFactor(garmentScale?.scaleX, renderAdjustment?.scaleX),
      scaleY: resolveScaleFactor(garmentScale?.scaleY, renderAdjustment?.scaleY),
      scaleZ: resolveScaleFactor(garmentScale?.scaleZ, renderAdjustment?.scaleZ),
      offsetX: renderAdjustment?.offsetX,
      offsetY: renderAdjustment?.offsetY,
      depthOffset: renderAdjustment?.depthOffset,
      scaleMultiplier: garmentScale?.fitEaseScale,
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
        const positionDeltaRatio =
          garmentRoot.position.distanceTo(scratch.position) / Math.max(bodyAxisLength, 0.001);
        garmentRoot.position.lerp(
          scratch.position,
          resolveAdaptiveBlendFactor(
            POSITION_BLEND_FACTOR,
            POSITION_FAST_BLEND_FACTOR,
            positionDeltaRatio,
            POSITION_DELTA_RATIO_START,
            POSITION_DELTA_RATIO_RANGE,
            delta,
          ),
        );
      }

      const rootTiltDelta = Math.max(
        Math.abs((motionState.displayPitch ?? targetPitch) - targetPitch),
        Math.abs((motionState.displayRoll ?? targetRoll) - targetRoll),
      );
      const rootTiltBlendFactor = resolveAdaptiveBlendFactor(
        ROOT_TILT_BLEND_FACTOR,
        ROOT_TILT_FAST_BLEND_FACTOR,
        rootTiltDelta,
        ROOT_TILT_DELTA_START,
        ROOT_TILT_DELTA_RANGE,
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
      excludeBones: POSE_EXCLUDE_BONES,
    });
    blendBonesToRest(
      boneBindingMap,
      SHOULDER_REST_BLEND_FACTOR,
      delta,
      SHOULDER_BONES,
    );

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
      excludeBones: POSE_EXCLUDE_BONES,
    });
    blendBonesToRest(
      boneBindingMap,
      SHOULDER_REST_BLEND_FACTOR,
      delta,
      SHOULDER_BONES,
    );

    const yawBlend = clamp(
      (Math.abs(stableYaw) - SIDE_YAW_BLEND_START) / SIDE_YAW_BLEND_RANGE,
      0,
      1,
    );
    blendBonesToRest(boneBindingMap, yawBlend, delta);
  }

  return facingState;
}
