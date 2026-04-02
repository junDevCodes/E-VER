import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import { clamp, normalizeAngle } from "../math";
import { computeFrameRateIndependentBlendFactor } from "../pose/frameSmoothing";
import { landmarkToThreePosition } from "../pose/coordinateTransform";
import { LANDMARK } from "../types/pose";
import type { GarmentFitProfile } from "./garmentFitProfile";
import {
  computeGarmentRootQuaternion,
  computeStableShoulderWidth,
} from "./fitMotion";

const MIN_REFERENCE_SIZE = 0.0001;
const MIN_BASE_SCALE = 0.15;
const MAX_BASE_SCALE = 8;
const MIN_ROOT_FORWARD_LENGTH = 0.0001;
const MIN_BODY_HEIGHT_RATIO_TO_TORSO = 1.45;
const BODY_HEIGHT_SCALE_BLEND_FACTOR = 0.35;
const BODY_PITCH_COMPENSATION_START = 0.08;
const BODY_PITCH_COMPENSATION_RANGE = 0.42;
const BODY_PITCH_COMPENSATION_WEIGHT = 0.82;
const MAX_BODY_PITCH_COMPENSATION_RADIANS = Math.PI / 4;
const MIN_BODY_PITCH_COSINE = 0.76;
const DEPTH_LENGTH_BLEND_FACTOR = 0.88;
const MAX_DEPTH_LENGTH_RATIO = 1.32;
const STABLE_TORSO_RATIO_BLEND_FACTOR = 0.2;
const SHOULDER_ANCHORED_TORSO_MAX_RATIO = 1.3;
const TORSO_COMPRESSION_START = 0.08;
const TORSO_COMPRESSION_RANGE = 0.14;
const HEIGHT_SCALE_TORSO_BASE_WEIGHT = 0.55;
const HEIGHT_SCALE_TORSO_LEAN_BONUS = 0.2;
const SCALE_MIN_BLEND_FACTOR = 0.18;
const SCALE_MAX_BLEND_FACTOR = 0.55;
const SCALE_VELOCITY_GAIN = 6.0;
const SCALE_VELOCITY_SMOOTHING = 0.3;
const DEPTH_RATIO_MAX_CHANGE = 0.08;
const MIN_DEPTH_PROXY = 0.05;
// 정면 시점에서 MediaPipe z 좌표 노이즈로 인한 스케일 과다 보정을 방지한다.
// 측면 시점에서는 2D 투영이 실제 길이를 과소평가하므로 depth 보정을 유지한다.
const DEPTH_YAW_RAMP_START = 0.25;
const DEPTH_YAW_RAMP_END = 0.7;
const MIN_DEPTH_BLEND_AT_FRONT = 0;
const MAX_DEPTH_LENGTH_RATIO_FRONT = 1.08;
const MAX_BODY_TO_TORSO_SCALE_RATIO = 1.35;
const MIN_BODY_TO_TORSO_SCALE_RATIO = 0.7;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const tempRootQuaternion = new THREE.Quaternion();
const tempForward = new THREE.Vector3();
const tempDisplayTiltQuaternion = new THREE.Quaternion();
const tempDisplayTiltEuler = new THREE.Euler(0, 0, 0, 'YXZ');

type LandmarkSelection = number | readonly [number, number];

const BODY_TOP_CANDIDATES: readonly LandmarkSelection[] = [
  [LANDMARK.LEFT_EAR, LANDMARK.RIGHT_EAR],
  LANDMARK.NOSE,
  [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER],
];

const BODY_BOTTOM_CANDIDATES: readonly LandmarkSelection[] = [
  [LANDMARK.LEFT_ANKLE, LANDMARK.RIGHT_ANKLE],
  [LANDMARK.LEFT_HEEL, LANDMARK.RIGHT_HEEL],
  [LANDMARK.LEFT_FOOT_INDEX, LANDMARK.RIGHT_FOOT_INDEX],
];

export interface TrackedModelTransformScratch {
  leftShoulder: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  leftHip: THREE.Vector3;
  rightHip: THREE.Vector3;
  shoulderCenter: THREE.Vector3;
  hipCenter: THREE.Vector3;
  bodyTop: THREE.Vector3;
  bodyBottom: THREE.Vector3;
  anchor: THREE.Vector3;
  scaledAnchor: THREE.Vector3;
  position: THREE.Vector3;
  scale: THREE.Vector3;
  rootQuaternion: THREE.Quaternion;
  bodyPitch: number;
  bodyRoll: number;
  stabilizedBodyHeightScale: number | null;
  stableTorsoHeightToShoulderRatio: number | null;
  smoothedGlobalScale: number;
  hasSmoothedGlobalScale: boolean;
  effectiveYaw: number;
  previousDepthProxy: number;
  scaleVelocity: number;
  smoothedXDeviation: number;
  smoothedAnchor: THREE.Vector3;
  hasSmoothedAnchor: boolean;
}

export interface TrackedModelTransformOptions {
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  offsetX?: number;
  offsetY?: number;
  scaleMultiplier?: number;
  depthOffset?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  bodyYaw?: number;
  worldLandmarks?: NormalizedLandmark[] | null;
  deltaSeconds?: number;
}


export function createTrackedModelTransformScratch(): TrackedModelTransformScratch {
  return {
    leftShoulder: new THREE.Vector3(),
    rightShoulder: new THREE.Vector3(),
    leftHip: new THREE.Vector3(),
    rightHip: new THREE.Vector3(),
    shoulderCenter: new THREE.Vector3(),
    hipCenter: new THREE.Vector3(),
    bodyTop: new THREE.Vector3(),
    bodyBottom: new THREE.Vector3(),
    anchor: new THREE.Vector3(),
    scaledAnchor: new THREE.Vector3(),
    position: new THREE.Vector3(),
    scale: new THREE.Vector3(1, 1, 1),
    rootQuaternion: new THREE.Quaternion(),
    bodyPitch: 0,
    bodyRoll: 0,
    stabilizedBodyHeightScale: null,
    stableTorsoHeightToShoulderRatio: null,
    smoothedGlobalScale: 1,
    hasSmoothedGlobalScale: false,
    effectiveYaw: 0,
    previousDepthProxy: 0,
    scaleVelocity: 0,
    smoothedXDeviation: 1,
    smoothedAnchor: new THREE.Vector3(),
    hasSmoothedAnchor: false,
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

  const deltaSeconds = options.deltaSeconds;

  landmarkToThreePosition(landmarks[LANDMARK.LEFT_SHOULDER], viewportWidth, viewportHeight, {
    mirrorX: true,
    sourceWidth: options.sourceWidth,
    sourceHeight: options.sourceHeight,
    target: scratch.leftShoulder,
  });
  landmarkToThreePosition(landmarks[LANDMARK.RIGHT_SHOULDER], viewportWidth, viewportHeight, {
    mirrorX: true,
    sourceWidth: options.sourceWidth,
    sourceHeight: options.sourceHeight,
    target: scratch.rightShoulder,
  });
  landmarkToThreePosition(landmarks[LANDMARK.LEFT_HIP], viewportWidth, viewportHeight, {
    mirrorX: true,
    sourceWidth: options.sourceWidth,
    sourceHeight: options.sourceHeight,
    target: scratch.leftHip,
  });
  landmarkToThreePosition(landmarks[LANDMARK.RIGHT_HIP], viewportWidth, viewportHeight, {
    mirrorX: true,
    sourceWidth: options.sourceWidth,
    sourceHeight: options.sourceHeight,
    target: scratch.rightHip,
  });

  scratch.shoulderCenter.copy(scratch.leftShoulder).add(scratch.rightShoulder).multiplyScalar(0.5);
  scratch.hipCenter.copy(scratch.leftHip).add(scratch.rightHip).multiplyScalar(0.5);

  const rootQuaternion = computeGarmentRootQuaternion(
    {
      leftShoulder: scratch.rightShoulder,
      rightShoulder: scratch.leftShoulder,
      leftHip: scratch.rightHip,
      rightHip: scratch.leftHip,
    },
    tempRootQuaternion,
  );
  const inferredBodyYaw = rootQuaternion ? extractBodyYaw(rootQuaternion) : 0;
  const effectiveBodyYaw = resolveEffectiveBodyYaw(options.bodyYaw, inferredBodyYaw);
  if (rootQuaternion) {
    scratch.rootQuaternion.copy(rootQuaternion);
    resolveDisplaySpaceRootTilt(scratch.rootQuaternion, scratch);
  } else {
    scratch.rootQuaternion.identity();
    scratch.bodyPitch = 0;
    scratch.bodyRoll = 0;
  }
  scratch.effectiveYaw = effectiveBodyYaw;

  const trackedProjectedShoulderWidth = distanceXY(scratch.leftShoulder, scratch.rightShoulder);
  const trackedProjectedTorsoHeight = distanceXY(scratch.shoulderCenter, scratch.hipCenter);
  const trackedBaseTorsoHeight = computeStabilizedSegmentLength(
    trackedProjectedTorsoHeight,
    scratch.shoulderCenter.distanceTo(scratch.hipCenter),
    scratch.bodyPitch,
    effectiveBodyYaw,
  );
  const trackedShoulderWidth = computeStableShoulderWidth({
    projectedShoulderWidth: trackedProjectedShoulderWidth,
    projectedTorsoHeight: trackedBaseTorsoHeight,
    bodyYaw: effectiveBodyYaw,
    worldLandmarks: options.worldLandmarks,
  });
  const {
    torsoHeight: trackedTorsoHeight,
    leanInfluence,
  } = resolveShoulderAnchoredTorsoHeight(
    trackedBaseTorsoHeight,
    trackedShoulderWidth,
    fitProfile,
    scratch,
    deltaSeconds,
  );

  const torsoScale =
    trackedTorsoHeight / Math.max(fitProfile.referenceTorsoHeight, MIN_REFERENCE_SIZE);
  const trackedBodyHeight = resolveTrackedBodyHeight(
    landmarks,
    viewportWidth,
    viewportHeight,
    trackedTorsoHeight,
    scratch,
    options,
  );
  const rawBodyHeightScale =
    trackedBodyHeight !== null
      ? trackedBodyHeight / Math.max(fitProfile.trackingHeight, MIN_REFERENCE_SIZE)
      : null;
  const bodyHeightScale = resolveStabilizedBodyHeightScale(
    rawBodyHeightScale,
    scratch,
    deltaSeconds,
  );
  const constrainedBodyHeightScale =
    bodyHeightScale !== null && torsoScale > MIN_REFERENCE_SIZE
      ? clamp(
          bodyHeightScale,
          torsoScale * MIN_BODY_TO_TORSO_SCALE_RATIO,
          torsoScale * MAX_BODY_TO_TORSO_SCALE_RATIO,
        )
      : bodyHeightScale;

  const torsoWeight = constrainedBodyHeightScale !== null
    ? clamp(
        HEIGHT_SCALE_TORSO_BASE_WEIGHT
          + leanInfluence * HEIGHT_SCALE_TORSO_LEAN_BONUS,
        HEIGHT_SCALE_TORSO_BASE_WEIGHT,
        HEIGHT_SCALE_TORSO_BASE_WEIGHT + HEIGHT_SCALE_TORSO_LEAN_BONUS,
      )
    : 1;
  const bodyHeightWeight = 1 - torsoWeight;
  const heightScale = constrainedBodyHeightScale !== null
    ? torsoScale * torsoWeight + constrainedBodyHeightScale * bodyHeightWeight
    : torsoScale;
  const primaryScale = clamp(heightScale, MIN_BASE_SCALE, MAX_BASE_SCALE);
  const targetGlobalScale = primaryScale * (options.scaleMultiplier ?? 1);
  const globalScale = resolveSmoothedGlobalScale(
    targetGlobalScale,
    scratch,
    trackedTorsoHeight,
    deltaSeconds,
  );

  const MAX_ASPECT_CORRECTION = 0.1;
  const glbAspectRatio =
    fitProfile.referenceWidth /
    Math.max(fitProfile.referenceTorsoHeight, MIN_REFERENCE_SIZE);
  const trackedAspectRatio =
    trackedTorsoHeight > MIN_REFERENCE_SIZE
      ? trackedShoulderWidth / trackedTorsoHeight
      : glbAspectRatio;
  const rawAspectCorrection =
    glbAspectRatio > MIN_REFERENCE_SIZE ? trackedAspectRatio / glbAspectRatio : 1;
  const clampedAspectCorrection = clamp(
    rawAspectCorrection,
    1 - MAX_ASPECT_CORRECTION,
    1 + MAX_ASPECT_CORRECTION,
  );

  const ASPECT_CORRECTION_SMOOTHING = 0.35;
  const aspectCorrectionSmoothing = computeFrameRateIndependentBlendFactor(
    ASPECT_CORRECTION_SMOOTHING,
    deltaSeconds,
  );
  scratch.smoothedXDeviation = THREE.MathUtils.lerp(
    scratch.smoothedXDeviation,
    clampedAspectCorrection,
    aspectCorrectionSmoothing,
  );

  scratch.scale.set(
    globalScale * scratch.smoothedXDeviation * (options.scaleX ?? 1),
    globalScale * (options.scaleY ?? 1),
    globalScale * (options.scaleZ ?? 1),
  );
  scratch.anchor.copy(scratch.shoulderCenter).add(scratch.hipCenter).multiplyScalar(0.5);
  const ANCHOR_SMOOTHING = 0.4;
  const anchorSmoothing = computeFrameRateIndependentBlendFactor(
    ANCHOR_SMOOTHING,
    deltaSeconds,
  );
  if (!scratch.hasSmoothedAnchor) {
    scratch.smoothedAnchor.copy(scratch.anchor);
    scratch.hasSmoothedAnchor = true;
  } else {
    scratch.smoothedAnchor.lerp(scratch.anchor, anchorSmoothing);
  }

  scratch.scaledAnchor.set(
    fitProfile.anchor.x * scratch.scale.x,
    fitProfile.anchor.y * scratch.scale.y,
    fitProfile.anchor.z * scratch.scale.z,
  );
  scratch.position.copy(scratch.smoothedAnchor).sub(scratch.scaledAnchor);
  scratch.position.x += options.offsetX ?? 0;
  scratch.position.y += options.offsetY ?? 0;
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

function extractBodyYaw(quaternion: THREE.Quaternion): number {
  tempForward.set(0, 0, 1).applyQuaternion(quaternion);
  tempForward.y = 0;

  if (tempForward.lengthSq() <= MIN_ROOT_FORWARD_LENGTH) {
    return 0;
  }

  tempForward.normalize();
  return Math.atan2(tempForward.x, tempForward.z);
}

function resolveDisplaySpaceRootTilt(
  rootQuaternion: THREE.Quaternion,
  scratch: TrackedModelTransformScratch,
): void {
  tempDisplayTiltQuaternion
    .copy(rootQuaternion)
    .premultiply(tempRootQuaternion.setFromAxisAngle(Y_AXIS, -Math.PI));
  tempDisplayTiltEuler.setFromQuaternion(tempDisplayTiltQuaternion, 'YXZ');
  scratch.bodyPitch = -normalizeAngle(tempDisplayTiltEuler.x);
  scratch.bodyRoll = -normalizeAngle(tempDisplayTiltEuler.z);
}

function computePitchCompensatedLength(
  projectedLength: number,
  bodyPitch: number,
): number {
  if (projectedLength <= MIN_REFERENCE_SIZE) {
    return projectedLength;
  }

  const absPitch = Math.min(
    Math.abs(bodyPitch),
    MAX_BODY_PITCH_COMPENSATION_RADIANS,
  );
  const pitchInfluence = computeBodyPitchInfluence(absPitch);

  if (pitchInfluence <= 0) {
    return projectedLength;
  }

  const compensationFactor = 1 / Math.max(
    Math.cos(absPitch),
    MIN_BODY_PITCH_COSINE,
  );

  return projectedLength * THREE.MathUtils.lerp(
    1,
    compensationFactor,
    pitchInfluence * BODY_PITCH_COMPENSATION_WEIGHT,
  );
}

function computeBodyPitchInfluence(absPitch: number): number {
  return clamp(
    (absPitch - BODY_PITCH_COMPENSATION_START) / BODY_PITCH_COMPENSATION_RANGE,
    0,
    1,
  );
}

function computeDepthCompensatedLength(
  projectedLength: number,
  depthAwareLength: number,
  bodyYaw: number = 0,
): number {
  if (
    projectedLength <= MIN_REFERENCE_SIZE ||
    !Number.isFinite(depthAwareLength) ||
    depthAwareLength <= projectedLength
  ) {
    return projectedLength;
  }

  // 정면에서는 z 좌표 노이즈가 크므로 depth 보정 영향을 줄이고,
  // 측면에서는 2D 투영 보정을 위해 풀 적용한다.
  const absYaw = Math.abs(bodyYaw);
  const yawInfluence = clamp(
    (absYaw - DEPTH_YAW_RAMP_START) / (DEPTH_YAW_RAMP_END - DEPTH_YAW_RAMP_START),
    0,
    1,
  );
  const effectiveMaxRatio = THREE.MathUtils.lerp(
    MAX_DEPTH_LENGTH_RATIO_FRONT,
    MAX_DEPTH_LENGTH_RATIO,
    yawInfluence,
  );
  const effectiveBlendFactor = THREE.MathUtils.lerp(
    MIN_DEPTH_BLEND_AT_FRONT,
    DEPTH_LENGTH_BLEND_FACTOR,
    yawInfluence,
  );

  const clampedDepthAwareLength = clamp(
    depthAwareLength,
    projectedLength,
    projectedLength * effectiveMaxRatio,
  );

  return THREE.MathUtils.lerp(
    projectedLength,
    clampedDepthAwareLength,
    effectiveBlendFactor,
  );
}

function computeStabilizedSegmentLength(
  projectedLength: number,
  depthAwareLength: number,
  bodyPitch: number,
  bodyYaw: number = 0,
): number {
  const pitchCompensated = computePitchCompensatedLength(projectedLength, bodyPitch);
  // 정면에서는 z 노이즈로 유발된 phantom pitch가 torso height를 과도하게
  // 부풀리므로 pitch 보정도 yaw에 비례하여 적용한다.
  const absYaw = Math.abs(bodyYaw);
  const yawInfluence = clamp(
    (absYaw - DEPTH_YAW_RAMP_START) / (DEPTH_YAW_RAMP_END - DEPTH_YAW_RAMP_START),
    0,
    1,
  );
  const effectivePitchCompensated = THREE.MathUtils.lerp(
    projectedLength,
    pitchCompensated,
    yawInfluence,
  );

  return Math.max(
    projectedLength,
    effectivePitchCompensated,
    computeDepthCompensatedLength(projectedLength, depthAwareLength, bodyYaw),
  );
}

function resolveShoulderAnchoredTorsoHeight(
  trackedTorsoHeight: number,
  trackedShoulderWidth: number,
  fitProfile: GarmentFitProfile,
  scratch: TrackedModelTransformScratch,
  deltaSeconds?: number,
): { torsoHeight: number; leanInfluence: number } {
  if (
    trackedTorsoHeight <= MIN_REFERENCE_SIZE ||
    trackedShoulderWidth <= MIN_REFERENCE_SIZE
  ) {
    return {
      torsoHeight: trackedTorsoHeight,
      leanInfluence: 0,
    };
  }

  const fallbackTorsoHeightToShoulderRatio =
    fitProfile.referenceWidth > MIN_REFERENCE_SIZE
      ? fitProfile.referenceTorsoHeight / fitProfile.referenceWidth
      : 1;
  const observedTorsoHeightToShoulderRatio =
    trackedTorsoHeight / trackedShoulderWidth;
  // 정면에서는 z 노이즈로 유발된 phantom pitch가 leanInfluence를 부풀려
  // torso 비중을 과도하게 높이므로, pitch 영향을 yaw에 비례하여 적용한다.
  const absYaw = Math.abs(scratch.effectiveYaw);
  const pitchYawInfluence = clamp(
    (absYaw - DEPTH_YAW_RAMP_START) / (DEPTH_YAW_RAMP_END - DEPTH_YAW_RAMP_START),
    0,
    1,
  );
  const attenuatedPitch = scratch.bodyPitch * pitchYawInfluence;
  const pitchInfluence = computeBodyPitchInfluence(Math.abs(attenuatedPitch));

  if (scratch.stableTorsoHeightToShoulderRatio === null) {
    scratch.stableTorsoHeightToShoulderRatio =
      fallbackTorsoHeightToShoulderRatio;
  }

  const torsoRatioBlendFactor = computeFrameRateIndependentBlendFactor(
    STABLE_TORSO_RATIO_BLEND_FACTOR,
    deltaSeconds,
  );
  const ratioTarget =
    pitchInfluence > 0.18
      ? Math.max(
          scratch.stableTorsoHeightToShoulderRatio,
          observedTorsoHeightToShoulderRatio,
        )
      : observedTorsoHeightToShoulderRatio;
  scratch.stableTorsoHeightToShoulderRatio = THREE.MathUtils.lerp(
    scratch.stableTorsoHeightToShoulderRatio,
    ratioTarget,
    torsoRatioBlendFactor,
  );

  const expectedTorsoHeight = clamp(
    trackedShoulderWidth * scratch.stableTorsoHeightToShoulderRatio,
    trackedTorsoHeight,
    trackedTorsoHeight * SHOULDER_ANCHORED_TORSO_MAX_RATIO,
  );
  const torsoCompressionRatio =
    expectedTorsoHeight / Math.max(trackedTorsoHeight, MIN_REFERENCE_SIZE);
  const torsoCompressionInfluence = clamp(
    (torsoCompressionRatio - 1 - TORSO_COMPRESSION_START)
      / TORSO_COMPRESSION_RANGE,
    0,
    1,
  );
  const leanInfluence = Math.max(pitchInfluence, torsoCompressionInfluence);

  return {
    torsoHeight: THREE.MathUtils.lerp(
      trackedTorsoHeight,
      expectedTorsoHeight,
      leanInfluence,
    ),
    leanInfluence,
  };
}

function resolveStabilizedBodyHeightScale(
  bodyHeightScale: number | null,
  scratch: TrackedModelTransformScratch,
  deltaSeconds?: number,
): number | null {
  if (bodyHeightScale !== null) {
    const bodyHeightBlendFactor = computeFrameRateIndependentBlendFactor(
      BODY_HEIGHT_SCALE_BLEND_FACTOR,
      deltaSeconds,
    );
    scratch.stabilizedBodyHeightScale =
      scratch.stabilizedBodyHeightScale === null
        ? bodyHeightScale
        : THREE.MathUtils.lerp(
            scratch.stabilizedBodyHeightScale,
            bodyHeightScale,
            bodyHeightBlendFactor,
          );

    return scratch.stabilizedBodyHeightScale;
  }

  // 랜드마크 미감지 시에도 마지막 안정화된 바디 높이 스케일을 유지한다.
  // constrainedBodyHeightScale 클램핑(torsoScale × 0.7 ~ 1.35)이
  // 현재 torsoScale 범위 내로 제한하므로, 유지된 값이 범위를 벗어나지 않는다.
  // 이전 로직은 10프레임 후 null로 전환하여 heightScale이
  // (torsoScale × 0.55 + bodyHeightScale × 0.45) → torsoScale로 점프하면서
  // 의류가 갑자기 커지는 버그를 유발했다.
  return scratch.stabilizedBodyHeightScale;
}

function resolveSmoothedGlobalScale(
  targetGlobalScale: number,
  scratch: TrackedModelTransformScratch,
  depthProxy: number,
  deltaSeconds?: number,
): number {
  if (!scratch.hasSmoothedGlobalScale) {
    scratch.smoothedGlobalScale = targetGlobalScale;
    scratch.previousDepthProxy = depthProxy;
    scratch.scaleVelocity = 0;
    scratch.hasSmoothedGlobalScale = true;
    return targetGlobalScale;
  }

  const prev = scratch.previousDepthProxy;
  let depthRatio = 1;
  if (prev > MIN_DEPTH_PROXY && depthProxy > MIN_DEPTH_PROXY) {
    depthRatio = clamp(
      depthProxy / prev,
      1 - DEPTH_RATIO_MAX_CHANGE,
      1 + DEPTH_RATIO_MAX_CHANGE,
    );
  }
  scratch.previousDepthProxy = depthProxy;

  const predictedScale = scratch.smoothedGlobalScale * depthRatio;
  const relativeResidual = predictedScale > 0
    ? Math.abs(targetGlobalScale - predictedScale) / predictedScale
    : 0;
  const scaleVelocitySmoothing = computeFrameRateIndependentBlendFactor(
    SCALE_VELOCITY_SMOOTHING,
    deltaSeconds,
  );
  scratch.scaleVelocity = THREE.MathUtils.lerp(
    scratch.scaleVelocity,
    relativeResidual,
    scaleVelocitySmoothing,
  );

  const alphaAt60Fps = clamp(
    SCALE_MIN_BLEND_FACTOR + scratch.scaleVelocity * SCALE_VELOCITY_GAIN,
    SCALE_MIN_BLEND_FACTOR,
    SCALE_MAX_BLEND_FACTOR,
  );
  const alpha = computeFrameRateIndependentBlendFactor(
    alphaAt60Fps,
    deltaSeconds,
  );

  scratch.smoothedGlobalScale = THREE.MathUtils.lerp(
    predictedScale,
    targetGlobalScale,
    alpha,
  );

  return scratch.smoothedGlobalScale;
}

function resolveEffectiveBodyYaw(
  bodyYaw: number | undefined,
  inferredBodyYaw: number,
): number {
  const explicitYaw = bodyYaw ?? 0;
  if (Math.abs(explicitYaw) >= Math.abs(inferredBodyYaw)) {
    return explicitYaw;
  }
  return inferredBodyYaw;
}

function resolveTrackedBodyHeight(
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
  trackedTorsoHeight: number,
  scratch: TrackedModelTransformScratch,
  options: TrackedModelTransformOptions,
): number | null {
  const topResolved = resolveTrackedSelectionPosition(
    BODY_TOP_CANDIDATES,
    landmarks,
    viewportWidth,
    viewportHeight,
    scratch.bodyTop,
    options,
  );
  const bottomResolved = resolveTrackedSelectionPosition(
    BODY_BOTTOM_CANDIDATES,
    landmarks,
    viewportWidth,
    viewportHeight,
    scratch.bodyBottom,
    options,
  );

  if (!topResolved || !bottomResolved) {
    return null;
  }

  const trackedBodyHeight = distanceXY(scratch.bodyTop, scratch.bodyBottom);
  const stabilizedBodyHeight = computeStabilizedSegmentLength(
    trackedBodyHeight,
    scratch.bodyTop.distanceTo(scratch.bodyBottom),
    scratch.bodyPitch,
    scratch.effectiveYaw,
  );

  if (stabilizedBodyHeight <= trackedTorsoHeight * MIN_BODY_HEIGHT_RATIO_TO_TORSO) {
    return null;
  }

  return stabilizedBodyHeight;
}

function distanceXY(first: THREE.Vector3, second: THREE.Vector3): number {
  const dx = first.x - second.x;
  const dy = first.y - second.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function resolveTrackedSelectionPosition(
  candidates: readonly LandmarkSelection[],
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
  target: THREE.Vector3,
  options: TrackedModelTransformOptions,
): boolean {
  for (let index = 0; index < candidates.length; index += 1) {
    if (
      resolveTrackedLandmarkPosition(
        candidates[index],
        landmarks,
        viewportWidth,
        viewportHeight,
        target,
        options,
      )
    ) {
      return true;
    }
  }
  return false;
}

function resolveTrackedLandmarkPosition(
  candidate: LandmarkSelection,
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
  target: THREE.Vector3,
  options: TrackedModelTransformOptions,
): boolean {
  if (typeof candidate === "number") {
    const landmark = landmarks[candidate];
    if (!landmark || (landmark.visibility ?? 0) < 0.4) {
      return false;
    }

    landmarkToThreePosition(landmark, viewportWidth, viewportHeight, {
      mirrorX: true,
      sourceWidth: options.sourceWidth,
      sourceHeight: options.sourceHeight,
      target,
    });
    return true;
  }

  const first = landmarks[candidate[0]];
  const second = landmarks[candidate[1]];
  if (
    !first ||
    !second ||
    (first.visibility ?? 0) < 0.4 ||
    (second.visibility ?? 0) < 0.4
  ) {
    return false;
  }

  landmarkToThreePosition(first, viewportWidth, viewportHeight, {
    mirrorX: true,
    sourceWidth: options.sourceWidth,
    sourceHeight: options.sourceHeight,
    target,
  });
  const secondPosition = landmarkToThreePosition(second, viewportWidth, viewportHeight, {
    mirrorX: true,
    sourceWidth: options.sourceWidth,
    sourceHeight: options.sourceHeight,
  });
  target.add(secondPosition).multiplyScalar(0.5);
  return true;
}
