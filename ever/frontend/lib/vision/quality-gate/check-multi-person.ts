/**
 * E2-06: Multi-person detection check.
 *
 * Uses segmentation mask connected component analysis to detect multiple
 * person-sized regions in the frame.
 *
 * - 1 person: pass
 * - 2 persons: MULTI_PERSON_DETECTED reject + single_person_only action
 * - 3+ persons: reject + pauseSuggested=true
 *
 * When mask is null or stale, detection is skipped (evaluated=false, passed=true)
 * to avoid false positives.
 *
 * Update frequency: 1Hz (throttled at harness level in E2-07).
 */

import {
  BACKLIGHT_STALE_THRESHOLD_MS,
  MULTI_PERSON_MIN_AREA_RATIO,
  MULTI_PERSON_DETECTED,
  QUALITY_GATE_GRADES,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
} from './constants'
import type { QualityGateGrade, QualityGateRecommendedAction } from './constants'

import {
  extractConnectedComponents,
  filterComponentsByArea,
} from './connected-component'
import type { SegmentationMask, SegmentationMaskBufferLike } from '../pose-lite-session'

export interface CheckMultiPersonOptions {
  segmentationMask?: SegmentationMask | null
  maskTimestampMs?: number | null
  frameTimestampMs?: number
  segmentationMaskWidth?: number
  segmentationMaskHeight?: number
  gradeCap?: QualityGateGrade | string
}

export interface MultiPersonResult {
  evaluated: boolean
  passed: boolean
  detectedCount: number
  method: string
  pauseSuggested: boolean
  recommendedGrade: QualityGateGrade
  reason: string | null
  recommendedAction: QualityGateRecommendedAction
}

function normalizeMaskData(data: Uint8Array | Float32Array | ArrayLike<number> | null | undefined): Uint8Array | Float32Array | null {
  if (!data) {
    return null
  }

  if (data instanceof Uint8Array || data instanceof Float32Array) {
    return data
  }

  return Uint8Array.from(Array.from({ length: data.length }, (_, index) => data[index] ?? 0))
}

export function checkMultiPerson({
  segmentationMask,
  maskTimestampMs,
  frameTimestampMs,
  segmentationMaskWidth,
  segmentationMaskHeight,
  gradeCap,
}: CheckMultiPersonOptions = {}): MultiPersonResult {
  const resolvedGradeCap: QualityGateGrade =
    (gradeCap as QualityGateGrade) || QUALITY_GATE_GRADES.standard

  // Mask null -> skip
  if (segmentationMask == null) {
    return {
      evaluated: false,
      passed: true,
      detectedCount: 0,
      method: 'skipped_no_mask',
      pauseSuggested: false,
      recommendedGrade: resolvedGradeCap,
      reason: null,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    }
  }

  // Mask stale -> skip
  const hasFreshTimestamps =
    Number.isFinite(maskTimestampMs) && Number.isFinite(frameTimestampMs)

  if (hasFreshTimestamps && (frameTimestampMs as number) - (maskTimestampMs as number) > BACKLIGHT_STALE_THRESHOLD_MS) {
    return {
      evaluated: false,
      passed: true,
      detectedCount: 0,
      method: 'skipped_stale_mask',
      pauseSuggested: false,
      recommendedGrade: resolvedGradeCap,
      reason: null,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    }
  }

  // Extract mask data
  const maskMeta = segmentationMask as SegmentationMaskBufferLike
  const maskData =
    normalizeMaskData(maskMeta.data)
    ?? (typeof maskMeta.length === 'number' ? normalizeMaskData(maskMeta as ArrayLike<number>) : null)
  const maskWidth = segmentationMaskWidth || (typeof maskMeta.width === 'number' ? maskMeta.width : 0)
  const maskHeight = segmentationMaskHeight || (typeof maskMeta.height === 'number' ? maskMeta.height : 0)

  if (!maskData || maskWidth <= 0 || maskHeight <= 0) {
    return {
      evaluated: false,
      passed: true,
      detectedCount: 0,
      method: 'skipped_no_mask',
      pauseSuggested: false,
      recommendedGrade: resolvedGradeCap,
      reason: null,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    }
  }

  // Run connected component analysis
  const { components, totalForeground } = extractConnectedComponents(maskData, maskWidth, maskHeight)

  if (totalForeground === 0) {
    return {
      evaluated: true,
      passed: true,
      detectedCount: 0,
      method: 'segmentation_component',
      pauseSuggested: false,
      recommendedGrade: resolvedGradeCap,
      reason: null,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    }
  }

  // Filter noise: components smaller than MIN_AREA_RATIO are removed
  const significantComponents = filterComponentsByArea(
    components,
    totalForeground,
    MULTI_PERSON_MIN_AREA_RATIO,
  )

  const detectedCount = significantComponents.length

  // 1 person -> pass
  if (detectedCount <= 1) {
    return {
      evaluated: true,
      passed: true,
      detectedCount: Math.max(detectedCount, 0),
      method: 'segmentation_component',
      pauseSuggested: false,
      recommendedGrade: resolvedGradeCap,
      reason: null,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    }
  }

  // 2 persons -> reject
  if (detectedCount === 2) {
    return {
      evaluated: true,
      passed: false,
      detectedCount,
      method: 'segmentation_component',
      pauseSuggested: false,
      recommendedGrade: QUALITY_GATE_GRADES.reject,
      reason: MULTI_PERSON_DETECTED,
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.singlePersonOnly,
    }
  }

  // 3+ persons -> reject + pauseSuggested
  return {
    evaluated: true,
    passed: false,
    detectedCount,
    method: 'segmentation_component',
    pauseSuggested: true,
    recommendedGrade: QUALITY_GATE_GRADES.reject,
    reason: MULTI_PERSON_DETECTED,
    recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.pauseMeasurement,
  }
}
