import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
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
const ROOT_SCALE_BLEND_FACTOR = 0.22;

// --- 스케일 블렌딩 가중치 ---
// bodyHeight가 없을 때: 어깨 폭 + 몸통 높이 블렌드
const SHOULDER_SCALE_WEIGHT = 0.5;
const TORSO_SCALE_WEIGHT = 0.5;
// bodyHeight가 있을 때: 몸통 중심 + 어깨 + bodyHeight 블렌드
const TORSO_PRIMARY_WEIGHT = 0.40;
const SHOULDER_BODY_SCALE_WEIGHT = 0.30;
const BODY_HEIGHT_SCALE_WEIGHT = 0.30;
// bodyHeight가 torsoScale 대비 이 배율을 초과하면 클램프한다
const MAX_BODY_TO_TORSO_SCALE_RATIO = 1.35;
const MIN_BODY_TO_TORSO_SCALE_RATIO = 0.70;

const tempRootQuaternion = new THREE.Quaternion();
const tempForward = new THREE.Vector3();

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
  stabilizedBodyHeightScale: number | null;
  missingBodyHeightFrames: number;
  smoothedGlobalScale: number;
  hasSmoothedGlobalScale: boolean;
  effectiveYaw: number;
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
    stabilizedBodyHeightScale: null,
    missingBodyHeightFrames: 0,
    smoothedGlobalScale: 1,
    hasSmoothedGlobalScale: false,
    effectiveYaw: 0,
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
  scratch.effectiveYaw = effectiveBodyYaw;

  const trackedProjectedShoulderWidth = distanceXY(
    scratch.leftShoulder,
    scratch.rightShoulder,
  );
  const trackedTorsoHeight = distanceXY(
    scratch.shoulderCenter,
    scratch.hipCenter,
  );

  // 모든 각도에서 안정적인 어깨 폭을 사용한다 (데드존 제거).
  const trackedShoulderWidth = computeStableShoulderWidth({
    projectedShoulderWidth: trackedProjectedShoulderWidth,
    projectedTorsoHeight: trackedTorsoHeight,
    bodyYaw: effectiveBodyYaw,
    worldLandmarks: options.worldLandmarks,
  });

  const widthScale =
    trackedShoulderWidth / Math.max(fitProfile.referenceWidth, MIN_REFERENCE_SIZE);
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

  // 몸통 높이 중심 블렌딩: torso가 각도 변화에 가장 안정적이므로 주 기준으로 사용.
  const baseScale = clamp(
    constrainedBodyHeightScale !== null
      ? torsoScale * TORSO_PRIMARY_WEIGHT
          + widthScale * SHOULDER_BODY_SCALE_WEIGHT
          + constrainedBodyHeightScale * BODY_HEIGHT_SCALE_WEIGHT
      : widthScale * SHOULDER_SCALE_WEIGHT + torsoScale * TORSO_SCALE_WEIGHT,
    MIN_BASE_SCALE,
    MAX_BASE_SCALE,
  );
  const targetGlobalScale = baseScale * (options.scaleMultiplier ?? 1);
  const globalScale = resolveSmoothedGlobalScale(targetGlobalScale, scratch);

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

function extractBodyYaw(quaternion: THREE.Quaternion): number {
  tempForward.set(0, 0, 1).applyQuaternion(quaternion);
  tempForward.y = 0;

  if (tempForward.lengthSq() <= MIN_ROOT_FORWARD_LENGTH) {
    return 0;
  }

  tempForward.normalize();
  return Math.atan2(tempForward.x, tempForward.z);
}

function resolveStabilizedBodyHeightScale(
  bodyHeightScale: number | null,
  scratch: TrackedModelTransformScratch,
): number | null {
  if (bodyHeightScale !== null) {
    scratch.missingBodyHeightFrames = 0;
    scratch.stabilizedBodyHeightScale =
      scratch.stabilizedBodyHeightScale === null
        ? bodyHeightScale
        : THREE.MathUtils.lerp(
            scratch.stabilizedBodyHeightScale,
            bodyHeightScale,
            BODY_HEIGHT_SCALE_BLEND_FACTOR,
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

function resolveSmoothedGlobalScale(
  targetGlobalScale: number,
  scratch: TrackedModelTransformScratch,
): number {
  if (!scratch.hasSmoothedGlobalScale) {
    scratch.smoothedGlobalScale = targetGlobalScale;
    scratch.hasSmoothedGlobalScale = true;
    return targetGlobalScale;
  }

  scratch.smoothedGlobalScale = THREE.MathUtils.lerp(
    scratch.smoothedGlobalScale,
    targetGlobalScale,
    ROOT_SCALE_BLEND_FACTOR,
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

  if (trackedBodyHeight <= trackedTorsoHeight * MIN_BODY_HEIGHT_RATIO_TO_TORSO) {
    return null;
  }

  return trackedBodyHeight;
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
