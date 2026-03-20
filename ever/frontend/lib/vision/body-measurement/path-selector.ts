import {
  MEASUREMENT_METHODS,
  ACCURACY_GRADES,
  MASK_STALE_THRESHOLD_MS,
  CONFIDENCE_PENALTY_NO_BMI,
  CONFIDENCE_PENALTY_MASK_UNAVAILABLE,
} from './constants'
import type { MeasurementMethod, AccuracyGrade, Landmark } from './constants'

export type OcclusionSeverity = 'severe' | 'partial' | 'none'

export interface PathSelectorInput {
  segmentationMask?: ArrayLike<number> | null
  maskTimestampMs?: number | null
  frameTimestampMs?: number | null
  filteredLandmarks?: Landmark[] | null
  bmi?: number | null
  userHeightCm?: number | null
  occlusionSeverity?: OcclusionSeverity
  /** E3-03: 측면 깊이 데이터가 있으면 silhouette_depth 경로 선택 가능 */
  hasSideDepth?: boolean
}

export interface PathSelectorResult {
  method: MeasurementMethod
  grade: AccuracyGrade
  confidencePenalty: number
  reason: string
}

/**
 * 입력 가용성에 따라 측정 경로를 자동 선택한다.
 *
 * fallback 순서: silhouette_depth → silhouette_bmi → keypoint → user_input
 */
export function selectMeasurementPath(input: PathSelectorInput = {}): PathSelectorResult {
  const {
    segmentationMask,
    maskTimestampMs,
    frameTimestampMs,
    filteredLandmarks,
    bmi,
    occlusionSeverity,
    hasSideDepth,
  } = input

  // mask 가용성 판정
  const hasMask = segmentationMask != null
  const maskStale = hasMask && (
    maskTimestampMs == null ||
    frameTimestampMs == null ||
    (frameTimestampMs - maskTimestampMs > MASK_STALE_THRESHOLD_MS)
  )
  // SEVERE_OCCLUSION이면 mask가 있어도 신뢰할 수 없으므로 keypoint fallback
  const severeOcclusion = occlusionSeverity === 'severe'
  const maskUsable = hasMask && !maskStale && !severeOcclusion

  // BMI 가용성 판정
  const hasBmi = bmi != null && Number.isFinite(bmi) && bmi > 0

  // landmarks 가용성 판정
  const hasLandmarks = filteredLandmarks != null && filteredLandmarks.length > 0

  // Path 1: silhouette_depth (mask 가용 + 측면 깊이 데이터 가용)
  if (maskUsable && hasSideDepth) {
    return {
      method: MEASUREMENT_METHODS.silhouette_depth,
      grade: ACCURACY_GRADES.premium,
      confidencePenalty: 0,
      reason: 'mask_available_side_depth_available',
    }
  }

  // Path 2: silhouette_bmi (mask 가용)
  if (maskUsable && hasBmi) {
    return {
      method: MEASUREMENT_METHODS.silhouette_bmi,
      grade: ACCURACY_GRADES.standard,
      confidencePenalty: 0,
      reason: 'mask_available_bmi_available',
    }
  }

  if (maskUsable && !hasBmi) {
    return {
      method: MEASUREMENT_METHODS.silhouette_bmi,
      grade: ACCURACY_GRADES.standard,
      confidencePenalty: CONFIDENCE_PENALTY_NO_BMI,
      reason: 'mask_available_bmi_default',
    }
  }

  // Path 3: keypoint (mask 미가용/stale/occlusion, landmarks 가용)
  if (hasLandmarks) {
    const reason = severeOcclusion ? 'severe_occlusion' : maskStale ? 'mask_stale' : 'mask_unavailable'
    return {
      method: MEASUREMENT_METHODS.keypoint,
      grade: ACCURACY_GRADES.estimate,
      confidencePenalty: CONFIDENCE_PENALTY_MASK_UNAVAILABLE,
      reason,
    }
  }

  // user_input (모두 미가용)
  return {
    method: MEASUREMENT_METHODS.user_input,
    grade: ACCURACY_GRADES.estimate,
    confidencePenalty: 0,
    reason: 'no_mask_no_landmarks',
  }
}
