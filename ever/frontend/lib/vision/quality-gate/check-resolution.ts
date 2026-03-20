import {
  QUALITY_GATE_GRADES,
  RESOLUTION_REJECT,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
} from './constants'
import type { QualityGateGrade, QualityGateRecommendedAction } from './constants'
import { normalizeQualityGateGrade } from './contracts'
import type { ResolutionCheckResult } from './contracts'

/**
 * checkResolution -- resolution-based accuracy_grade cap check
 *
 * gradeCap is computed from actual resolution in camera.js:
 *   - standard (>= 1280x720): measurement allowed, no grade restriction
 *   - estimate (640x480 ~ 1279x719): measurement allowed, grade capped at estimate
 *   - reject (< 640x480): measurement blocked, RESOLUTION_REJECT, user_input fallback
 */
export function checkResolution(gradeCap?: QualityGateGrade | string | null): ResolutionCheckResult {
  const normalized = normalizeQualityGateGrade(gradeCap)

  if (normalized === QUALITY_GATE_GRADES.reject) {
    return {
      evaluated: true,
      passed: false,
      grade: QUALITY_GATE_GRADES.reject,
      gradeCap: normalized,
      reason: RESOLUTION_REJECT,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.promptUserInput,
    }
  }

  return {
    evaluated: true,
    passed: true,
    grade: normalized,
    gradeCap: normalized,
    reason: 'ok',
    recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
  }
}
