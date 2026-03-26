import { describe, it, expect } from 'vitest'
import {
  measureBody,
  measureShoulderSlope,
  selectMeasurementPath,
  computeCircumference,
  ellipseCircumference,
  pickLowerAccuracyGrade,
  MEASUREMENT_METHODS,
  ACCURACY_GRADES,
  ACCURACY_GRADE_ORDER,
  LANDMARK,
} from '../index'
import type { MeasurementInputRaw, SideMeasurementData, QualityGateVerdict } from '../contracts'
import type { Landmark } from '../constants'

// ─── 테스트 헬퍼 ───

function makeLandmarks(): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }))

  // 정면 기본 포즈
  lm[LANDMARK.NOSE] = { x: 0.50, y: 0.10, visibility: 0.99 }
  lm[LANDMARK.LEFT_SHOULDER] = { x: 0.35, y: 0.30, visibility: 0.95 }
  lm[LANDMARK.RIGHT_SHOULDER] = { x: 0.65, y: 0.30, visibility: 0.95 }
  lm[LANDMARK.LEFT_ELBOW] = { x: 0.30, y: 0.45, visibility: 0.90 }
  lm[LANDMARK.RIGHT_ELBOW] = { x: 0.70, y: 0.45, visibility: 0.90 }
  lm[LANDMARK.LEFT_WRIST] = { x: 0.28, y: 0.55, visibility: 0.85 }
  lm[LANDMARK.RIGHT_WRIST] = { x: 0.72, y: 0.55, visibility: 0.85 }
  lm[LANDMARK.LEFT_HIP] = { x: 0.40, y: 0.60, visibility: 0.95 }
  lm[LANDMARK.RIGHT_HIP] = { x: 0.60, y: 0.60, visibility: 0.95 }
  lm[LANDMARK.LEFT_KNEE] = { x: 0.40, y: 0.75, visibility: 0.90 }
  lm[LANDMARK.RIGHT_KNEE] = { x: 0.60, y: 0.75, visibility: 0.90 }
  lm[LANDMARK.LEFT_ANKLE] = { x: 0.40, y: 0.90, visibility: 0.85 }
  lm[LANDMARK.RIGHT_ANKLE] = { x: 0.60, y: 0.90, visibility: 0.85 }

  return lm
}

function makeMask(width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height)
  // 몸통 실루엣: 중앙 40%~60%를 foreground로
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const xNorm = x / width
      if (xNorm >= 0.30 && xNorm <= 0.70) {
        mask[y * width + x] = 1
      }
    }
  }
  return mask
}

const PASS_VERDICT: QualityGateVerdict = {
  passed: true,
  grade: 'standard',
  confidence: 0.85,
  rejectReasons: [],
  warnings: [],
}

/** premium 등급이 가능한 고해상도 verdict */
const PREMIUM_VERDICT: QualityGateVerdict = {
  passed: true,
  grade: 'premium',
  confidence: 0.90,
  rejectReasons: [],
  warnings: [],
}

function makeSideData(overrides: Partial<SideMeasurementData> = {}): SideMeasurementData {
  return {
    chest_depth_cm: 22.0,
    waist_depth_cm: 18.0,
    hip_depth_cm: 24.0,
    timestamp_ms: Date.now(),
    ...overrides,
  }
}

// ─── silhouette_depth 경로 선택 ───

describe('E3-03: path selector — silhouette_depth', () => {
  it('mask + sideDepth → silhouette_depth 경로, premium 등급', () => {
    const result = selectMeasurementPath({
      segmentationMask: new Uint8Array([1, 0, 1]),
      maskTimestampMs: 100,
      frameTimestampMs: 100,
      filteredLandmarks: makeLandmarks(),
      bmi: 22,
      hasSideDepth: true,
    })
    expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_depth)
    expect(result.grade).toBe(ACCURACY_GRADES.premium)
    expect(result.confidencePenalty).toBe(0)
  })

  it('mask + hasSideDepth=false → silhouette_bmi 경로 유지', () => {
    const result = selectMeasurementPath({
      segmentationMask: new Uint8Array([1, 0, 1]),
      maskTimestampMs: 100,
      frameTimestampMs: 100,
      filteredLandmarks: makeLandmarks(),
      bmi: 22,
      hasSideDepth: false,
    })
    expect(result.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
    expect(result.grade).toBe(ACCURACY_GRADES.standard)
  })

  it('mask stale + sideDepth → keypoint fallback (mask 신뢰 불가)', () => {
    const result = selectMeasurementPath({
      segmentationMask: new Uint8Array([1, 0, 1]),
      maskTimestampMs: 0,
      frameTimestampMs: 1000,
      filteredLandmarks: makeLandmarks(),
      bmi: 22,
      hasSideDepth: true,
    })
    expect(result.method).toBe(MEASUREMENT_METHODS.keypoint)
  })
})

// ─── computeCircumference — silhouette_depth 경로 ───

describe('E3-03: computeCircumference — silhouette_depth', () => {
  it('정면 너비 + 측면 깊이 → Ramanujan II', () => {
    // 정면 너비 40cm, 측면 깊이 25cm → a=20, b=12.5
    const result = computeCircumference(40, 1.0, 'silhouette_depth', { depthCm: 25 })
    const expected = ellipseCircumference(20, 12.5)
    expect(result).toBeCloseTo(expected, 1)
    expect(result).toBeGreaterThan(90)
    expect(result).toBeLessThan(120)
  })

  it('depthCm=null이면 0 반환', () => {
    const result = computeCircumference(40, 1.0, 'silhouette_depth', { depthCm: null })
    expect(result).toBe(0)
  })

  it('원형 단면(너비=깊이) → 원 둘레에 가까움', () => {
    const diameter = 30
    const result = computeCircumference(diameter, 1.0, 'silhouette_depth', { depthCm: diameter })
    const expectedCircle = Math.PI * diameter
    expect(result).toBeCloseTo(expectedCircle, 0)
  })
})

// ─── measureBody — silhouette_depth 통합 ───

describe('E3-03: measureBody — 정면+측면 결합', () => {
  function makeInput(overrides: Partial<MeasurementInputRaw> = {}): MeasurementInputRaw {
    return {
      filteredLandmarks: makeLandmarks(),
      segmentationMask: makeMask(100, 100),
      maskTimestampMs: 1000,
      frameTimestampMs: 1000,
      segmentationMaskWidth: 100,
      segmentationMaskHeight: 100,
      videoWidth: 1280,
      videoHeight: 720,
      userHeightCm: 175,
      userWeightKg: 70,
      qualityGateVerdict: PASS_VERDICT,
      ...overrides,
    }
  }

  it('sideMeasurementData 없으면 기존 silhouette_bmi 경로', () => {
    const { result, pathInfo } = measureBody(makeInput())
    expect(result).not.toBeNull()
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
    expect(result!.accuracy_grade).toBe(ACCURACY_GRADES.standard)
    expect(result!.chest_depth_cm).toBeNull()
    expect(result!.waist_depth_cm).toBeNull()
    expect(result!.hip_depth_cm).toBeNull()
  })

  it('sideMeasurementData 있으면 silhouette_depth 경로 + premium (gradeCap=premium)', () => {
    const { result, pathInfo } = measureBody(makeInput({
      sideMeasurementData: makeSideData(),
      qualityGateVerdict: PREMIUM_VERDICT,
    }))
    expect(result).not.toBeNull()
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_depth)
    expect(result!.accuracy_grade).toBe(ACCURACY_GRADES.premium)
  })

  it('sideMeasurementData 있어도 gradeCap=standard이면 standard', () => {
    const { result, pathInfo } = measureBody(makeInput({
      sideMeasurementData: makeSideData(),
      qualityGateVerdict: PASS_VERDICT, // grade=standard
    }))
    expect(result).not.toBeNull()
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_depth)
    // gradeCap=standard < pathGrade=premium → standard
    expect(result!.accuracy_grade).toBe(ACCURACY_GRADES.standard)
  })

  it('측면 데이터가 결과에 포함된다', () => {
    const { result } = measureBody(makeInput({
      sideMeasurementData: makeSideData(),
    }))
    expect(result!.chest_depth_cm).toBe(22.0)
    expect(result!.waist_depth_cm).toBe(18.0)
    expect(result!.hip_depth_cm).toBe(24.0)
  })

  it('정면 너비가 결과에 포함된다', () => {
    const { result } = measureBody(makeInput())
    // 정면 실루엣에서 너비 추출 → cm 변환
    expect(result!.chest_width_cm).not.toBeNull()
    expect(result!.waist_width_cm).not.toBeNull()
    expect(result!.hip_width_cm).not.toBeNull()
    expect(result!.chest_width_cm).toBeGreaterThan(0)
  })

  it('shoulder_slope_deg가 산출된다', () => {
    const { result } = measureBody(makeInput())
    expect(result!.shoulder_slope_deg).not.toBeNull()
    // 수평에 가까운 어깨 → 0에 가까운 기울기
    expect(result!.shoulder_slope_deg!).toBeGreaterThanOrEqual(0)
    expect(result!.shoulder_slope_deg!).toBeLessThan(45)
  })

  it('sideMeasurementData에서 일부만 유효해도 hasSideDepth=true', () => {
    const partialSide: SideMeasurementData = {
      chest_depth_cm: 22.0,
      waist_depth_cm: null,
      hip_depth_cm: null,
      timestamp_ms: Date.now(),
    }
    const { result, pathInfo } = measureBody(makeInput({
      sideMeasurementData: partialSide,
    }))
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_depth)
    // 일부 depth가 없는 부위는 silhouette_bmi fallback
    expect(result).not.toBeNull()
  })

  it('빈 sideMeasurementData(전부 null)이면 silhouette_bmi 유지', () => {
    const emptySide: SideMeasurementData = {
      chest_depth_cm: null,
      waist_depth_cm: null,
      hip_depth_cm: null,
      timestamp_ms: Date.now(),
    }
    const { pathInfo } = measureBody(makeInput({
      sideMeasurementData: emptySide,
    }))
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
  })

  it('만료된 sideMeasurementData면 silhouette_bmi로 되돌아가고 depth 필드는 비워야 한다', () => {
    const staleSide = makeSideData({
      timestamp_ms: Date.now() - 30_001,
    })

    const { result, pathInfo } = measureBody(makeInput({
      sideMeasurementData: staleSide,
      qualityGateVerdict: PREMIUM_VERDICT,
    }))

    expect(result).not.toBeNull()
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
    expect(result!.chest_depth_cm).toBeNull()
    expect(result!.waist_depth_cm).toBeNull()
    expect(result!.hip_depth_cm).toBeNull()
  })

  it('유효하지 않은 timestamp_ms는 측면 데이터로 사용하지 않아야 한다', () => {
    const invalidSide = makeSideData({
      timestamp_ms: 0,
    })

    const { result, pathInfo } = measureBody(makeInput({
      sideMeasurementData: invalidSide,
      qualityGateVerdict: PREMIUM_VERDICT,
    }))

    expect(result).not.toBeNull()
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
    expect(result!.chest_depth_cm).toBeNull()
  })
})

// ─── measureShoulderSlope ───

describe('E3-03: measureShoulderSlope', () => {
  it('수평 어깨 → 0에 가까운 기울기', () => {
    const landmarks = makeLandmarks()
    // 양 어깨가 같은 y좌표
    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.3, y: 0.35, visibility: 0.9 }
    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.7, y: 0.35, visibility: 0.9 }
    const slope = measureShoulderSlope(landmarks)
    expect(slope).toBeCloseTo(0, 1)
  })

  it('기울어진 어깨 → 양의 기울기', () => {
    const landmarks = makeLandmarks()
    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.3, y: 0.30, visibility: 0.9 }
    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.7, y: 0.40, visibility: 0.9 }
    const slope = measureShoulderSlope(landmarks)
    expect(slope).not.toBeNull()
    expect(slope!).toBeGreaterThan(5)
    expect(slope!).toBeLessThan(30)
  })

  it('수직 어깨 → 90도에 가까움', () => {
    const landmarks = makeLandmarks()
    landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.5, y: 0.1, visibility: 0.9 }
    landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.5, y: 0.9, visibility: 0.9 }
    const slope = measureShoulderSlope(landmarks)
    expect(slope).toBeCloseTo(90, 0)
  })

  it('landmarks null → null', () => {
    expect(measureShoulderSlope(null)).toBeNull()
  })

  it('어깨 랜드마크 누락 → null', () => {
    const landmarks = makeLandmarks()
    const sparseLandmarks = landmarks as Array<(typeof landmarks)[number] | undefined>
    sparseLandmarks[LANDMARK.LEFT_SHOULDER] = undefined
    expect(measureShoulderSlope(sparseLandmarks as unknown as typeof landmarks)).toBeNull()
  })
})

// ─── accuracy_grade premium ───

describe('E3-03: accuracy_grade — premium', () => {
  it('premium > standard > estimate 순서', () => {
    expect(ACCURACY_GRADE_ORDER.premium).toBeGreaterThan(ACCURACY_GRADE_ORDER.standard)
    expect(ACCURACY_GRADE_ORDER.standard).toBeGreaterThan(ACCURACY_GRADE_ORDER.estimate)
  })

  it('gradeCap=standard, pathGrade=premium → standard', () => {
    expect(pickLowerAccuracyGrade('standard', 'premium')).toBe('standard')
  })

  it('gradeCap=premium, pathGrade=premium → premium', () => {
    expect(pickLowerAccuracyGrade('premium', 'premium')).toBe('premium')
  })
})

// ─── fallback: 측면 실패 → 기존 경로 ───

describe('E3-03: fallback — 측면 실패 시 정면only', () => {
  it('QualityGate reject 시 측면 데이터 무시, user_input 경로', () => {
    const rejectVerdict: QualityGateVerdict = {
      passed: false,
      confidence: 0.3,
      rejectReasons: ['SEVERE_OCCLUSION'],
    }
    const { result, pathInfo } = measureBody({
      filteredLandmarks: makeLandmarks(),
      userHeightCm: 175,
      qualityGateVerdict: rejectVerdict,
      sideMeasurementData: makeSideData(),
    })
    expect(result).toBeNull()
    expect(pathInfo).toBeNull()
  })

  it('silhouette_depth 경로에서 개별 부위 depth null → 해당 부위만 BMI fallback', () => {
    const partialSide: SideMeasurementData = {
      chest_depth_cm: 22.0,
      waist_depth_cm: null,   // waist만 depth 없음
      hip_depth_cm: 24.0,
      timestamp_ms: Date.now(),
    }
    const { result, pathInfo } = measureBody({
      filteredLandmarks: makeLandmarks(),
      segmentationMask: makeMask(100, 100),
      maskTimestampMs: 1000,
      frameTimestampMs: 1000,
      segmentationMaskWidth: 100,
      segmentationMaskHeight: 100,
      userHeightCm: 175,
      userWeightKg: 70,
      qualityGateVerdict: PASS_VERDICT,
      sideMeasurementData: partialSide,
    })
    expect(result).not.toBeNull()
    expect(pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_depth)
    // 모든 둘레가 산출되어야 함 (depth 없는 부위는 BMI fallback)
    expect(result!.chest_circumference_cm).not.toBeNull()
    expect(result!.waist_circumference_cm).not.toBeNull()
    expect(result!.hip_circumference_cm).not.toBeNull()
  })
})
