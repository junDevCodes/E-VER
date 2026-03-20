import {
  QUALITY_GATE_GRADES,
  SEVERE_OCCLUSION,
  PARTIAL_OCCLUSION,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  VISIBILITY_NORMAL_THRESHOLD,
  VISIBILITY_SEVERE_THRESHOLD,
  SEVERE_OCCLUSION_MIN_COUNT,
} from './constants'
import type { QualityGateGrade, QualityGateRecommendedAction } from './constants'
import type { Landmark, OcclusionCheckResult } from './contracts'

/**
 * Core landmark indices (8 points essential for measurement)
 *   - Shoulders: 11, 12
 *   - Hips: 23, 24
 *   - Knees: 25, 26
 *   - Ankles: 27, 28
 */
export const CORE_LANDMARK_INDICES: readonly number[] = [11, 12, 23, 24, 25, 26, 27, 28] as const

const REQUIRED_CORE_COUNT = CORE_LANDMARK_INDICES.length // 8

interface OcclusionResult {
  evaluated: boolean
  passed: boolean
  severity: 'none' | 'partial' | 'severe'
  visibleCoreCount: number
  requiredCoreCount: number
  coreVisibilities: number[]
  recommendedGrade: QualityGateGrade
  reason: string
  recommendedAction: QualityGateRecommendedAction
}

/**
 * checkOcclusion -- core landmark visibility-based occlusion check
 *
 * Uses raw visibility/presence as source of truth (filtered coords are for display/computation).
 *
 * 3-tier visibility policy (FR-001-07):
 *   - visibility >= 0.5: normal -- use current value
 *   - 0.3 <= visibility < 0.5: partial occlusion -- PARTIAL_OCCLUSION warning, measurement allowed
 *   - visibility < 0.3: severe occlusion -- 4+ core points triggers SEVERE_OCCLUSION reject
 */
export function checkOcclusion(rawLandmarks: Landmark[] | null | undefined): OcclusionResult {
  if (!Array.isArray(rawLandmarks) || rawLandmarks.length === 0) {
    return {
      evaluated: true,
      passed: false,
      severity: 'severe',
      visibleCoreCount: 0,
      requiredCoreCount: REQUIRED_CORE_COUNT,
      coreVisibilities: [],
      recommendedGrade: QUALITY_GATE_GRADES.reject,
      reason: SEVERE_OCCLUSION,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
    }
  }

  const coreVisibilities: number[] = CORE_LANDMARK_INDICES.map((idx) => {
    const lm = rawLandmarks[idx]
    if (!lm || typeof lm.visibility !== 'number' || !Number.isFinite(lm.visibility)) {
      return 0
    }
    return lm.visibility
  })

  let normalCount = 0
  let partialCount = 0
  let severeCount = 0

  for (const vis of coreVisibilities) {
    if (vis >= VISIBILITY_NORMAL_THRESHOLD) {
      normalCount++
    } else if (vis >= VISIBILITY_SEVERE_THRESHOLD) {
      partialCount++
    } else {
      severeCount++
    }
  }

  const visibleCoreCount = normalCount + partialCount

  if (severeCount >= SEVERE_OCCLUSION_MIN_COUNT) {
    return {
      evaluated: true,
      passed: false,
      severity: 'severe',
      visibleCoreCount,
      requiredCoreCount: REQUIRED_CORE_COUNT,
      coreVisibilities,
      recommendedGrade: QUALITY_GATE_GRADES.reject,
      reason: SEVERE_OCCLUSION,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
    }
  }

  if (partialCount > 0 || severeCount > 0) {
    return {
      evaluated: true,
      passed: true,
      severity: 'partial',
      visibleCoreCount,
      requiredCoreCount: REQUIRED_CORE_COUNT,
      coreVisibilities,
      recommendedGrade: QUALITY_GATE_GRADES.estimate,
      reason: PARTIAL_OCCLUSION,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
    }
  }

  return {
    evaluated: true,
    passed: true,
    severity: 'none',
    visibleCoreCount: REQUIRED_CORE_COUNT,
    requiredCoreCount: REQUIRED_CORE_COUNT,
    coreVisibilities,
    recommendedGrade: QUALITY_GATE_GRADES.standard,
    reason: 'ok',
    recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
  }
}
