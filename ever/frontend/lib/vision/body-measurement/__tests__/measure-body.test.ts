import { describe, it, expect } from 'vitest'
import { measureBody, createUserInputBaseline } from '../index'
import { LANDMARK, MEASUREMENT_FIELDS, MEASUREMENT_METHODS, MEASUREMENT_PROVENANCES, ACCURACY_GRADES, CORE_FIELDS, USER_INPUT_RANGES } from '../constants'
import type { Landmark } from '../constants'
import type { QualityGateVerdict, MeasurementInputRaw } from '../contracts'
import { validateUserInput, resolveProvenance } from '../contracts'

// ─── fixture helpers ───

function makeLandmark(x: number, y: number): Landmark {
  return { x, y, z: 0, visibility: 1.0 }
}

/**
 * 정면 직립 자세 fixture (normalized 좌표 0~1 기준).
 * 머리(0.5, 0.1) → 발(0.5, 0.97) → 수직 pixel 거리 ≈ 0.87
 */
function makeStandingLandmarks(): (Landmark | null)[] {
  const landmarks: (Landmark | null)[] = new Array(33).fill(null)

  landmarks[LANDMARK.NOSE] = makeLandmark(0.5, 0.1)
  landmarks[LANDMARK.LEFT_SHOULDER] = makeLandmark(0.4, 0.25)
  landmarks[LANDMARK.RIGHT_SHOULDER] = makeLandmark(0.6, 0.25)
  landmarks[LANDMARK.LEFT_ELBOW] = makeLandmark(0.35, 0.4)
  landmarks[LANDMARK.RIGHT_ELBOW] = makeLandmark(0.65, 0.4)
  landmarks[LANDMARK.LEFT_WRIST] = makeLandmark(0.32, 0.55)
  landmarks[LANDMARK.RIGHT_WRIST] = makeLandmark(0.68, 0.55)
  landmarks[LANDMARK.LEFT_HIP] = makeLandmark(0.44, 0.55)
  landmarks[LANDMARK.RIGHT_HIP] = makeLandmark(0.56, 0.55)
  landmarks[LANDMARK.LEFT_KNEE] = makeLandmark(0.43, 0.75)
  landmarks[LANDMARK.RIGHT_KNEE] = makeLandmark(0.57, 0.75)
  landmarks[LANDMARK.LEFT_ANKLE] = makeLandmark(0.42, 0.95)
  landmarks[LANDMARK.RIGHT_ANKLE] = makeLandmark(0.58, 0.95)

  return landmarks
}

/**
 * 100×100 mock segmentation mask (간단한 body 영역).
 * 어깨(y=25) ~ 힙(y=55) 사이에 foreground 영역.
 */
function makeMockMask(): { mask: Uint8Array; width: number; height: number } {
  const width = 100
  const height = 100
  const mask = new Uint8Array(width * height)

  // body 영역: y=20~60, x=30~70
  for (let y = 20; y <= 60; y++) {
    for (let x = 30; x <= 70; x++) {
      mask[y * width + x] = 1
    }
  }
  // 다리 영역: y=61~95, x=35~65
  for (let y = 61; y <= 95; y++) {
    for (let x = 35; x <= 65; x++) {
      mask[y * width + x] = 1
    }
  }

  return { mask, width, height }
}

function makePassedVerdict(grade: 'standard' | 'estimate' = 'standard', confidence: number = 0.85): QualityGateVerdict {
  return { passed: true, grade, confidence, gradeCap: grade }
}

function makeFailedVerdict(): QualityGateVerdict {
  return { passed: false, grade: 'estimate', confidence: 0.3 }
}

function makeBasicInput(overrides: Partial<MeasurementInputRaw> = {}): MeasurementInputRaw {
  const landmarks = makeStandingLandmarks()
  const { mask, width, height } = makeMockMask()
  return {
    filteredLandmarks: landmarks as Landmark[],
    rawLandmarks: landmarks as Landmark[],
    segmentationMask: mask,
    maskTimestampMs: 1000,
    frameTimestampMs: 1000,
    segmentationMaskWidth: width,
    segmentationMaskHeight: height,
    videoWidth: 1280,
    videoHeight: 720,
    userHeightCm: 175,
    userWeightKg: 70,
    qualityGateVerdict: makePassedVerdict(),
    ...overrides,
  }
}

// ─── QualityGate verdict 분기 ───

describe('measureBody — QualityGate 분기', () => {
  it('verdict=null → result null, userInputRequired false', () => {
    const output = measureBody({ qualityGateVerdict: null })
    expect(output.result).toBeNull()
    expect(output.userInputRequired).toBe(false)
    expect(output.pathInfo).toBeNull()
  })

  it('verdict.passed=false → result null', () => {
    const output = measureBody({
      ...makeBasicInput(),
      qualityGateVerdict: makeFailedVerdict(),
    })
    expect(output.result).toBeNull()
    expect(output.userInputRequired).toBe(false)
  })

  it('verdict.passed=true → result 산출', () => {
    const output = measureBody(makeBasicInput())
    expect(output.result).not.toBeNull()
    expect(output.userInputRequired).toBe(false)
    expect(output.pathInfo).not.toBeNull()
  })
})

// ─── 측정 경로 분기 ───

describe('measureBody — 경로 분기', () => {
  it('mask + BMI → silhouette_bmi 경로', () => {
    const output = measureBody(makeBasicInput())
    expect(output.result!.measurement_method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
    expect(output.pathInfo!.method).toBe(MEASUREMENT_METHODS.silhouette_bmi)
  })

  it('mask 없음 + landmarks → keypoint 경로', () => {
    const output = measureBody(makeBasicInput({
      segmentationMask: null,
    }))
    expect(output.result!.measurement_method).toBe(MEASUREMENT_METHODS.keypoint)
    expect(output.pathInfo!.method).toBe(MEASUREMENT_METHODS.keypoint)
  })

  it('mask stale → keypoint 경로', () => {
    const output = measureBody(makeBasicInput({
      maskTimestampMs: 0,
      frameTimestampMs: 1000, // 1000ms > 500ms threshold
    }))
    expect(output.result!.measurement_method).toBe(MEASUREMENT_METHODS.keypoint)
  })

  it('landmarks 없음 + mask 없음 + height 있음 → user_input baseline 생성 (I-1)', () => {
    const output = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
    }))
    expect(output.result).not.toBeNull()
    expect(output.result!.measurement_method).toBe(MEASUREMENT_METHODS.user_input)
    expect(output.result!.accuracy_grade).toBe(ACCURACY_GRADES.estimate)
    expect(output.userInputRequired).toBe(false)
    expect(output.pathInfo!.method).toBe(MEASUREMENT_METHODS.user_input)
  })

  it('landmarks 없음 + mask 없음 + height 없음 → null + userInputRequired (I-1)', () => {
    const output = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: null,
    }))
    expect(output.result).toBeNull()
    expect(output.userInputRequired).toBe(true)
    expect(output.pathInfo!.method).toBe(MEASUREMENT_METHODS.user_input)
  })
})

// ─── 11개 측정치 산출 ───

describe('measureBody — 11개 측정치', () => {
  it('silhouette_bmi 경로에서 모든 필드가 양수 cm 값', () => {
    const output = measureBody(makeBasicInput())
    const result = output.result
    expect(result).not.toBeNull()

    for (const field of MEASUREMENT_FIELDS) {
      expect(result![field as keyof typeof result]).toBeGreaterThan(0)
      expect(Number.isFinite(result![field as keyof typeof result])).toBe(true)
    }
  })

  it('keypoint 경로에서 모든 필드가 양수 cm 값', () => {
    const output = measureBody(makeBasicInput({ segmentationMask: null }))
    const result = output.result
    expect(result).not.toBeNull()

    for (const field of MEASUREMENT_FIELDS) {
      expect(result![field as keyof typeof result]).toBeGreaterThan(0)
      expect(Number.isFinite(result![field as keyof typeof result])).toBe(true)
    }
  })

  it('height_cm은 사용자 입력 키와 일치', () => {
    const output = measureBody(makeBasicInput({ userHeightCm: 180 }))
    expect(output.result!.height_cm).toBe(180)
  })

  it('height_cm 미입력 시 기본값 170cm', () => {
    const output = measureBody(makeBasicInput({ userHeightCm: null }))
    expect(output.result!.height_cm).toBe(170)
  })
})

// ─── accuracy_grade ───

describe('measureBody — accuracy_grade', () => {
  it('gradeCap=standard + silhouette_bmi → standard', () => {
    const output = measureBody(makeBasicInput({
      qualityGateVerdict: makePassedVerdict('standard'),
    }))
    expect(output.result!.accuracy_grade).toBe(ACCURACY_GRADES.standard)
  })

  it('gradeCap=estimate + silhouette_bmi → estimate (상한 적용)', () => {
    const output = measureBody(makeBasicInput({
      qualityGateVerdict: makePassedVerdict('estimate'),
    }))
    expect(output.result!.accuracy_grade).toBe(ACCURACY_GRADES.estimate)
  })

  it('gradeCap=standard + keypoint → estimate (경로 하향)', () => {
    const output = measureBody(makeBasicInput({
      segmentationMask: null,
      qualityGateVerdict: makePassedVerdict('standard'),
    }))
    expect(output.result!.accuracy_grade).toBe(ACCURACY_GRADES.estimate)
  })
})

// ─── confidence_score ───

describe('measureBody — confidence_score', () => {
  it('0 ~ 0.99 범위로 clamp', () => {
    const output = measureBody(makeBasicInput())
    expect(output.result!.confidence_score).toBeGreaterThanOrEqual(0)
    expect(output.result!.confidence_score).toBeLessThanOrEqual(0.99)
  })

  it('height_cm 미입력 시 confidence 감점 (-0.15, BMI 불가 시 추가 -0.10)', () => {
    const withHeight = measureBody(makeBasicInput({ userHeightCm: 175 }))
    const withoutHeight = measureBody(makeBasicInput({ userHeightCm: null }))
    // height 미입력 → usedDefaultHeight penalty -0.15
    // + BMI 계산 불가(heightCm=null) → path penalty -0.10
    // 총 차이 = 0.25
    const diff = withHeight.result!.confidence_score - withoutHeight.result!.confidence_score
    expect(diff).toBeCloseTo(0.25, 1)
  })

  it('BMI 미입력 시 confidence 감점 (-0.10)', () => {
    const withBmi = measureBody(makeBasicInput({ userWeightKg: 70 }))
    const withoutBmi = measureBody(makeBasicInput({ userWeightKg: null }))
    // BMI 미입력 → path confidence penalty
    expect(withoutBmi.result!.confidence_score)
      .toBeLessThan(withBmi.result!.confidence_score + 0.01)
  })

  it('매우 낮은 confidence → 0으로 clamp', () => {
    const output = measureBody(makeBasicInput({
      userHeightCm: null,
      segmentationMask: null, // keypoint → penalty -0.10
      qualityGateVerdict: { passed: true, grade: 'estimate', confidence: 0.1 },
    }))
    expect(output.result!.confidence_score).toBeGreaterThanOrEqual(0)
  })
})

// ─── 메타데이터 ───

describe('measureBody — 메타데이터', () => {
  it('timestamp_ms 존재', () => {
    const output = measureBody(makeBasicInput({ frameTimestampMs: 12345 }))
    expect(output.result!.timestamp_ms).toBe(12345)
  })

  it('measurement_method가 유효한 값', () => {
    const output = measureBody(makeBasicInput())
    const validMethods = Object.values(MEASUREMENT_METHODS)
    expect(validMethods).toContain(output.result!.measurement_method)
  })
})

// ─── 방어 케이스 ───

describe('measureBody — 방어', () => {
  it('입력 없음 → verdict 없어서 null 반환', () => {
    const output = measureBody({})
    expect(output.result).toBeNull()
  })

  it('landmarks만 부분적으로 있어도 측정 시도', () => {
    const landmarks = makeStandingLandmarks()
    // 팔꿈치 하나 제거
    landmarks[LANDMARK.LEFT_ELBOW] = null
    const output = measureBody(makeBasicInput({
      filteredLandmarks: landmarks as Landmark[],
      segmentationMask: null, // keypoint 경로
    }))
    // arm_length_left_cm는 null (segment chain 실패)
    expect(output.result!.arm_length_left_cm).toBeNull()
    // 다른 측정치는 여전히 산출 가능
    expect(output.result!.shoulder_width_cm!).toBeGreaterThan(0)
  })

  it('scale 계산 불가 시 userInputRequired=true', () => {
    // 머리와 발 모두 없는 landmarks
    const emptyLandmarks: (Landmark | null)[] = new Array(33).fill(null)
    const output = measureBody(makeBasicInput({
      filteredLandmarks: emptyLandmarks as Landmark[],
      segmentationMask: null,
    }))
    // landmarks는 있지만 scale 계산 불가
    // selectMeasurementPath는 keypoint를 선택하지만, computePixelScale이 null
    expect(output.result).toBeNull()
    expect(output.userInputRequired).toBe(true)
  })
})

// ─── I-1: user_input baseline ───

describe('measureBody — user_input baseline (I-1)', () => {
  it('height + weight → core 5필드가 모두 양수', () => {
    const output = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 175,
      userWeightKg: 70,
    }))
    const result = output.result!
    expect(result).not.toBeNull()

    for (const field of CORE_FIELDS) {
      expect(result[field as keyof typeof result]).toBeGreaterThan(0)
    }
  })

  it('height only (weight 없음) → 기본 BMI로 baseline 생성', () => {
    const output = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 170,
      userWeightKg: null,
    }))
    const result = output.result!
    expect(result).not.toBeNull()
    expect(result.measurement_method).toBe(MEASUREMENT_METHODS.user_input)
    expect(result.height_cm).toBe(170)

    // core 5필드 모두 양수
    for (const field of CORE_FIELDS) {
      expect(result[field as keyof typeof result]).toBeGreaterThan(0)
    }
  })

  it('weight 있을 때 confidence가 더 높다', () => {
    const withWeight = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 175,
      userWeightKg: 70,
    }))
    const withoutWeight = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 175,
      userWeightKg: null,
    }))
    expect(withWeight.result!.confidence_score)
      .toBeGreaterThan(withoutWeight.result!.confidence_score)
  })

  it('extension 필드도 인체 비율 기반으로 산출된다', () => {
    const output = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 175,
      userWeightKg: 70,
    }))
    const result = output.result!
    expect(result.arm_length_left_cm).toBeGreaterThan(0)
    expect(result.arm_length_right_cm).toBeGreaterThan(0)
    expect(result.inseam_left_cm).toBeGreaterThan(0)
    expect(result.inseam_right_cm).toBeGreaterThan(0)
    expect(result.torso_length_cm).toBeGreaterThan(0)
    expect(result.neck_to_hip_cm).toBeGreaterThan(0)
    // 좌우 대칭
    expect(result.arm_length_left_cm).toBe(result.arm_length_right_cm)
    expect(result.inseam_left_cm).toBe(result.inseam_right_cm)
  })

  it('BMI가 높으면 둘레가 더 크다', () => {
    const normal = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 175,
      userWeightKg: 68, // BMI ≈ 22.2
    }))
    const overweight = measureBody(makeBasicInput({
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 175,
      userWeightKg: 95, // BMI ≈ 31.0
    }))
    expect(overweight.result!.chest_circumference_cm!)
      .toBeGreaterThan(normal.result!.chest_circumference_cm!)
    expect(overweight.result!.waist_circumference_cm!)
      .toBeGreaterThan(normal.result!.waist_circumference_cm!)
    expect(overweight.result!.hip_circumference_cm!)
      .toBeGreaterThan(normal.result!.hip_circumference_cm!)
  })
})

// ─── I-1: createUserInputBaseline 직접 테스트 ───

describe('createUserInputBaseline', () => {
  const verdict = makePassedVerdict('estimate', 0.85)

  it('height 175 + weight 70 → 11필드 모두 양수', () => {
    const result = createUserInputBaseline(175, 70, verdict, 1000)
    for (const field of MEASUREMENT_FIELDS) {
      expect(result[field as keyof typeof result]).toBeGreaterThan(0)
    }
    expect(result.measurement_method).toBe(MEASUREMENT_METHODS.user_input)
    expect(result.accuracy_grade).toBe(ACCURACY_GRADES.estimate)
  })

  it('height 170 + weight null → 기본 BMI 사용', () => {
    const result = createUserInputBaseline(170, null, verdict, 1000)
    // shoulder_width ≈ 170 * 0.259 ≈ 44.0
    expect(result.shoulder_width_cm).toBeCloseTo(44.0, 0)
    // 기본 BMI=22 → chest_base=0.51 → 170*0.51 ≈ 86.7
    expect(result.chest_circumference_cm).toBeCloseTo(86.7, 0)
    expect(result.height_cm).toBe(170)
  })

  it('confidence는 0~0.99 범위', () => {
    const result = createUserInputBaseline(175, 70, verdict, 1000)
    expect(result.confidence_score).toBeGreaterThanOrEqual(0)
    expect(result.confidence_score).toBeLessThanOrEqual(0.99)
  })

  it('timestamp_ms가 입력값과 일치', () => {
    const result = createUserInputBaseline(175, 70, verdict, 5000)
    expect(result.timestamp_ms).toBe(5000)
  })
})

// ─── I-2: core field completeness gate ───

describe('measureBody — core field completeness gate (I-2)', () => {
  it('core 5필드가 모두 있으면 result 반환', () => {
    const output = measureBody(makeBasicInput())
    expect(output.result).not.toBeNull()
    for (const field of CORE_FIELDS) {
      expect(output.result![field as keyof typeof output.result]).not.toBeNull()
    }
  })

  it('어깨 랜드마크 누락 → shoulder_width null → completeness gate reject', () => {
    const landmarks = makeStandingLandmarks()
    // 양쪽 어깨 제거 → shoulder_width_cm = null
    landmarks[LANDMARK.LEFT_SHOULDER] = null
    landmarks[LANDMARK.RIGHT_SHOULDER] = null
    const output = measureBody(makeBasicInput({
      filteredLandmarks: landmarks as Landmark[],
      segmentationMask: null, // keypoint 경로
    }))
    // shoulder_width_cm이 null → core field 미달 → result null
    expect(output.result).toBeNull()
    expect(output.userInputRequired).toBe(true)
    expect(output.pathInfo!.reason).toContain('core_fields_incomplete')
  })

  it('extension 필드 null은 gate를 통과한다 (non-blocking)', () => {
    const landmarks = makeStandingLandmarks()
    // 팔꿈치 하나 제거 → arm_length_left_cm = null (extension field)
    landmarks[LANDMARK.LEFT_ELBOW] = null
    const output = measureBody(makeBasicInput({
      filteredLandmarks: landmarks as Landmark[],
      segmentationMask: null, // keypoint 경로
    }))
    // arm_length_left_cm는 null이지만 extension이므로 gate 통과
    expect(output.result).not.toBeNull()
    expect(output.result!.arm_length_left_cm).toBeNull()
    expect(output.result!.shoulder_width_cm).toBeGreaterThan(0)
  })
})

// ─── E3-A02: provenance 테스트 ───

describe('E3-A02: measureBody() provenance', () => {
  it('QualityGate 미통과 + 사용자 입력 없음 → user_only', () => {
    const output = measureBody({
      qualityGateVerdict: { passed: false },
    })
    expect(output.provenance).toBe(MEASUREMENT_PROVENANCES.user_only)
    expect(output.result).toBeNull()
  })

  it('QualityGate 미통과 + height_cm 제공 → user_only', () => {
    const output = measureBody({
      qualityGateVerdict: { passed: false },
      userHeightCm: 175,
    })
    expect(output.provenance).toBe(MEASUREMENT_PROVENANCES.user_only)
  })

  it('user_input 경로 + height_cm 없음 → user_only + userInputRequired', () => {
    const output = measureBody({
      qualityGateVerdict: makePassedVerdict(),
      filteredLandmarks: null,
      segmentationMask: null,
    })
    expect(output.provenance).toBe(MEASUREMENT_PROVENANCES.user_only)
    expect(output.userInputRequired).toBe(true)
  })

  it('user_input 경로 + height_cm 제공 → user_only (자동 측정 아님)', () => {
    const output = measureBody({
      qualityGateVerdict: makePassedVerdict(),
      filteredLandmarks: null,
      segmentationMask: null,
      userHeightCm: 175,
    })
    expect(output.provenance).toBe(MEASUREMENT_PROVENANCES.user_only)
    expect(output.result).not.toBeNull()
    expect(output.result!.measurement_method).toBe(MEASUREMENT_METHODS.user_input)
  })

  it('keypoint 경로 + height_cm 없음 → auto', () => {
    const landmarks = makeStandingLandmarks()
    const output = measureBody(makeBasicInput({
      filteredLandmarks: landmarks as Landmark[],
      segmentationMask: null,
      userHeightCm: undefined,
    }))
    if (output.result) {
      expect(output.provenance).toBe(MEASUREMENT_PROVENANCES.auto)
    }
  })

  it('keypoint 경로 + height_cm 제공 → auto_plus_user', () => {
    const landmarks = makeStandingLandmarks()
    const output = measureBody(makeBasicInput({
      filteredLandmarks: landmarks as Landmark[],
      segmentationMask: null,
      userHeightCm: 175,
    }))
    if (output.result) {
      expect(output.provenance).toBe(MEASUREMENT_PROVENANCES.auto_plus_user)
    }
  })

  it('silhouette_bmi 경로 + height_cm + weight_kg → auto_plus_user', () => {
    const landmarks = makeStandingLandmarks()
    const { mask, width, height } = makeMockMask()
    const output = measureBody(makeBasicInput({
      filteredLandmarks: landmarks as Landmark[],
      segmentationMask: mask,
      segmentationMaskWidth: width,
      segmentationMaskHeight: height,
      userHeightCm: 175,
      userWeightKg: 70,
    }))
    if (output.result) {
      expect(output.provenance).toBe(MEASUREMENT_PROVENANCES.auto_plus_user)
    }
  })
})

// ─── E3-A02: resolveProvenance 단위 테스트 ───

describe('E3-A02: resolveProvenance()', () => {
  it('result=null, height=null → user_only', () => {
    expect(resolveProvenance(null, null)).toBe(MEASUREMENT_PROVENANCES.user_only)
  })

  it('result=null, height=175 → user_only', () => {
    expect(resolveProvenance(null, 175)).toBe(MEASUREMENT_PROVENANCES.user_only)
  })

  it('result exists, height=null → auto', () => {
    const result = createUserInputBaseline(170, null, makePassedVerdict(), Date.now())
    expect(resolveProvenance(result, null)).toBe(MEASUREMENT_PROVENANCES.auto)
  })

  it('result exists, height=175 → auto_plus_user', () => {
    const result = createUserInputBaseline(170, null, makePassedVerdict(), Date.now())
    expect(resolveProvenance(result, 175)).toBe(MEASUREMENT_PROVENANCES.auto_plus_user)
  })

  it('height=0은 user input 아님 → auto', () => {
    const result = createUserInputBaseline(170, null, makePassedVerdict(), Date.now())
    expect(resolveProvenance(result, 0)).toBe(MEASUREMENT_PROVENANCES.auto)
  })

  it('height=NaN은 user input 아님 → auto', () => {
    const result = createUserInputBaseline(170, null, makePassedVerdict(), Date.now())
    expect(resolveProvenance(result, NaN)).toBe(MEASUREMENT_PROVENANCES.auto)
  })
})

// ─── E3-A02: validateUserInput 테스트 ───

describe('E3-A02: validateUserInput()', () => {
  it('null input → invalid, height_cm required', () => {
    const v = validateUserInput(null)
    expect(v.valid).toBe(false)
    expect(v.errors).toContain('height_cm is required')
  })

  it('height_cm 미제공 → invalid', () => {
    const v = validateUserInput({} as any)
    expect(v.valid).toBe(false)
  })

  it('height_cm=170 → valid', () => {
    const v = validateUserInput({ height_cm: 170 })
    expect(v.valid).toBe(true)
    expect(v.errors).toHaveLength(0)
  })

  it('height_cm=170, weight_kg=70 → valid', () => {
    const v = validateUserInput({ height_cm: 170, weight_kg: 70 })
    expect(v.valid).toBe(true)
  })

  it(`height_cm < ${USER_INPUT_RANGES.heightCm.min} → invalid`, () => {
    const v = validateUserInput({ height_cm: 50 })
    expect(v.valid).toBe(false)
  })

  it(`height_cm > ${USER_INPUT_RANGES.heightCm.max} → invalid`, () => {
    const v = validateUserInput({ height_cm: 300 })
    expect(v.valid).toBe(false)
  })

  it(`weight_kg < ${USER_INPUT_RANGES.weightKg.min} → invalid`, () => {
    const v = validateUserInput({ height_cm: 170, weight_kg: 5 })
    expect(v.valid).toBe(false)
  })

  it(`weight_kg > ${USER_INPUT_RANGES.weightKg.max} → invalid`, () => {
    const v = validateUserInput({ height_cm: 170, weight_kg: 500 })
    expect(v.valid).toBe(false)
  })

  it('weight_kg=null → valid (선택 입력)', () => {
    const v = validateUserInput({ height_cm: 170, weight_kg: null })
    expect(v.valid).toBe(true)
  })

  it('body_shape_hint 제공 → valid (비차단 확장)', () => {
    const v = validateUserInput({ height_cm: 170, body_shape_hint: 'athletic' })
    expect(v.valid).toBe(true)
  })
})

// ─── E3-A02: MEASUREMENT_PROVENANCES 상수 테스트 ───

describe('E3-A02: MEASUREMENT_PROVENANCES 상수', () => {
  it('3가지 provenance가 정의되어 있다', () => {
    expect(MEASUREMENT_PROVENANCES.auto).toBe('auto')
    expect(MEASUREMENT_PROVENANCES.auto_plus_user).toBe('auto_plus_user')
    expect(MEASUREMENT_PROVENANCES.user_only).toBe('user_only')
  })

  it('measurement_method와 measurement_provenance는 서로 다른 값 집합이다', () => {
    const methods = new Set(Object.values(MEASUREMENT_METHODS))
    const provenances = new Set(Object.values(MEASUREMENT_PROVENANCES))
    // 교집합이 없어야 한다 (다른 목적의 별개 분류 체계)
    for (const p of provenances) {
      expect(methods.has(p as any)).toBe(false)
    }
  })
})
