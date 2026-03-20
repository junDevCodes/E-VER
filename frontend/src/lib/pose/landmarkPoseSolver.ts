/**
 * MediaPipe 랜드마크 위치에서 본 회전을 직접 계산하는 솔버.
 *
 * 각 관절의 랜드마크 방향 벡터로부터 본 회전을 직접 계산하므로
 * A-pose/T-pose, 좌표계 차이 문제를 런타임에서 직접 제어할 수 있다.
 *
 * 원리:
 * 1. MediaPipe 랜드마크 쌍(예: 어깨→팔꿈치)에서 방향 벡터를 구한다
 * 2. 기준 방향(아래 또는 옆)에서 목표 방향으로의 회전을 quaternion으로 계산
 * 3. bone.quaternion.slerp()로 부드럽게 적용
 */
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LANDMARK } from '@/types/pose';

// useFrame 내 GC 방지용 사전 할당
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _selectorA = new THREE.Vector3();
const _selectorB = new THREE.Vector3();

export type LandmarkCoordinateSpace = 'normalized' | 'world';

/** 본 이름 → [시작 랜드마크, 끝 랜드마크, 기준 방향] 매핑 */
interface BoneLandmarkDef {
  from: number | readonly [number, number];
  to: number | readonly [number, number];
  /** 기준 방향 (이 방향에서 목표 방향으로 회전) */
  restDir: THREE.Vector3;
  /** 과도한 회전을 막기 위한 감쇠 계수 */
  influence?: number;
}

export type LandmarkSelector = number | readonly [number, number];

// 기준 방향: T-포즈 기준
const DOWN = new THREE.Vector3(0, -1, 0);
const LEFT = new THREE.Vector3(1, 0, 0);   // 왼팔은 +X 방향
const RIGHT = new THREE.Vector3(-1, 0, 0); // 오른팔은 -X 방향
const UP = new THREE.Vector3(0, 1, 0);
const SHOULDER_CENTER = [
  LANDMARK.LEFT_SHOULDER,
  LANDMARK.RIGHT_SHOULDER,
] as const;
const HIP_CENTER = [LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP] as const;
const HEAD_CENTER = [LANDMARK.LEFT_EAR, LANDMARK.RIGHT_EAR] as const;
const LEFT_HAND_CENTER = [LANDMARK.LEFT_INDEX, LANDMARK.LEFT_PINKY] as const;
const RIGHT_HAND_CENTER = [LANDMARK.RIGHT_INDEX, LANDMARK.RIGHT_PINKY] as const;

/**
 * 본 이름 → 랜드마크 매핑.
 * from: 관절 시작점 (부모), to: 관절 끝점 (자식)
 * restDir: bind pose에서의 본 방향 (이 방향이 기본값)
 */
const BONE_LANDMARK_MAP: Record<string, BoneLandmarkDef> = {
  // 몸통
  Hips: { from: HIP_CENTER, to: SHOULDER_CENTER, restDir: UP, influence: 0.35 },
  Spine: { from: HIP_CENTER, to: SHOULDER_CENTER, restDir: UP, influence: 0.55 },
  Chest: { from: SHOULDER_CENTER, to: HEAD_CENTER, restDir: UP, influence: 0.7 },

  // 왼팔
  LeftShoulder: { from: SHOULDER_CENTER, to: LANDMARK.LEFT_SHOULDER, restDir: LEFT, influence: 0.45 },
  LeftUpperArm: { from: LANDMARK.LEFT_SHOULDER, to: LANDMARK.LEFT_ELBOW, restDir: LEFT },
  LeftLowerArm: { from: LANDMARK.LEFT_ELBOW, to: LANDMARK.LEFT_WRIST, restDir: LEFT },
  LeftHand: { from: LANDMARK.LEFT_WRIST, to: LEFT_HAND_CENTER, restDir: LEFT, influence: 0.65 },

  // 오른팔
  RightShoulder: { from: SHOULDER_CENTER, to: LANDMARK.RIGHT_SHOULDER, restDir: RIGHT, influence: 0.45 },
  RightUpperArm: { from: LANDMARK.RIGHT_SHOULDER, to: LANDMARK.RIGHT_ELBOW, restDir: RIGHT },
  RightLowerArm: { from: LANDMARK.RIGHT_ELBOW, to: LANDMARK.RIGHT_WRIST, restDir: RIGHT },
  RightHand: { from: LANDMARK.RIGHT_WRIST, to: RIGHT_HAND_CENTER, restDir: RIGHT, influence: 0.65 },

  // 왼다리
  LeftUpperLeg: { from: LANDMARK.LEFT_HIP, to: LANDMARK.LEFT_KNEE, restDir: DOWN },
  LeftLowerLeg: { from: LANDMARK.LEFT_KNEE, to: LANDMARK.LEFT_ANKLE, restDir: DOWN },
  LeftFoot: { from: LANDMARK.LEFT_ANKLE, to: LANDMARK.LEFT_FOOT_INDEX, restDir: new THREE.Vector3(0, 0, 1) },

  // 오른다리
  RightUpperLeg: { from: LANDMARK.RIGHT_HIP, to: LANDMARK.RIGHT_KNEE, restDir: DOWN },
  RightLowerLeg: { from: LANDMARK.RIGHT_KNEE, to: LANDMARK.RIGHT_ANKLE, restDir: DOWN },
  RightFoot: { from: LANDMARK.RIGHT_ANKLE, to: LANDMARK.RIGHT_FOOT_INDEX, restDir: new THREE.Vector3(0, 0, 1) },
};

/**
 * 랜드마크를 Three.js 기준 벡터 공간으로 변환한다.
 *
 * - normalized landmark: 화면 좌표(0..1) 기준이므로 중심을 0.5에서 재정렬한다.
 * - world landmark: 이미 hip midpoint 원점의 meter 좌표이므로 중심 재정렬을 하지 않는다.
 *
 * 두 경우 모두 현재 서비스의 미러 웹캠 기준에 맞춰 X/Y를 반전한다.
 */
function landmarkToVec3(
  lm: NormalizedLandmark,
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace,
): THREE.Vector3 {
  if (coordinateSpace === 'world') {
    // world landmark는 이미 meter 단위 3D 좌표다.
    // normalized 좌표처럼 0.5 중심 보정을 적용하면 깊이/축 비율이 왜곡된다.
    target.set(
      -lm.x,
      -lm.y,
      -(lm.z ?? 0),
    );
    return target;
  }

  // MediaPipe normalized landmark:
  // x(0→1 좌→우), y(0→1 상→하), z(깊이)
  target.set(
    -(lm.x - 0.5),
    -(lm.y - 0.5),
    -(lm.z ?? 0) * 0.5,
  );
  return target;
}

function resolveSelectorLandmark(
  selector: LandmarkSelector,
  landmarks: NormalizedLandmark[],
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace,
): boolean {
  if (typeof selector === 'number') {
    const landmark = landmarks[selector];

    if (!landmark || (landmark.visibility ?? 0) < 0.4) {
      return false;
    }

    landmarkToVec3(landmark, target, coordinateSpace);
    return true;
  }

  const first = landmarks[selector[0]];
  const second = landmarks[selector[1]];

  if (
    !first ||
    !second ||
    (first.visibility ?? 0) < 0.4 ||
    (second.visibility ?? 0) < 0.4
  ) {
    return false;
  }

  landmarkToVec3(first, _selectorA, coordinateSpace);
  landmarkToVec3(second, _selectorB, coordinateSpace);
  target.copy(_selectorA).add(_selectorB).multiplyScalar(0.5);
  return true;
}

export function computeLandmarkSegmentDirection(
  from: LandmarkSelector,
  to: LandmarkSelector,
  landmarks: NormalizedLandmark[],
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace = 'normalized',
): boolean {
  if (
    !resolveSelectorLandmark(from, landmarks, _v1, coordinateSpace) ||
    !resolveSelectorLandmark(to, landmarks, _v2, coordinateSpace)
  ) {
    return false;
  }

  target.subVectors(_v2, _v1);

  const length = target.length();
  if (length < 0.001) {
    return false;
  }

  target.divideScalar(length);
  return true;
}

/**
 * 랜드마크에서 목표 본 방향 벡터를 계산한다.
 * 결과 벡터는 현재 씬 좌표계 기준 단위 벡터다.
 */
export function computeBoneDirectionFromLandmarks(
  boneName: string,
  landmarks: NormalizedLandmark[],
  target: THREE.Vector3,
  coordinateSpace: LandmarkCoordinateSpace = 'normalized',
): boolean {
  const def = BONE_LANDMARK_MAP[boneName];
  if (!def) {
    return false;
  }

  if (
    !computeLandmarkSegmentDirection(
      def.from,
      def.to,
      landmarks,
      target,
      coordinateSpace,
    )
  ) {
    return false;
  }
  return true;
}

/** 본별 랜드마크 감쇠 계수를 반환한다. */
export function getBoneLandmarkInfluence(
  boneName: string,
): number | undefined {
  return BONE_LANDMARK_MAP[boneName]?.influence;
}

/**
 * 두 랜드마크 사이의 방향 벡터에서 기준 방향으로부터의 회전을 계산한다.
 * @returns 회전 quaternion, 또는 유효하지 않으면 null
 */
export function computeBoneRotationFromLandmarks(
  boneName: string,
  landmarks: NormalizedLandmark[],
  target: THREE.Quaternion,
  coordinateSpace: LandmarkCoordinateSpace = 'normalized',
): boolean {
  const def = BONE_LANDMARK_MAP[boneName];
  if (!def) {
    return false;
  }

  if (!computeBoneDirectionFromLandmarks(boneName, landmarks, _dir, coordinateSpace)) {
    return false;
  }

  // 기준 방향 → 목표 방향으로의 회전
  target.setFromUnitVectors(def.restDir, _dir);

  if (def.influence !== undefined) {
    target.slerp(_quat.identity(), 1 - def.influence);
  }

  return true;
}

/** 특정 본이 랜드마크 매핑을 가지고 있는지 확인한다. */
export function hasLandmarkMapping(boneName: string): boolean {
  return boneName in BONE_LANDMARK_MAP;
}
