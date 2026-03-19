// 의류 애니메이션에서 공유하는 상수 정의

import { LANDMARK } from '@/types/pose';

/** 개별 본 회전 스무딩 계수 (높을수록 즉각 반응, 낮을수록 부드러움) */
export const BONE_ROTATION_ALPHA = 0.45;

// === 디버그 관련 ===

/** 디버그 마커 반경 */
export const DEBUG_MARKER_RADIUS = 0.04;

/** 디버그 마커 Z 깊이 */
export const DEBUG_MARKER_DEPTH = 0.12;

// === 본 가시성 맵 ===

/** 랜드마크 가시성에 따라 본 회전을 적용할지 결정하는 매핑 */
export const BONE_VISIBILITY_MAP: Record<string, readonly number[]> = {
  Hips: [LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP],
  Spine: [
    LANDMARK.LEFT_SHOULDER,
    LANDMARK.RIGHT_SHOULDER,
    LANDMARK.LEFT_HIP,
    LANDMARK.RIGHT_HIP,
  ],
  Chest: [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER],
  LeftShoulder: [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_ELBOW],
  LeftUpperArm: [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_ELBOW],
  LeftLowerArm: [LANDMARK.LEFT_ELBOW, LANDMARK.LEFT_WRIST],
  RightShoulder: [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_ELBOW],
  RightUpperArm: [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_ELBOW],
  RightLowerArm: [LANDMARK.RIGHT_ELBOW, LANDMARK.RIGHT_WRIST],
  LeftUpperLeg: [LANDMARK.LEFT_HIP, LANDMARK.LEFT_KNEE],
  LeftLowerLeg: [LANDMARK.LEFT_KNEE, LANDMARK.LEFT_ANKLE],
  RightUpperLeg: [LANDMARK.RIGHT_HIP, LANDMARK.RIGHT_KNEE],
  RightLowerLeg: [LANDMARK.RIGHT_KNEE, LANDMARK.RIGHT_ANKLE],
};
