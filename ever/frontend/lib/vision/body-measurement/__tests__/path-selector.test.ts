import { describe, it, expect } from 'vitest'
import { selectMeasurementPath } from '../path-selector'
import {
  MEASUREMENT_METHODS,
  ACCURACY_GRADES,
  MASK_STALE_THRESHOLD_MS,
  CONFIDENCE_PENALTY_NO_BMI,
  CONFIDENCE_PENALTY_MASK_UNAVAILABLE,
} from '../constants'
import type { Landmark } from '../constants'

// ─── helpers ───

function createMockMask(size: number = 100): Uint8Array {
  return new Uint8Array(size)
}

function createMockLandmarks(count: number = 33): Landmark[] {
  return new Array(count).fill(null).map(() => ({ x: 0.5, y: 0.5 }))
}

// ─── selectMeasurementPath ───

describe('selectMeasurementPath', () => {
  // ─── silhouette_bmi 경로 ───

  describe('silhouette_bmi 경로', () => {
    it('mask 가용 + BMI 가용 → silhouette_bmi, standard, penalty=0', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
      expect(result.grade).toBe(ACCURACY_GRADES.standard)
      expect(result.confidencePenalty).toBe(0)
      expect(result.reason).toBe('mask_available_bmi_available')
    })

    it('mask 가용 + BMI 미가용 → silhouette_bmi, standard, penalty=CONFIDENCE_PENALTY_NO_BMI', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: createMockLandmarks(),
        bmi: null,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
      expect(result.grade).toBe(ACCURACY_GRADES.standard)
      expect(result.confidencePenalty).toBe(CONFIDENCE_PENALTY_NO_BMI)
      expect(result.reason).toBe('mask_available_bmi_default')
    })

    it('mask 가용 + BMI=0 → BMI 미가용 취급', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: createMockLandmarks(),
        bmi: 0,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
      expect(result.confidencePenalty).toBe(CONFIDENCE_PENALTY_NO_BMI)
    })

    it('mask 가용 + BMI=NaN → BMI 미가용 취급', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: createMockLandmarks(),
        bmi: NaN,
      })

      expect(result.confidencePenalty).toBe(CONFIDENCE_PENALTY_NO_BMI)
    })
  })

  // ─── keypoint 경로 ───

  describe('keypoint 경로', () => {
    it('mask null + landmarks 가용 → keypoint, estimate', () => {
      const result = selectMeasurementPath({
        segmentationMask: null,
        maskTimestampMs: null,
        frameTimestampMs: 1000,
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.keypoint)
      expect(result.grade).toBe(ACCURACY_GRADES.estimate)
      expect(result.confidencePenalty).toBe(CONFIDENCE_PENALTY_MASK_UNAVAILABLE)
      expect(result.reason).toBe('mask_unavailable')
    })

    it('mask stale(501ms) → keypoint fallback', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1501, // 501ms 차이 → stale
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.keypoint)
      expect(result.grade).toBe(ACCURACY_GRADES.estimate)
      expect(result.reason).toBe('mask_stale')
    })

    it('mask stale 경계(정확히 500ms) → mask 사용 가능 (silhouette_bmi)', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1500, // 정확히 500ms → not stale
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
    })

    it('mask stale 경계(501ms) → keypoint fallback', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1501,
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.keypoint)
    })

    it('maskTimestampMs null + mask 존재 → stale 취급 → keypoint', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: null,
        frameTimestampMs: 1000,
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.keypoint)
      expect(result.reason).toBe('mask_stale')
    })
  })

  // ─── user_input 경로 ───

  describe('user_input 경로', () => {
    it('mask null + landmarks null → user_input', () => {
      const result = selectMeasurementPath({
        segmentationMask: null,
        maskTimestampMs: null,
        frameTimestampMs: 1000,
        filteredLandmarks: null,
        bmi: null,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.user_input)
      expect(result.grade).toBe(ACCURACY_GRADES.estimate)
      expect(result.reason).toBe('no_mask_no_landmarks')
    })

    it('mask null + landmarks 빈 배열 → user_input', () => {
      const result = selectMeasurementPath({
        segmentationMask: null,
        maskTimestampMs: null,
        frameTimestampMs: 1000,
        filteredLandmarks: [],
        bmi: null,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.user_input)
    })

    it('mask stale + landmarks null → user_input', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 100,
        frameTimestampMs: 1000, // 900ms → stale
        filteredLandmarks: null,
        bmi: null,
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.user_input)
    })
  })

  // ─── occlusion severity 기반 경로 전환 ───

  describe('occlusion severity', () => {
    it('SEVERE_OCCLUSION → mask 가용이어도 keypoint fallback', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
        occlusionSeverity: 'severe',
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.keypoint)
      expect(result.grade).toBe(ACCURACY_GRADES.estimate)
      expect(result.reason).toBe('severe_occlusion')
    })

    it('PARTIAL_OCCLUSION → silhouette_bmi 유지', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
        occlusionSeverity: 'partial',
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
      expect(result.grade).toBe(ACCURACY_GRADES.standard)
    })

    it('occlusionSeverity=none → silhouette_bmi 유지', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: createMockLandmarks(),
        bmi: 22.0,
        occlusionSeverity: 'none',
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
    })

    it('SEVERE_OCCLUSION + landmarks null → user_input', () => {
      const result = selectMeasurementPath({
        segmentationMask: createMockMask(),
        maskTimestampMs: 1000,
        frameTimestampMs: 1200,
        filteredLandmarks: null,
        bmi: 22.0,
        occlusionSeverity: 'severe',
      })

      expect(result.method).toBe(MEASUREMENT_METHODS.user_input)
    })
  })

  // ─── 빈 입력 ───

  describe('빈 입력', () => {
    it('입력 없음 → user_input', () => {
      const result = selectMeasurementPath()
      expect(result.method).toBe(MEASUREMENT_METHODS.user_input)
    })

    it('빈 객체 → user_input', () => {
      const result = selectMeasurementPath({})
      expect(result.method).toBe(MEASUREMENT_METHODS.user_input)
    })
  })

  // ─── 상수 검증 ───

  it('MASK_STALE_THRESHOLD_MS가 500ms이다', () => {
    expect(MASK_STALE_THRESHOLD_MS).toBe(500)
  })
})
