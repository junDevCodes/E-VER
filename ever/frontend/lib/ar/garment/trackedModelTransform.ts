import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { computeFrameRateIndependentBlendFactor } from '@/lib/ar/frameSmoothing';
import { landmarkToThreePosition } from '@/lib/ar/pose/coordinateTransform';
import type { GarmentFitProfile } from '@/lib/ar/garment/garmentInstance';
import {
  computeGarmentRootQuaternion,
  computeStableShoulderWidth,
} from '@/lib/ar/garment/fitMotion';
import { LANDMARK } from '@/types/pose';

const MIN_REFERENCE_SIZE = 0.0001;
const MIN_BASE_SCALE = 0.15;
const MAX_BASE_SCALE = 8;
const MIN_ROOT_FORWARD_LENGTH = 0.0001;
const LANDMARK_VISIBILITY_THRESHOLD = 0.4;
const MIN_BODY_HEIGHT_RATIO_TO_TORSO = 1.45;
const BODY_HEIGHT_SCALE_BLEND_FACTOR = 0.35;
const BODY_HEIGHT_SCALE_HOLD_FRAMES = 10;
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
// --- 깊이 비율 예측 + 속도 적응적 스무딩 상수 ---
// One Euro Filter(INRIA, hal-00670496)에서 영감을 받은 접근:
// 느린 변화 → 강한 스무딩(떨림 억제), 빠른 변화 → 약한 스무딩(지연 최소화).
// 추가로, 프레임 간 안정 어깨 폭 변화 비율(depthRatio)로 깊이 변화를 예측하여
// 스케일-위치 위상 지연을 제거한다.
const SCALE_MIN_BLEND_FACTOR = 0.18;
const SCALE_MAX_BLEND_FACTOR = 0.55;
const SCALE_VELOCITY_GAIN = 6.0;
const SCALE_VELOCITY_SMOOTHING = 0.3;
// 토르소 높이는 어깨 폭보다 회전 영향이 작아 프레임 간 변화율이 낮다.
// 과도한 클램핑은 깊이 예측을 무력화하므로 0.08로 조정.
const DEPTH_RATIO_MAX_CHANGE = 0.08;
const MIN_DEPTH_PROXY = 0.05;

// bodyHeight가 torsoScale 대비 이 배율을 초과하면 클램프한다
const MAX_BODY_TO_TORSO_SCALE_RATIO = 1.35;
const MIN_BODY_TO_TORSO_SCALE_RATIO = 0.70;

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
  missingBodyHeightFrames: number;
  stableTorsoHeightToShoulderRatio: number | null;
  smoothedGlobalScale: number;
  hasSmoothedGlobalScale: boolean;
  effectiveYaw: number;
  /** 이전 프레임의 안정 어깨 폭 (깊이 비율 예측용) */
  previousDepthProxy: number;
  /** 스케일 변화 속도 (적응적 블렌딩 계수 결정용) */
  scaleVelocity: number;
  /** 스무딩된 체형 보정 비율 (어깨/토르소 비율 기반) */
  smoothedXDeviation: number;
  /** 스무딩된 앵커 위치 (landmark 노이즈에 의한 위치 떨림 방지) */
  smoothedAnchor: THREE.Vector3;
  /** 앵커 스무딩 초기화 여부 */
  hasSmoothedAnchor: boolean;
}

export interface TrackedModelTransformOptions {
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  scaleMultiplier?: number;
  depthOffset?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  bodyYaw?: number;
  worldLandmarks?: NormalizedLandmark[] | null;
  deltaSeconds?: number;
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
    missingBodyHeightFrames: 0,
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
  const rootQuaternion = computeGarmentRootQuaternion({
    // 미러 웹캠에서는 화면 좌우가 뒤집히므로 좌우 landmark를 교차해서 해석한다.
    leftShoulder: scratch.rightShoulder,
    rightShoulder: scratch.leftShoulder,
    leftHip: scratch.rightHip,
    rightHip: scratch.leftHip,
  }, tempRootQuaternion);
  const inferredBodyYaw = rootQuaternion ? extractBodyYaw(rootQuaternion) : 0;
  const effectiveBodyYaw = resolveEffectiveBodyYaw(
    options.bodyYaw,
    inferredBodyYaw,
  );
  if (rootQuaternion) {
    scratch.rootQuaternion.copy(rootQuaternion);
    resolveDisplaySpaceRootTilt(scratch.rootQuaternion, scratch);
  } else {
    scratch.rootQuaternion.identity();
    scratch.bodyPitch = 0;
    scratch.bodyRoll = 0;
  }
  scratch.effectiveYaw = effectiveBodyYaw;

  const trackedProjectedShoulderWidth = distanceXY(
    scratch.leftShoulder,
    scratch.rightShoulder,
  );
  const trackedProjectedTorsoHeight = distanceXY(
    scratch.shoulderCenter,
    scratch.hipCenter,
  );
  const trackedBaseTorsoHeight = computeStabilizedSegmentLength(
    trackedProjectedTorsoHeight,
    scratch.shoulderCenter.distanceTo(scratch.hipCenter),
    scratch.bodyPitch,
  );

  // 모든 각도에서 안정적인 어깨 폭을 사용한다 (데드존 제거).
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

  // bodyHeight 스케일을 torsoScale 대비 허용 범위로 클램프하여 폭주 방지.
  // 의류 모델이 상체만 커버하면 trackingHeight가 작아 bodyHeightScale이 과대해진다.
  const constrainedBodyHeightScale =
    bodyHeightScale !== null && torsoScale > MIN_REFERENCE_SIZE
      ? clamp(
          bodyHeightScale,
          torsoScale * MIN_BODY_TO_TORSO_SCALE_RATIO,
          torsoScale * MAX_BODY_TO_TORSO_SCALE_RATIO,
        )
      : bodyHeightScale;

  // --- 토르소 앵커 스케일링 (Torso-Anchored Scaling) ---
  //
  // Google BlazePose가 PCK@0.2 정규화에 토르소 크기를 사용하는 것처럼,
  // 토르소 높이(어깨-엉덩이 거리)는 인체에서 가장 안정적인 크기 기준이다:
  // - 카메라 거리 변화에 선형 비례 (∝ 1/distance)
  // - 좌우 회전에 강건 (수직 거리이므로 foreshortening 최소)
  // - 체형 편차가 어깨 폭(σ≈4cm)보다 작음 (σ≈2.5cm)
  //
  // 어깨 폭은 사람마다 큰 편차가 있어 1차 스케일로 사용하면 정면에서
  // 의류가 너무 크거나 작아진다. 대신 체형 보정(aspect correction)으로만
  // ±10% 범위 내에서 미세 조정한다.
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

  // 1차 스케일: 토르소 높이 기반 (위치·깊이 계산의 기준)
  const primaryScale = clamp(heightScale, MIN_BASE_SCALE, MAX_BASE_SCALE);
  const targetGlobalScale = primaryScale * (options.scaleMultiplier ?? 1);
  const globalScale = resolveSmoothedGlobalScale(
    targetGlobalScale,
    scratch,
    trackedTorsoHeight,
    deltaSeconds,
  );

  // 체형 보정(aspect correction): 감지된 어깨/토르소 비율 vs GLB 어깨/토르소 비율.
  // (trackedShoulderWidth / trackedTorsoHeight) / (referenceWidth / referenceTorsoHeight)
  // 양쪽이 동일 프레임의 같은 좌표계 내 비율이므로 깊이·해상도에 완전 무관하다.
  const MAX_ASPECT_CORRECTION = 0.10;
  const glbAspectRatio = fitProfile.referenceWidth
    / Math.max(fitProfile.referenceTorsoHeight, MIN_REFERENCE_SIZE);
  const trackedAspectRatio = trackedTorsoHeight > MIN_REFERENCE_SIZE
    ? trackedShoulderWidth / trackedTorsoHeight
    : glbAspectRatio;
  const rawAspectCorrection = glbAspectRatio > MIN_REFERENCE_SIZE
    ? trackedAspectRatio / glbAspectRatio
    : 1;
  const clampedAspectCorrection = clamp(
    rawAspectCorrection,
    1 - MAX_ASPECT_CORRECTION,
    1 + MAX_ASPECT_CORRECTION,
  );

  // 체형 보정은 거리·자세 무관의 신체 비율이므로 빠른 수렴이 적합하다.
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
  // 앵커 계산: 어깨·엉덩이 중심점에 EMA 스무딩을 적용한다.
  // MediaPipe landmark 노이즈가 직접 위치로 전파되면 의류가 떨리므로,
  // 본 회전(SLERP)과 동일하게 위치도 프레임 간 보간이 필수적이다.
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

  // 위치 계산은 균일 스케일(globalScale)로 수행하여 체형 보정(xDeviation)의
  // 프레임 간 변동이 위치 떨림으로 전파되는 것을 방지한다.
  scratch.scaledAnchor.set(
    fitProfile.anchor.x * globalScale,
    fitProfile.anchor.y * globalScale,
    fitProfile.anchor.z * globalScale,
  );
  scratch.position.copy(scratch.smoothedAnchor).sub(scratch.scaledAnchor);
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
): number {
  if (
    projectedLength <= MIN_REFERENCE_SIZE ||
    !Number.isFinite(depthAwareLength) ||
    depthAwareLength <= projectedLength
  ) {
    return projectedLength;
  }

  const clampedDepthAwareLength = clamp(
    depthAwareLength,
    projectedLength,
    projectedLength * MAX_DEPTH_LENGTH_RATIO,
  );

  return THREE.MathUtils.lerp(
    projectedLength,
    clampedDepthAwareLength,
    DEPTH_LENGTH_BLEND_FACTOR,
  );
}

function computeStabilizedSegmentLength(
  projectedLength: number,
  depthAwareLength: number,
  bodyPitch: number,
): number {
  return Math.max(
    projectedLength,
    computePitchCompensatedLength(projectedLength, bodyPitch),
    computeDepthCompensatedLength(projectedLength, depthAwareLength),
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
  const pitchInfluence = computeBodyPitchInfluence(Math.abs(scratch.bodyPitch));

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
    scratch.missingBodyHeightFrames = 0;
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

  if (scratch.stabilizedBodyHeightScale === null) {
    scratch.missingBodyHeightFrames = 0;
    return null;
  }

  scratch.missingBodyHeightFrames += 1;

  if (scratch.missingBodyHeightFrames > BODY_HEIGHT_SCALE_HOLD_FRAMES) {
    scratch.stabilizedBodyHeightScale = null;
    return null;
  }

  return scratch.stabilizedBodyHeightScale;
}

/**
 * 깊이 비율 예측 + 속도 적응적 스무딩으로 스케일을 갱신한다.
 *
 * 핵심 원리 (삼각형 유사성 / 핀홀 카메라 모델):
 *   projected_size ∝ real_size / depth
 * depthProxy(안정 어깨 폭)가 프레임 간 R배 변하면 깊이가 1/R배 변한 것이므로,
 * 스케일도 R배 즉시 예측할 수 있다. 예측 후 남은 잔차만 적응적 EMA로 스무딩하면
 * 위치 추적과 스케일 사이의 위상 지연이 제거된다.
 *
 * @param depthProxy - 이미 yaw 보정된 안정 어깨 폭 (trackedShoulderWidth)
 */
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

  // 안정 어깨 폭 변화 비율로 깊이 변화를 추정한다.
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

  // 깊이 변화에 기반한 예측 스케일: 즉각적으로 깊이 변화를 반영한다.
  const predictedScale = scratch.smoothedGlobalScale * depthRatio;

  // 예측과 목표의 상대 잔차로 변화 속도를 추적한다.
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

  // 속도 적응적 블렌딩: 빠른 변화일수록 높은 alpha → 지연 최소화.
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
  );

  if (
    stabilizedBodyHeight <=
    trackedTorsoHeight * MIN_BODY_HEIGHT_RATIO_TO_TORSO
  ) {
    return null;
  }

  return stabilizedBodyHeight;
}

function distanceXY(
  first: THREE.Vector3,
  second: THREE.Vector3,
): number {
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
      resolveTrackedSingleSelectionPosition(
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

function resolveTrackedSingleSelectionPosition(
  selection: LandmarkSelection,
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
  target: THREE.Vector3,
  options: TrackedModelTransformOptions,
): boolean {
  if (typeof selection === 'number') {
    const landmark = landmarks[selection];

    if ((landmark?.visibility ?? 0) < LANDMARK_VISIBILITY_THRESHOLD) {
      return false;
    }

    landmarkToThreePosition(
      landmark,
      viewportWidth,
      viewportHeight,
      {
        mirrorX: true,
        sourceWidth: options.sourceWidth,
        sourceHeight: options.sourceHeight,
        target,
      },
    );
    return true;
  }

  const first = landmarks[selection[0]];
  const second = landmarks[selection[1]];

  if (
    (first?.visibility ?? 0) < LANDMARK_VISIBILITY_THRESHOLD ||
    (second?.visibility ?? 0) < LANDMARK_VISIBILITY_THRESHOLD
  ) {
    return false;
  }

  landmarkToThreePosition(
    first,
    viewportWidth,
    viewportHeight,
    {
      mirrorX: true,
      sourceWidth: options.sourceWidth,
      sourceHeight: options.sourceHeight,
      target,
    },
  );
  tempForward.set(0, 0, 0);
  landmarkToThreePosition(
    second,
    viewportWidth,
    viewportHeight,
    {
      mirrorX: true,
      sourceWidth: options.sourceWidth,
      sourceHeight: options.sourceHeight,
      target: tempForward,
    },
  );
  target.add(tempForward).multiplyScalar(0.5);
  return true;
}
