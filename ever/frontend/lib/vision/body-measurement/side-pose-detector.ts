import {
  LANDMARK,
  WAIST_Y_INTERPOLATION_RATIO,
  SIDE_POSE_SHOULDER_RATIO_THRESHOLD,
  SIDE_POSE_VISIBILITY_DIFF_THRESHOLD,
  SIDE_POSE_NOSE_EAR_OVERLAP_THRESHOLD,
  SIDE_POSE_ENSEMBLE_QUORUM,
  DEFAULT_FRONTAL_SHOULDER_WIDTH,
} from './constants'
import type { Landmark } from './constants'
import { extractSilhouetteWidth } from './silhouette-width'
import { computePixelScale } from './scale-utils'

// ─── 측면 포즈 감지 결과 ───

export interface SidePoseSignals {
  /** Signal 1: 어깨 너비 비율 < threshold */
  shoulderRotation: boolean
  /** Signal 2: 좌/우 어깨 visibility 차이 > threshold */
  visibilityAsymmetry: boolean
  /** Signal 3: 코가 한 쪽 귀에 근접 */
  noseEarOverlap: boolean
  /** 측면 판정 (quorum 이상 signal 동의) */
  isSide: boolean
  /** 동의 시그널 수 (0~3) */
  agreeCount: number
  /** 측면 방향: 'left' = 왼쪽이 카메라, 'right' = 오른쪽이 카메라, null = 정면 */
  facingDirection: 'left' | 'right' | null
}

export interface SidePoseDetectorInput {
  landmarks: Landmark[] | null
  /** 정면 기준 어깨 너비 (normalized). null이면 DEFAULT_FRONTAL_SHOULDER_WIDTH 사용. */
  frontalShoulderWidth?: number | null
}

/**
 * 3중 앙상블로 측면 포즈 여부를 판정한다.
 *
 * Signal 1: 어깨 회전각 — 현재 어깨 x간격이 정면 대비 threshold 미만이면 측면.
 * Signal 2: visibility 비대칭 — 좌/우 어깨 visibility 차이가 threshold 초과면 측면.
 * Signal 3: 코-귀 겹침 — 코가 한 쪽 귀에 가깝고 귀 간격이 줄어들면 측면.
 *
 * 2/3 합의 시 측면으로 판정한다.
 */
export function detectSidePose(input: SidePoseDetectorInput): SidePoseSignals {
  const defaultResult: SidePoseSignals = {
    shoulderRotation: false,
    visibilityAsymmetry: false,
    noseEarOverlap: false,
    isSide: false,
    agreeCount: 0,
    facingDirection: null,
  }

  const { landmarks } = input
  if (!landmarks || landmarks.length < 29) return defaultResult

  const lShoulder = landmarks[LANDMARK.LEFT_SHOULDER]
  const rShoulder = landmarks[LANDMARK.RIGHT_SHOULDER]
  const nose = landmarks[LANDMARK.NOSE]
  const lEar = landmarks[LANDMARK.LEFT_EAR]
  const rEar = landmarks[LANDMARK.RIGHT_EAR]

  if (!lShoulder || !rShoulder || !nose) return defaultResult

  const frontalWidth = input.frontalShoulderWidth ?? DEFAULT_FRONTAL_SHOULDER_WIDTH

  // ─── Signal 1: 어깨 회전각 ───
  const currentShoulderWidth = Math.abs(lShoulder.x - rShoulder.x)
  const shoulderRatio = frontalWidth > 0 ? currentShoulderWidth / frontalWidth : 1
  const shoulderRotation = shoulderRatio < SIDE_POSE_SHOULDER_RATIO_THRESHOLD

  // ─── Signal 2: visibility 비대칭 ───
  const lVis = lShoulder.visibility ?? 0.5
  const rVis = rShoulder.visibility ?? 0.5
  const visDiff = Math.abs(lVis - rVis)
  const visibilityAsymmetry = visDiff > SIDE_POSE_VISIBILITY_DIFF_THRESHOLD

  // ─── Signal 3: 코-귀 겹침 ───
  let noseEarOverlap = false
  if (lEar && rEar && Number.isFinite(lEar.x) && Number.isFinite(rEar.x)) {
    const earSpan = Math.abs(lEar.x - rEar.x)
    if (earSpan > 0.001) {
      const distToLeft = Math.abs(nose.x - lEar.x)
      const distToRight = Math.abs(nose.x - rEar.x)
      const minDist = Math.min(distToLeft, distToRight)
      const overlapRatio = minDist / earSpan
      noseEarOverlap = overlapRatio < SIDE_POSE_NOSE_EAR_OVERLAP_THRESHOLD
    }
  }

  // ─── 앙상블 합의 ───
  const signals = [shoulderRotation, visibilityAsymmetry, noseEarOverlap]
  const agreeCount = signals.filter(Boolean).length
  const isSide = agreeCount >= SIDE_POSE_ENSEMBLE_QUORUM

  // ─── 방향 판정 ───
  let facingDirection: 'left' | 'right' | null = null
  if (isSide) {
    // 더 높은 visibility를 가진 쪽이 카메라를 향한다.
    // MediaPipe 좌표계: LEFT_SHOULDER는 이미지에서 오른쪽(사용자 왼쪽).
    // lVis > rVis → 사용자의 왼쪽이 카메라를 향함 → 'left'
    facingDirection = lVis >= rVis ? 'left' : 'right'
  }

  return {
    shoulderRotation,
    visibilityAsymmetry,
    noseEarOverlap,
    isSide,
    agreeCount,
    facingDirection,
  }
}

/**
 * 측면 실루엣에서 몸통 깊이(chest/waist/hip)를 추출한다.
 * 측면 포즈에서의 실루엣 수평 너비가 곧 몸통 전후 깊이이다.
 * 기존 extractSilhouetteBounds/extractChestWidth 등을 재사용한다.
 */
export interface SideDepthExtractionInput {
  segmentationMask: ArrayLike<number> | null
  maskWidth: number
  maskHeight: number
  landmarks: Landmark[] | null
  scale: number
}

export interface SideDepthResult {
  chest_depth_cm: number | null
  waist_depth_cm: number | null
  hip_depth_cm: number | null
}

/**
 * 측면 실루엣에서 chest/waist/hip 깊이(cm)를 추출한다.
 *
 * 측면 포즈에서 실루엣의 수평 너비 = 몸통 전후 깊이.
 * 기존 extractSilhouetteWidth + computePixelScale 로직을 재사용하며,
 * 추출된 pixel 너비를 cm로 변환한다.
 */
export function extractSideDepths(input: SideDepthExtractionInput): SideDepthResult {
  const { segmentationMask, maskWidth, maskHeight, landmarks, scale } = input

  const nullResult: SideDepthResult = {
    chest_depth_cm: null,
    waist_depth_cm: null,
    hip_depth_cm: null,
  }

  if (!segmentationMask || !landmarks || maskWidth <= 0 || maskHeight <= 0 || scale <= 0) {
    return nullResult
  }

  // chest Y: 어깨 중간점
  const lShoulder = landmarks[LANDMARK.LEFT_SHOULDER]
  const rShoulder = landmarks[LANDMARK.RIGHT_SHOULDER]
  const lHip = landmarks[LANDMARK.LEFT_HIP]
  const rHip = landmarks[LANDMARK.RIGHT_HIP]

  let chestDepthCm: number | null = null
  let waistDepthCm: number | null = null
  let hipDepthCm: number | null = null

  // chest: 어깨 중간점 Y
  if (lShoulder && rShoulder && Number.isFinite(lShoulder.y) && Number.isFinite(rShoulder.y)) {
    const chestY = (lShoulder.y + rShoulder.y) / 2
    const widthPx = extractSilhouetteWidth(segmentationMask, maskWidth, maskHeight, chestY)
    if (widthPx !== null) {
      chestDepthCm = (widthPx / maskWidth) * scale
    }
  }

  // waist: 어깨-힙 사이 보간 (hip에서 위로 30%)
  if (lShoulder && rShoulder && lHip && rHip &&
      Number.isFinite(lShoulder.y) && Number.isFinite(rShoulder.y) &&
      Number.isFinite(lHip.y) && Number.isFinite(rHip.y)) {
    const shoulderMidY = (lShoulder.y + rShoulder.y) / 2
    const hipMidY = (lHip.y + rHip.y) / 2
    const waistY = hipMidY - (hipMidY - shoulderMidY) * WAIST_Y_INTERPOLATION_RATIO
    const widthPx = extractSilhouetteWidth(segmentationMask, maskWidth, maskHeight, waistY)
    if (widthPx !== null) {
      waistDepthCm = (widthPx / maskWidth) * scale
    }
  }

  // hip: 힙 중간점 Y
  if (lHip && rHip && Number.isFinite(lHip.y) && Number.isFinite(rHip.y)) {
    const hipY = (lHip.y + rHip.y) / 2
    const widthPx = extractSilhouetteWidth(segmentationMask, maskWidth, maskHeight, hipY)
    if (widthPx !== null) {
      hipDepthCm = (widthPx / maskWidth) * scale
    }
  }

  return {
    chest_depth_cm: chestDepthCm,
    waist_depth_cm: waistDepthCm,
    hip_depth_cm: hipDepthCm,
  }
}
