/**
 * E2-04: Backlight detection check.
 *
 * Compares foreground (face ROI) luma vs background luma to detect backlight.
 * - ratio >= 0.6 -> normal (pass)
 * - 0.4 <= ratio < 0.6 -> weak backlight (warning, grade downgrade)
 * - ratio < 0.4 -> strong backlight (reject)
 *
 * When segmentation mask is available and fresh, background luma uses mask-based
 * separation. Otherwise falls back to landmark-based foreground/background split.
 */

import {
  BACKLIGHT_STALE_THRESHOLD_MS,
  LUMA_RATIO_NORMAL,
  LUMA_RATIO_SEVERE,
  QUALITY_GATE_GRADES,
  STRONG_BACKLIGHT,
  WEAK_BACKLIGHT,
} from './constants'
import type { QualityGateGrade } from './constants'

import {
  computeBackgroundLuma,
  computeBodyBoundingBox,
  computeFaceBoundingBox,
  computeRoiLuma,
  extractLuma,
} from './luma-utils'
import type { Landmark, BacklightCheckResult } from './contracts'
import type { SegmentationMask } from '../pose-lite-session'

const LUMA_EXTRACTION_WIDTH = 160
const LUMA_EXTRACTION_HEIGHT = 120

export interface CheckBacklightOptions {
  videoElement?: HTMLVideoElement | object | null
  filteredLandmarks?: Landmark[] | null
  segmentationMask?: SegmentationMask | null
  maskTimestampMs?: number | null
  frameTimestampMs?: number
  videoWidth?: number
  videoHeight?: number
  gradeCap?: QualityGateGrade | string
}

export function checkBacklight({
  videoElement,
  filteredLandmarks,
  segmentationMask,
  maskTimestampMs,
  frameTimestampMs,
  videoWidth,
  videoHeight,
  gradeCap,
}: CheckBacklightOptions = {}): BacklightCheckResult {
  const defaultResult: BacklightCheckResult = {
    evaluated: true,
    passed: true,
    severity: 'none',
    lumaRatio: LUMA_RATIO_NORMAL,
    foregroundLuma: 0,
    backgroundLuma: 0,
    maskFresh: false,
    dataSource: 'landmark_fallback',
    recommendedGrade: (gradeCap as QualityGateGrade) || QUALITY_GATE_GRADES.standard,
  }

  const landmarks = Array.isArray(filteredLandmarks) ? filteredLandmarks : []
  if (landmarks.length === 0 || !videoElement) {
    return defaultResult
  }

  const vw = Number.isFinite(videoWidth) && (videoWidth as number) > 0 ? (videoWidth as number) : 0
  const vh = Number.isFinite(videoHeight) && (videoHeight as number) > 0 ? (videoHeight as number) : 0
  if (vw === 0 || vh === 0) {
    return defaultResult
  }

  // Determine mask freshness
  const hasMask = segmentationMask != null
  const maskFresh =
    hasMask &&
    Number.isFinite(maskTimestampMs) &&
    Number.isFinite(frameTimestampMs) &&
    (frameTimestampMs as number) - (maskTimestampMs as number) <= BACKLIGHT_STALE_THRESHOLD_MS

  const dataSource: BacklightCheckResult['dataSource'] = maskFresh ? 'segmentation' : 'landmark_fallback'

  // Extract luma from video frame (downscaled for performance)
  const scaleX = LUMA_EXTRACTION_WIDTH / vw
  const scaleY = LUMA_EXTRACTION_HEIGHT / vh
  const lumaBuffer = extractLuma(
    videoElement as HTMLVideoElement,
    LUMA_EXTRACTION_WIDTH,
    LUMA_EXTRACTION_HEIGHT,
  )

  if (!lumaBuffer) {
    return { ...defaultResult, dataSource }
  }

  // Compute face ROI in extraction space
  const faceBox = computeFaceBoundingBox(landmarks, vw, vh)
  if (!faceBox) {
    return { ...defaultResult, dataSource }
  }

  const scaledFaceRoi = {
    x: faceBox.x * scaleX,
    y: faceBox.y * scaleY,
    w: faceBox.w * scaleX,
    h: faceBox.h * scaleY,
  }

  // Foreground luma = face ROI
  const fgResult = computeRoiLuma(lumaBuffer, LUMA_EXTRACTION_WIDTH, LUMA_EXTRACTION_HEIGHT, scaledFaceRoi)
  if (fgResult.pixelCount === 0) {
    return { ...defaultResult, dataSource }
  }

  let bgResult

  if (maskFresh) {
    // Use segmentation mask: background = pixels outside the face ROI
    const bodyBox = computeBodyBoundingBox(landmarks, vw, vh)
    const scaledBodyRoi = bodyBox
      ? { x: bodyBox.x * scaleX, y: bodyBox.y * scaleY, w: bodyBox.w * scaleX, h: bodyBox.h * scaleY }
      : scaledFaceRoi

    bgResult = computeBackgroundLuma(lumaBuffer, LUMA_EXTRACTION_WIDTH, LUMA_EXTRACTION_HEIGHT, scaledBodyRoi)
  } else {
    // Landmark fallback: background = pixels outside the body bounding box
    const bodyBox = computeBodyBoundingBox(landmarks, vw, vh)
    const excludeRoi = bodyBox
      ? { x: bodyBox.x * scaleX, y: bodyBox.y * scaleY, w: bodyBox.w * scaleX, h: bodyBox.h * scaleY }
      : scaledFaceRoi

    bgResult = computeBackgroundLuma(lumaBuffer, LUMA_EXTRACTION_WIDTH, LUMA_EXTRACTION_HEIGHT, excludeRoi)
  }

  if (bgResult.pixelCount === 0 || bgResult.mean === 0) {
    // Cannot compute ratio -- assume normal
    return {
      ...defaultResult,
      foregroundLuma: fgResult.mean,
      backgroundLuma: bgResult.mean,
      maskFresh,
      dataSource,
    }
  }

  const lumaRatio = fgResult.mean / bgResult.mean

  // Classify severity
  let severity: BacklightCheckResult['severity'] = 'none'
  let passed = true
  let recommendedGrade: QualityGateGrade = (gradeCap as QualityGateGrade) || QUALITY_GATE_GRADES.standard

  if (lumaRatio < LUMA_RATIO_SEVERE) {
    severity = 'strong'
    passed = false
    recommendedGrade = QUALITY_GATE_GRADES.reject
  } else if (lumaRatio < LUMA_RATIO_NORMAL) {
    severity = 'weak'
    passed = true
    recommendedGrade = QUALITY_GATE_GRADES.estimate
  }

  return {
    evaluated: true,
    passed,
    severity,
    lumaRatio: Math.round(lumaRatio * 1000) / 1000,
    foregroundLuma: Math.round(fgResult.mean * 100) / 100,
    backgroundLuma: Math.round(bgResult.mean * 100) / 100,
    maskFresh,
    dataSource,
    recommendedGrade,
  }
}

/**
 * Determine reject/warning codes from the check result.
 */
export function classifyBacklightResult(
  result: Pick<BacklightCheckResult, 'severity' | 'passed'> | null,
): { rejectReason: string | null; warning: string | null } {
  if (!result) {
    return { rejectReason: null, warning: null }
  }

  if (result.severity === 'strong' && !result.passed) {
    return { rejectReason: STRONG_BACKLIGHT, warning: null }
  }

  if (result.severity === 'weak') {
    return { rejectReason: null, warning: WEAK_BACKLIGHT }
  }

  return { rejectReason: null, warning: null }
}
