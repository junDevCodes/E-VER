import { describe, it, expect } from 'vitest'
import {
  // constants
  MEASUREMENT_METHODS,
  ACCURACY_GRADES,
  ACCURACY_GRADE_ORDER,
  LANDMARK,
  ARM_CHAIN_LEFT,
  ARM_CHAIN_RIGHT,
  INSEAM_CHAIN_LEFT,
  INSEAM_CHAIN_RIGHT,
  DEPTH_RATIOS,
  DEPTH_RATIOS_SILHOUETTE,
  BMI_FACTOR_BREAKPOINTS_SILHOUETTE,
  BMI_FACTOR_BREAKPOINTS_KEYPOINT,
  DEFAULT_BMI_CIRCUMFERENCE_FACTOR,
  DEFAULT_HEIGHT_CM,
  MASK_STALE_THRESHOLD_MS,
  CONFIDENCE_PENALTY_NO_BMI,
  CONFIDENCE_PENALTY_NO_HEIGHT,
  CONFIDENCE_PENALTY_MASK_UNAVAILABLE,
  CONFIDENCE_MAX,
  CONFIDENCE_MIN,
  NECK_PROXY_LANDMARK,
  WAIST_Y_INTERPOLATION_RATIO,
  SMOOTHING_WINDOW_SIZE,
  MEASUREMENT_FIELDS,
  MEASUREMENT_META_FIELDS,
  // contracts
  createMeasurementInput,
  createMeasurementResult,
  pickLowerAccuracyGrade,
  validateMeasurementResult,
} from '../index'
import type { MeasurementResult } from '../contracts'

// ─── constants export 검증 ───

describe('constants exports', () => {
  it('MEASUREMENT_METHODS에 3개 경로가 정의되어 있다', () => {
    expect(MEASUREMENT_METHODS.silhouette_bmi).toBe('silhouette_bmi')
    expect(MEASUREMENT_METHODS.keypoint).toBe('keypoint')
    expect(MEASUREMENT_METHODS.user_input).toBe('user_input')
    expect(Object.keys(MEASUREMENT_METHODS)).toHaveLength(4)
  })

  it('ACCURACY_GRADES에 standard/estimate가 정의되어 있다', () => {
    expect(ACCURACY_GRADES.standard).toBe('standard')
    expect(ACCURACY_GRADES.estimate).toBe('estimate')
    expect(Object.keys(ACCURACY_GRADES)).toHaveLength(3)
  })

  it('ACCURACY_GRADE_ORDER에서 standard > estimate', () => {
    expect(ACCURACY_GRADE_ORDER.standard).toBeGreaterThan(ACCURACY_GRADE_ORDER.estimate)
  })

  it('LANDMARK 인덱스가 MediaPipe Pose Lite 기준으로 정의되어 있다', () => {
    expect(LANDMARK.NOSE).toBe(0)
    expect(LANDMARK.LEFT_SHOULDER).toBe(11)
    expect(LANDMARK.RIGHT_SHOULDER).toBe(12)
    expect(LANDMARK.LEFT_ELBOW).toBe(13)
    expect(LANDMARK.RIGHT_ELBOW).toBe(14)
    expect(LANDMARK.LEFT_WRIST).toBe(15)
    expect(LANDMARK.RIGHT_WRIST).toBe(16)
    expect(LANDMARK.LEFT_HIP).toBe(23)
    expect(LANDMARK.RIGHT_HIP).toBe(24)
    expect(LANDMARK.LEFT_KNEE).toBe(25)
    expect(LANDMARK.RIGHT_KNEE).toBe(26)
    expect(LANDMARK.LEFT_ANKLE).toBe(27)
    expect(LANDMARK.RIGHT_ANKLE).toBe(28)
  })

  it('segment chain이 올바른 순서로 정의되어 있다', () => {
    expect(ARM_CHAIN_LEFT).toEqual([11, 13, 15])
    expect(ARM_CHAIN_RIGHT).toEqual([12, 14, 16])
    expect(INSEAM_CHAIN_LEFT).toEqual([23, 25, 27])
    expect(INSEAM_CHAIN_RIGHT).toEqual([24, 26, 28])
  })

  it('DEPTH_RATIOS에 shoulder/waist/hip/chest 4부위가 정의되어 있다', () => {
    expect(DEPTH_RATIOS.shoulder).toBe(0.60)
    expect(DEPTH_RATIOS.waist).toBe(0.71)
    expect(DEPTH_RATIOS.hip).toBe(0.65)
    expect(DEPTH_RATIOS.chest).toBe(0.62)
  })

  it('DEPTH_RATIOS_SILHOUETTE에 4부위가 정의되어 있다', () => {
    expect(DEPTH_RATIOS_SILHOUETTE.shoulder).toBe(0.58)
    expect(DEPTH_RATIOS_SILHOUETTE.waist).toBe(0.65)
    expect(DEPTH_RATIOS_SILHOUETTE.hip).toBe(0.63)
    expect(DEPTH_RATIOS_SILHOUETTE.chest).toBe(0.60)
  })

  it('BMI breakpoint 테이블이 2세트 정의되어 있다', () => {
    expect(BMI_FACTOR_BREAKPOINTS_SILHOUETTE).toHaveLength(6)
    expect(BMI_FACTOR_BREAKPOINTS_KEYPOINT).toHaveLength(6)
    expect(BMI_FACTOR_BREAKPOINTS_SILHOUETTE[0].bmi).toBe(15.0)
    expect(BMI_FACTOR_BREAKPOINTS_SILHOUETTE[5].bmi).toBe(40.0)
    expect(BMI_FACTOR_BREAKPOINTS_KEYPOINT[0].bmi).toBe(15.0)
    expect(BMI_FACTOR_BREAKPOINTS_KEYPOINT[5].bmi).toBe(40.0)
  })

  it('BMI breakpoint 테이블이 bmi 오름차순 + factor 오름차순이다', () => {
    for (const table of [BMI_FACTOR_BREAKPOINTS_SILHOUETTE, BMI_FACTOR_BREAKPOINTS_KEYPOINT]) {
      for (let i = 1; i < table.length; i++) {
        expect(table[i].bmi).toBeGreaterThan(table[i - 1].bmi)
        expect(table[i].factor).toBeGreaterThanOrEqual(table[i - 1].factor)
      }
    }
  })

  it('DEFAULT_BMI_CIRCUMFERENCE_FACTOR가 keypoint BMI 22.0 기준값과 일치한다', () => {
    const kpBmi22 = BMI_FACTOR_BREAKPOINTS_KEYPOINT.find((bp) => bp.bmi === 22.0)
    expect(DEFAULT_BMI_CIRCUMFERENCE_FACTOR).toBe(kpBmi22!.factor)
  })

  it('기본값 상수가 정의되어 있다', () => {
    expect(DEFAULT_HEIGHT_CM).toBe(170)
    expect(MASK_STALE_THRESHOLD_MS).toBe(500)
  })

  it('confidence penalty 상수가 정의되어 있다', () => {
    expect(CONFIDENCE_PENALTY_NO_BMI).toBe(0.10)
    expect(CONFIDENCE_PENALTY_NO_HEIGHT).toBe(0.15)
    expect(CONFIDENCE_PENALTY_MASK_UNAVAILABLE).toBe(0.10)
    expect(CONFIDENCE_MAX).toBe(0.99)
    expect(CONFIDENCE_MIN).toBe(0.0)
  })

  it('NECK_PROXY_LANDMARK가 NOSE(0)이다', () => {
    expect(NECK_PROXY_LANDMARK).toBe(LANDMARK.NOSE)
  })

  it('WAIST_Y_INTERPOLATION_RATIO가 0.30이다', () => {
    expect(WAIST_Y_INTERPOLATION_RATIO).toBe(0.30)
  })

  it('SMOOTHING_WINDOW_SIZE가 5이다', () => {
    expect(SMOOTHING_WINDOW_SIZE).toBe(5)
  })

  it('MEASUREMENT_FIELDS에 11개 측정 항목이 정의되어 있다', () => {
    expect(MEASUREMENT_FIELDS).toHaveLength(11)
    expect(MEASUREMENT_FIELDS).toContain('shoulder_width_cm')
    expect(MEASUREMENT_FIELDS).toContain('chest_circumference_cm')
    expect(MEASUREMENT_FIELDS).toContain('waist_circumference_cm')
    expect(MEASUREMENT_FIELDS).toContain('hip_circumference_cm')
    expect(MEASUREMENT_FIELDS).toContain('height_cm')
    expect(MEASUREMENT_FIELDS).toContain('arm_length_left_cm')
    expect(MEASUREMENT_FIELDS).toContain('arm_length_right_cm')
    expect(MEASUREMENT_FIELDS).toContain('inseam_left_cm')
    expect(MEASUREMENT_FIELDS).toContain('inseam_right_cm')
    expect(MEASUREMENT_FIELDS).toContain('torso_length_cm')
    expect(MEASUREMENT_FIELDS).toContain('neck_to_hip_cm')
  })

  it('MEASUREMENT_META_FIELDS에 4개 메타 필드가 정의되어 있다', () => {
    expect(MEASUREMENT_META_FIELDS).toHaveLength(4)
    expect(MEASUREMENT_META_FIELDS).toContain('measurement_method')
    expect(MEASUREMENT_META_FIELDS).toContain('accuracy_grade')
    expect(MEASUREMENT_META_FIELDS).toContain('confidence_score')
    expect(MEASUREMENT_META_FIELDS).toContain('timestamp_ms')
  })
})

// ─── createMeasurementInput ───

describe('createMeasurementInput', () => {
  it('빈 인자로 호출 시 기본값이 채워진다', () => {
    const input = createMeasurementInput()
    expect(input.filteredLandmarks).toBeNull()
    expect(input.rawLandmarks).toBeNull()
    expect(input.segmentationMask).toBeNull()
    expect(input.maskTimestampMs).toBeNull()
    expect(input.segmentationMaskWidth).toBeNull()
    expect(input.segmentationMaskHeight).toBeNull()
    expect(input.videoWidth).toBeNull()
    expect(input.videoHeight).toBeNull()
    expect(input.userHeightCm).toBeNull()
    expect(input.userWeightKg).toBeNull()
    expect(input.qualityGateVerdict).toBeNull()
    expect(input.frameTimestampMs).toBeGreaterThan(0)
  })

  it('유효한 값이 그대로 전달된다', () => {
    const landmarks = [{ x: 0.5, y: 0.5 }]
    const input = createMeasurementInput({
      filteredLandmarks: landmarks,
      userHeightCm: 175,
      userWeightKg: 70,
      videoWidth: 1280,
      videoHeight: 720,
      frameTimestampMs: 1000,
    })
    expect(input.filteredLandmarks).toBe(landmarks)
    expect(input.userHeightCm).toBe(175)
    expect(input.userWeightKg).toBe(70)
    expect(input.videoWidth).toBe(1280)
    expect(input.videoHeight).toBe(720)
    expect(input.frameTimestampMs).toBe(1000)
  })

  it('잘못된 숫자 값은 null로 정규화된다', () => {
    const input = createMeasurementInput({
      userHeightCm: -10,
      userWeightKg: NaN,
      videoWidth: Infinity,
    })
    expect(input.userHeightCm).toBeNull()
    expect(input.userWeightKg).toBeNull()
    expect(input.videoWidth).toBeNull()
  })
})

// ─── createMeasurementResult ───

describe('createMeasurementResult', () => {
  const VALID_RESULT = {
    shoulder_width_cm: 45,
    chest_circumference_cm: 96,
    waist_circumference_cm: 80,
    hip_circumference_cm: 98,
    height_cm: 175,
    arm_length_left_cm: 58,
    arm_length_right_cm: 57,
    inseam_left_cm: 78,
    inseam_right_cm: 77,
    torso_length_cm: 42,
    neck_to_hip_cm: 55,
    chest_depth_cm: null as number | null,
    waist_depth_cm: null as number | null,
    hip_depth_cm: null as number | null,
    chest_width_cm: null as number | null,
    waist_width_cm: null as number | null,
    hip_width_cm: null as number | null,
    shoulder_slope_deg: null as number | null,
    measurement_method: 'silhouette_bmi' as const,
    accuracy_grade: 'standard' as const,
    confidence_score: 0.85,
    timestamp_ms: 1000,
  }

  it('유효한 값이 그대로 보존된다', () => {
    const result = createMeasurementResult(VALID_RESULT)
    for (const field of MEASUREMENT_FIELDS) {
      expect(result[field as keyof typeof result]).toBe(VALID_RESULT[field as keyof typeof VALID_RESULT])
    }
    expect(result.measurement_method).toBe('silhouette_bmi')
    expect(result.accuracy_grade).toBe('standard')
    expect(result.confidence_score).toBe(0.85)
    expect(result.timestamp_ms).toBe(1000)
  })

  it('빈 인자로 호출 시 측정치는 null, 메타데이터는 기본값', () => {
    const result = createMeasurementResult()
    for (const field of MEASUREMENT_FIELDS) {
      expect(result[field as keyof typeof result]).toBeNull()
    }
    expect(result.measurement_method).toBeNull()
    expect(result.accuracy_grade).toBe('estimate')
    expect(result.confidence_score).toBe(0)
    expect(result.timestamp_ms).toBeGreaterThan(0)
  })

  it('confidence_score가 0~0.99 범위로 클램핑된다', () => {
    expect(createMeasurementResult({ confidence_score: 1.5 }).confidence_score).toBe(0.99)
    expect(createMeasurementResult({ confidence_score: -0.5 }).confidence_score).toBe(0)
    expect(createMeasurementResult({ confidence_score: 0.5 }).confidence_score).toBe(0.5)
  })

  it('잘못된 measurement_method는 null로 정규화된다', () => {
    expect(
      createMeasurementResult({ measurement_method: 'invalid' as unknown as MeasurementResult['measurement_method'] }).measurement_method,
    ).toBeNull()
    expect(
      createMeasurementResult({ measurement_method: '' as unknown as MeasurementResult['measurement_method'] }).measurement_method,
    ).toBeNull()
  })

  it('잘못된 accuracy_grade는 estimate로 정규화된다', () => {
    expect(
      createMeasurementResult({ accuracy_grade: 'invalid' as unknown as MeasurementResult['accuracy_grade'] }).accuracy_grade,
    ).toBe('estimate')
    expect(
      createMeasurementResult({ accuracy_grade: 'reject' as unknown as MeasurementResult['accuracy_grade'] }).accuracy_grade,
    ).toBe('estimate')
  })

  it('0 이하 측정치는 null로 정규화된다', () => {
    const result = createMeasurementResult({ shoulder_width_cm: 0, chest_circumference_cm: -5 })
    expect(result.shoulder_width_cm).toBeNull()
    expect(result.chest_circumference_cm).toBeNull()
  })
})

// ─── pickLowerAccuracyGrade ───

describe('pickLowerAccuracyGrade', () => {
  it('standard + standard = standard', () => {
    expect(pickLowerAccuracyGrade('standard', 'standard')).toBe('standard')
  })

  it('standard + estimate = estimate', () => {
    expect(pickLowerAccuracyGrade('standard', 'estimate')).toBe('estimate')
  })

  it('estimate + standard = estimate', () => {
    expect(pickLowerAccuracyGrade('estimate', 'standard')).toBe('estimate')
  })

  it('estimate + estimate = estimate', () => {
    expect(pickLowerAccuracyGrade('estimate', 'estimate')).toBe('estimate')
  })

  it('잘못된 값은 estimate로 처리된다', () => {
    expect(pickLowerAccuracyGrade('invalid', 'standard')).toBe('estimate')
    expect(pickLowerAccuracyGrade('standard', null)).toBe('estimate')
  })
})

// ─── validateMeasurementResult ───

describe('validateMeasurementResult', () => {
  const VALID_RESULT = {
    shoulder_width_cm: 45,
    chest_circumference_cm: 96,
    waist_circumference_cm: 80,
    hip_circumference_cm: 98,
    height_cm: 175,
    arm_length_left_cm: 58,
    arm_length_right_cm: 57,
    inseam_left_cm: 78,
    inseam_right_cm: 77,
    torso_length_cm: 42,
    neck_to_hip_cm: 55,
    chest_depth_cm: null as number | null,
    waist_depth_cm: null as number | null,
    hip_depth_cm: null as number | null,
    chest_width_cm: null as number | null,
    waist_width_cm: null as number | null,
    hip_width_cm: null as number | null,
    shoulder_slope_deg: null as number | null,
    measurement_method: 'silhouette_bmi' as const,
    accuracy_grade: 'standard' as const,
    confidence_score: 0.85,
    timestamp_ms: 1000,
  }

  it('유효한 결과는 valid=true', () => {
    const { valid, missingFields, invalidFields } = validateMeasurementResult(VALID_RESULT)
    expect(valid).toBe(true)
    expect(missingFields).toHaveLength(0)
    expect(invalidFields).toHaveLength(0)
  })

  it('null 입력은 valid=false + 전체 필드 missing', () => {
    const { valid, missingFields } = validateMeasurementResult(null)
    expect(valid).toBe(false)
    expect(missingFields).toHaveLength(11)
  })

  it('측정치 누락은 missingFields에 포함된다', () => {
    const partial: Partial<typeof VALID_RESULT> = { ...VALID_RESULT }
    delete partial.shoulder_width_cm
    delete partial.height_cm
    const result = validateMeasurementResult({ ...partial, shoulder_width_cm: null } as MeasurementResult)
    expect(result.valid).toBe(false)
    expect(result.missingFields).toContain('shoulder_width_cm')
    expect(result.missingFields).toContain('height_cm')
  })

  it('0 이하 측정치는 invalidFields에 포함된다', () => {
    const result = validateMeasurementResult({ ...VALID_RESULT, shoulder_width_cm: 0 })
    expect(result.valid).toBe(false)
    expect(result.invalidFields).toContain('shoulder_width_cm')
  })

  it('잘못된 measurement_method는 invalidFields에 포함된다', () => {
    const result = validateMeasurementResult({
      ...VALID_RESULT,
      measurement_method: 'bad' as unknown as MeasurementResult['measurement_method'],
    })
    expect(result.valid).toBe(false)
    expect(result.invalidFields).toContain('measurement_method')
  })

  it('잘못된 accuracy_grade는 invalidFields에 포함된다', () => {
    const result = validateMeasurementResult({
      ...VALID_RESULT,
      accuracy_grade: 'reject' as unknown as MeasurementResult['accuracy_grade'],
    })
    expect(result.valid).toBe(false)
    expect(result.invalidFields).toContain('accuracy_grade')
  })

  it('범위 밖 confidence_score는 invalidFields에 포함된다', () => {
    const result = validateMeasurementResult({ ...VALID_RESULT, confidence_score: 1.5 })
    expect(result.valid).toBe(false)
    expect(result.invalidFields).toContain('confidence_score')
  })
})
