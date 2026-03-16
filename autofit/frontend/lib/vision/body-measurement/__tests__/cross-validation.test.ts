import { describe, it, expect } from 'vitest'
import { measureBody } from '../index'
import { LANDMARK, MEASUREMENT_FIELDS } from '../constants'
import type { Landmark } from '../constants'
import { computePixelScale } from '../scale-utils'
import { ellipseCircumference, lerpBmiFactor, computeCircumference } from '../circumference'

/**
 * Python fixture 교차 검증.
 * contract_api/service.py 의 측정 로직과 동일한 known input에서
 * 예상 output과 ±1% 이내 일치를 검증한다.
 *
 * fixture 값은 Python `_lerp_bmi_factor`, Ramanujan II, pixel scale 공식의
 * 수동 계산 결과를 기준으로 생성했다.
 */

function makeLandmark(x: number, y: number): Landmark {
  return { x, y, z: 0, visibility: 1.0 }
}

// ─── fixture 1: BMI 22, 170cm, keypoint 경로 ───

describe('cross-validation — fixture 1 (keypoint, BMI 22, 170cm)', () => {
  // 수동 계산 기준:
  // head(0.5, 0.05) ~ feet avg(0.5, 0.95) → pixel height = 0.9
  // scale = 170 / 0.9 ≈ 188.89 cm/normalized_unit
  // shoulder width: |0.38 - 0.62| = 0.24 → 0.24 * 188.89 ≈ 45.33 cm

  const landmarks: (Landmark | null)[] = new Array(33).fill(null)
  landmarks[LANDMARK.NOSE] = makeLandmark(0.5, 0.05)
  landmarks[LANDMARK.LEFT_SHOULDER] = makeLandmark(0.38, 0.22)
  landmarks[LANDMARK.RIGHT_SHOULDER] = makeLandmark(0.62, 0.22)
  landmarks[LANDMARK.LEFT_ELBOW] = makeLandmark(0.33, 0.38)
  landmarks[LANDMARK.RIGHT_ELBOW] = makeLandmark(0.67, 0.38)
  landmarks[LANDMARK.LEFT_WRIST] = makeLandmark(0.30, 0.52)
  landmarks[LANDMARK.RIGHT_WRIST] = makeLandmark(0.70, 0.52)
  landmarks[LANDMARK.LEFT_HIP] = makeLandmark(0.43, 0.52)
  landmarks[LANDMARK.RIGHT_HIP] = makeLandmark(0.57, 0.52)
  landmarks[LANDMARK.LEFT_KNEE] = makeLandmark(0.42, 0.73)
  landmarks[LANDMARK.RIGHT_KNEE] = makeLandmark(0.58, 0.73)
  landmarks[LANDMARK.LEFT_ANKLE] = makeLandmark(0.41, 0.94)
  landmarks[LANDMARK.RIGHT_ANKLE] = makeLandmark(0.59, 0.96)

  const heightCm = 170
  const weightKg = 63.6 // BMI = 63.6 / 1.7^2 ≈ 22.0

  it('pixel scale 계산 정확성', () => {
    const result = computePixelScale(landmarks as Landmark[], heightCm)
    expect(result).not.toBeNull()
    // feet avg y = (0.94 + 0.96) / 2 = 0.95
    // pixel height = |0.95 - 0.05| = 0.9
    // scale = 170 / 0.9 = 188.89
    expect(result!.scale).toBeCloseTo(188.89, 1)
    expect(result!.usedDefaultHeight).toBe(false)
  })

  it('BMI factor (keypoint, BMI 22.0) = 0.88', () => {
    expect(lerpBmiFactor(22.0, 'keypoint')).toBeCloseTo(0.88, 2)
  })

  it('BMI factor (silhouette, BMI 22.0) = 0.91', () => {
    expect(lerpBmiFactor(22.0, 'silhouette')).toBeCloseTo(0.91, 2)
  })

  it('keypoint 경로에서 측정치가 해부학적으로 합리적', () => {
    const output = measureBody({
      filteredLandmarks: landmarks as Landmark[],
      rawLandmarks: landmarks as Landmark[],
      segmentationMask: null, // keypoint 경로 강제
      userHeightCm: heightCm,
      userWeightKg: weightKg,
      frameTimestampMs: 1000,
      qualityGateVerdict: { passed: true, grade: 'standard', confidence: 0.9 },
    })

    const r = output.result
    expect(r).not.toBeNull()

    // 어깨 너비: 0.24 * 188.89 ≈ 45.33cm (±1%)
    expect(r!.shoulder_width_cm).toBeCloseTo(45.33, 0)

    // 키: 170cm (직접 입력)
    expect(r!.height_cm).toBe(170)

    // 해부학적 범위 검증
    expect(r!.shoulder_width_cm!).toBeGreaterThan(35)
    expect(r!.shoulder_width_cm!).toBeLessThan(55)
    expect(r!.torso_length_cm!).toBeGreaterThan(25)
    expect(r!.torso_length_cm!).toBeLessThan(70)
    expect(r!.arm_length_left_cm!).toBeGreaterThan(40)
    expect(r!.arm_length_left_cm!).toBeLessThan(85)
    expect(r!.inseam_left_cm!).toBeGreaterThan(55)
    expect(r!.inseam_left_cm!).toBeLessThan(100)
    expect(r!.neck_to_hip_cm!).toBeGreaterThan(r!.torso_length_cm!)
  })
})

// ─── fixture 2: BMI 25, 180cm, silhouette_bmi 경로 ───

describe('cross-validation — fixture 2 (silhouette_bmi, BMI 25, 180cm)', () => {
  const landmarks: (Landmark | null)[] = new Array(33).fill(null)
  landmarks[LANDMARK.NOSE] = makeLandmark(0.5, 0.08)
  landmarks[LANDMARK.LEFT_SHOULDER] = makeLandmark(0.37, 0.23)
  landmarks[LANDMARK.RIGHT_SHOULDER] = makeLandmark(0.63, 0.23)
  landmarks[LANDMARK.LEFT_ELBOW] = makeLandmark(0.32, 0.39)
  landmarks[LANDMARK.RIGHT_ELBOW] = makeLandmark(0.68, 0.39)
  landmarks[LANDMARK.LEFT_WRIST] = makeLandmark(0.29, 0.53)
  landmarks[LANDMARK.RIGHT_WRIST] = makeLandmark(0.71, 0.53)
  landmarks[LANDMARK.LEFT_HIP] = makeLandmark(0.42, 0.53)
  landmarks[LANDMARK.RIGHT_HIP] = makeLandmark(0.58, 0.53)
  landmarks[LANDMARK.LEFT_KNEE] = makeLandmark(0.41, 0.75)
  landmarks[LANDMARK.RIGHT_KNEE] = makeLandmark(0.59, 0.75)
  landmarks[LANDMARK.LEFT_ANKLE] = makeLandmark(0.40, 0.95)
  landmarks[LANDMARK.RIGHT_ANKLE] = makeLandmark(0.60, 0.95)

  // scale = 180 / (0.95 - 0.08) = 180 / 0.87 ≈ 206.90
  const heightCm = 180
  const weightKg = 81 // BMI = 81 / 1.8^2 = 25.0

  // 100×100 mock mask: body y=20~55, x=28~72
  function makeMask(): { data: Uint8Array; w: number; h: number } {
    const w = 100, h = 100
    const data = new Uint8Array(w * h)
    for (let y = 20; y <= 55; y++) {
      for (let x = 28; x <= 72; x++) {
        data[y * w + x] = 1
      }
    }
    for (let y = 56; y <= 95; y++) {
      for (let x = 33; x <= 67; x++) {
        data[y * w + x] = 1
      }
    }
    return { data, w, h }
  }

  it('silhouette_bmi 경로에서 측정치 산출 및 정합성', () => {
    const { data, w, h } = makeMask()
    const output = measureBody({
      filteredLandmarks: landmarks as Landmark[],
      rawLandmarks: landmarks as Landmark[],
      segmentationMask: data,
      maskTimestampMs: 1000,
      frameTimestampMs: 1000,
      segmentationMaskWidth: w,
      segmentationMaskHeight: h,
      videoWidth: 1280,
      videoHeight: 720,
      userHeightCm: heightCm,
      userWeightKg: weightKg,
      qualityGateVerdict: { passed: true, grade: 'standard', confidence: 0.9 },
    })

    const r = output.result
    expect(r).not.toBeNull()
    expect(r!.measurement_method).toBe('silhouette_bmi')
    expect(r!.accuracy_grade).toBe('standard')

    // BMI 25 silhouette factor = 0.92
    expect(lerpBmiFactor(25.0, 'silhouette')).toBeCloseTo(0.92, 2)

    // 모든 필드 양수
    for (const field of MEASUREMENT_FIELDS) {
      expect(r![field as keyof typeof r]).toBeGreaterThan(0)
    }

    // 해부학적 범위 (180cm, BMI 25 기준)
    expect(r!.height_cm).toBe(180)
    expect(r!.shoulder_width_cm!).toBeGreaterThan(40)
    expect(r!.shoulder_width_cm!).toBeLessThan(60)
    expect(r!.chest_circumference_cm!).toBeGreaterThan(50)
    expect(r!.chest_circumference_cm!).toBeLessThan(130)
    expect(r!.waist_circumference_cm!).toBeGreaterThan(50)
    expect(r!.waist_circumference_cm!).toBeLessThan(130)
    expect(r!.hip_circumference_cm!).toBeGreaterThan(50)
    expect(r!.hip_circumference_cm!).toBeLessThan(130)
  })

  it('silhouette_bmi vs keypoint 경로 둘레 차이가 합리적 범위 내', () => {
    const { data, w, h } = makeMask()
    const silhouetteOutput = measureBody({
      filteredLandmarks: landmarks as Landmark[],
      rawLandmarks: landmarks as Landmark[],
      segmentationMask: data,
      maskTimestampMs: 1000,
      frameTimestampMs: 1000,
      segmentationMaskWidth: w,
      segmentationMaskHeight: h,
      userHeightCm: heightCm,
      userWeightKg: weightKg,
      qualityGateVerdict: { passed: true, grade: 'standard', confidence: 0.9 },
    })

    const keypointOutput = measureBody({
      filteredLandmarks: landmarks as Landmark[],
      rawLandmarks: landmarks as Landmark[],
      segmentationMask: null,
      userHeightCm: heightCm,
      userWeightKg: weightKg,
      frameTimestampMs: 1000,
      qualityGateVerdict: { passed: true, grade: 'standard', confidence: 0.9 },
    })

    const sr = silhouetteOutput.result
    const kr = keypointOutput.result
    expect(sr).not.toBeNull()
    expect(kr).not.toBeNull()

    // 선형 거리(어깨, 팔, 인심 등)는 동일 (동일 landmarks 사용)
    expect(sr!.shoulder_width_cm).toBeCloseTo(kr!.shoulder_width_cm!, 1)
    expect(sr!.arm_length_left_cm).toBeCloseTo(kr!.arm_length_left_cm!, 1)

    // 둘레는 경로에 따라 다를 수 있지만 2배 이내
    expect(sr!.chest_circumference_cm! / kr!.chest_circumference_cm!).toBeGreaterThan(0.5)
    expect(sr!.chest_circumference_cm! / kr!.chest_circumference_cm!).toBeLessThan(2.0)
  })
})

// ─── fixture 3: Ramanujan II 원 검증 ───

describe('cross-validation — Ramanujan II 공식 정밀 검증', () => {
  it('원(r=10) → 2πr ≈ 62.832 (Python math.pi * 2 * 10)', () => {
    const result = ellipseCircumference(10, 10)
    expect(result).toBeCloseTo(2 * Math.PI * 10, 2)
  })

  it('타원(a=10, b=5) → 알려진 값 ≈ 48.44', () => {
    // Ramanujan II approximation for a=10, b=5
    // h = ((10-5)/(10+5))^2 = 25/225 = 0.1111
    // C ≈ π(15)(1 + 3*0.1111/(10+√(4-0.3333)))
    // C ≈ π(15)(1.028) ≈ 48.44
    const result = ellipseCircumference(10, 5)
    expect(result).toBeCloseTo(48.44, 0)
  })

  it('BMI 보간 구간 정밀도 (keypoint 20.25 → 0.86)', () => {
    // 18.5~22.0 구간 50% 지점: (20.25 - 18.5) / (22.0 - 18.5) = 1.75/3.5 = 0.5
    // factor = 0.84 + 0.5 * (0.88 - 0.84) = 0.84 + 0.02 = 0.86
    expect(lerpBmiFactor(20.25, 'keypoint')).toBeCloseTo(0.86, 2)
  })

  it('BMI 보간 clamp (bmi=10 → 최소, bmi=50 → 최대)', () => {
    expect(lerpBmiFactor(10, 'silhouette')).toBe(0.88) // 15.0 breakpoint
    expect(lerpBmiFactor(50, 'silhouette')).toBe(0.95) // 40.0 breakpoint
    expect(lerpBmiFactor(10, 'keypoint')).toBe(0.80)
    expect(lerpBmiFactor(50, 'keypoint')).toBe(0.96)
  })
})
