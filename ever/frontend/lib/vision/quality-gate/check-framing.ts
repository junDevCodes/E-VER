import {
  QUALITY_GATE_GRADES,
  OUT_OF_FRAME,
  FRAMING_SUBOPTIMAL,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  VERTICAL_COVERAGE_MIN_REJECT,
  VERTICAL_COVERAGE_MIN_PASS,
  VERTICAL_COVERAGE_MAX_PASS,
  VERTICAL_COVERAGE_MAX_REJECT,
  HORIZONTAL_CENTER_MIN_REJECT,
  HORIZONTAL_CENTER_MIN_WARN,
  HORIZONTAL_CENTER_MAX_WARN,
  HORIZONTAL_CENTER_MAX_REJECT,
} from './constants'
import type { QualityGateGrade, QualityGateRecommendedAction } from './constants'
import { CORE_LANDMARK_INDICES } from './check-occlusion'
import type { Landmark } from './contracts'

const FRAME_BOUNDARY_MIN = 0.02
const FRAME_BOUNDARY_MAX = 0.98
const OUT_OF_BOUNDS_REJECT_COUNT = 3

// Head (landmark 0) and feet (landmark 27, 28) for vertical range
const HEAD_LANDMARK_INDEX = 0
const LEFT_ANKLE_INDEX = 27
const RIGHT_ANKLE_INDEX = 28

export interface BoundingBox {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface FramingResult {
  evaluated: boolean
  passed: boolean
  reason: string
  verticalCoverage: number
  horizontalCenter: number
  boundingBox: BoundingBox | null
  outOfBoundsCount: number
  recommendedGrade: QualityGateGrade
  recommendedAction: QualityGateRecommendedAction
}

/**
 * checkFraming -- subject framing check
 *
 * Uses filteredLandmarks (geometry source) for evaluation.
 *
 * Criteria:
 *   - Vertical coverage: head(0) ~ feet(27,28) height should be 60~95% of frame
 *   - Horizontal center: bounding box center x should be 0.3~0.7 (reject outside 0.2~0.8)
 *   - Frame escape: 3+ core landmarks outside normalized 0.02~0.98 range -> reject
 */
export function checkFraming(
  filteredLandmarks: Landmark[] | null | undefined,
  videoWidth: number,
  videoHeight: number,
): FramingResult {
  void videoWidth
  void videoHeight

  if (!Array.isArray(filteredLandmarks) || filteredLandmarks.length === 0) {
    return {
      evaluated: true,
      passed: false,
      reason: OUT_OF_FRAME,
      verticalCoverage: 0,
      horizontalCenter: 0.5,
      boundingBox: null,
      outOfBoundsCount: 0,
      recommendedGrade: QUALITY_GATE_GRADES.reject,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
    }
  }

  // Vertical coverage: head(0) ~ feet(27,28)
  const headY = getLandmarkY(filteredLandmarks, HEAD_LANDMARK_INDEX)
  const leftAnkleY = getLandmarkY(filteredLandmarks, LEFT_ANKLE_INDEX)
  const rightAnkleY = getLandmarkY(filteredLandmarks, RIGHT_ANKLE_INDEX)

  const topY = headY
  const bottomY = Math.max(leftAnkleY, rightAnkleY)
  const verticalCoverage = bottomY - topY

  // Bounding box (core landmarks + head)
  const framingIndices = [HEAD_LANDMARK_INDEX, ...CORE_LANDMARK_INDICES]
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity

  for (const idx of framingIndices) {
    const lm = filteredLandmarks[idx]
    if (!lm) continue
    const x = typeof lm.x === 'number' && Number.isFinite(lm.x) ? lm.x : 0.5
    const y = typeof lm.y === 'number' && Number.isFinite(lm.y) ? lm.y : 0.5
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }

  if (!Number.isFinite(minX)) {
    minX = 0
    maxX = 1
    minY = 0
    maxY = 1
  }

  const horizontalCenter = (minX + maxX) / 2
  const boundingBox: BoundingBox = { minX, maxX, minY, maxY }

  // Frame escape: core landmarks outside 0.02~0.98
  let outOfBoundsCount = 0
  for (const idx of CORE_LANDMARK_INDICES) {
    const lm = filteredLandmarks[idx]
    if (!lm) {
      outOfBoundsCount++
      continue
    }
    const x = typeof lm.x === 'number' && Number.isFinite(lm.x) ? lm.x : 0.5
    const y = typeof lm.y === 'number' && Number.isFinite(lm.y) ? lm.y : 0.5
    if (x < FRAME_BOUNDARY_MIN || x > FRAME_BOUNDARY_MAX ||
        y < FRAME_BOUNDARY_MIN || y > FRAME_BOUNDARY_MAX) {
      outOfBoundsCount++
    }
  }

  // Reject: 3+ landmarks out of bounds
  if (outOfBoundsCount >= OUT_OF_BOUNDS_REJECT_COUNT) {
    return {
      evaluated: true,
      passed: false,
      reason: OUT_OF_FRAME,
      verticalCoverage,
      horizontalCenter,
      boundingBox,
      outOfBoundsCount,
      recommendedGrade: QUALITY_GATE_GRADES.reject,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
    }
  }

  // Reject: extreme vertical coverage
  if (verticalCoverage < VERTICAL_COVERAGE_MIN_REJECT) {
    return makeResult(false, 'too_far', verticalCoverage, horizontalCenter, boundingBox, outOfBoundsCount)
  }

  if (verticalCoverage > VERTICAL_COVERAGE_MAX_REJECT) {
    return makeResult(false, 'too_close', verticalCoverage, horizontalCenter, boundingBox, outOfBoundsCount)
  }

  // Reject: extreme horizontal center
  if (horizontalCenter < HORIZONTAL_CENTER_MIN_REJECT || horizontalCenter > HORIZONTAL_CENTER_MAX_REJECT) {
    return makeResult(false, 'off_center', verticalCoverage, horizontalCenter, boundingBox, outOfBoundsCount)
  }

  // Warning check
  const warnings: string[] = []

  if (verticalCoverage < VERTICAL_COVERAGE_MIN_PASS || verticalCoverage > VERTICAL_COVERAGE_MAX_PASS) {
    warnings.push(verticalCoverage < VERTICAL_COVERAGE_MIN_PASS ? 'too_far' : 'too_close')
  }

  if (horizontalCenter < HORIZONTAL_CENTER_MIN_WARN || horizontalCenter > HORIZONTAL_CENTER_MAX_WARN) {
    warnings.push('off_center')
  }

  if (warnings.length > 0) {
    return {
      evaluated: true,
      passed: true,
      reason: FRAMING_SUBOPTIMAL,
      verticalCoverage,
      horizontalCenter,
      boundingBox,
      outOfBoundsCount,
      recommendedGrade: QUALITY_GATE_GRADES.estimate,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
    }
  }

  // Normal pass
  return {
    evaluated: true,
    passed: true,
    reason: 'ok',
    verticalCoverage,
    horizontalCenter,
    boundingBox,
    outOfBoundsCount,
    recommendedGrade: QUALITY_GATE_GRADES.standard,
    recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
  }
}

function makeResult(
  passed: boolean,
  _reason: string,
  verticalCoverage: number,
  horizontalCenter: number,
  boundingBox: BoundingBox,
  outOfBoundsCount: number,
): FramingResult {
  return {
    evaluated: true,
    passed,
    reason: passed ? FRAMING_SUBOPTIMAL : OUT_OF_FRAME,
    verticalCoverage,
    horizontalCenter,
    boundingBox,
    outOfBoundsCount,
    recommendedGrade: passed ? QUALITY_GATE_GRADES.estimate : QUALITY_GATE_GRADES.reject,
    recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
  }
}

function getLandmarkY(landmarks: Landmark[], index: number): number {
  const lm = landmarks[index]
  if (!lm || typeof lm.y !== 'number' || !Number.isFinite(lm.y)) {
    return 0.5
  }
  return lm.y
}
