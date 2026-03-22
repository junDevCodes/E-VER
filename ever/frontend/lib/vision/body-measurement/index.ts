export * from './constants'
export * from './contracts'
export * from './scale-utils'
export * from './measure-linear'
export * from './silhouette-width'
export * from './circumference'
export * from './path-selector'
export * from './smoothing'
export * from './side-pose-detector'

import {
  MEASUREMENT_METHODS,
  MEASUREMENT_PROVENANCES,
  ACCURACY_GRADES,
  LANDMARK,
  CONFIDENCE_PENALTY_NO_HEIGHT,
  CONFIDENCE_PENALTY_USER_INPUT,
  CONFIDENCE_MAX,
  CONFIDENCE_MIN,
  DEFAULT_BMI,
  ANTHROPOMETRIC_RATIOS,
} from './constants'
import type { MeasurementMethod, MeasurementProvenance, AccuracyGrade, Landmark } from './constants'
import { createMeasurementInput, createMeasurementResult, pickLowerAccuracyGrade, validateCoreFields, resolveProvenance } from './contracts'
import type { MeasurementInput, MeasurementResult, MeasurementInputRaw, QualityGateVerdict, SideMeasurementData } from './contracts'
import { computePixelScale } from './scale-utils'
import {
  measureShoulderWidth,
  measureArmLength,
  measureInseam,
  measureTorsoLength,
  measureNeckToHip,
  measureShoulderSlope,
} from './measure-linear'
import {
  extractChestWidth,
  extractWaistWidth,
  extractHipWidth,
} from './silhouette-width'
import { computeCircumference } from './circumference'
import { selectMeasurementPath } from './path-selector'
import type { PathSelectorResult, OcclusionSeverity } from './path-selector'

export interface MeasureBodyOutput {
  result: MeasurementResult | null
  userInputRequired: boolean
  pathInfo: PathSelectorResult | null
  /** E3-A02: 제품 UX 관점의 측정 출처 (auto / auto_plus_user / user_only) */
  provenance: MeasurementProvenance
}

/**
 * 통합 측정 함수.
 * QualityGate 통과 프레임에서 11개 측정치 + metadata를 한 번의 호출로 산출한다.
 *
 * @param rawInput - createMeasurementInput 입력 형식
 * @returns result: MeasurementResult 또는 null, userInputRequired, pathInfo
 */
export function measureBody(rawInput: MeasurementInputRaw): MeasureBodyOutput {
  const input = createMeasurementInput(rawInput)

  // 1. QualityGate verdict 확인
  const verdict = input.qualityGateVerdict
  if (!verdict || verdict.passed !== true) {
    return {
      result: null,
      userInputRequired: false,
      pathInfo: null,
      provenance: resolveProvenance(null, input.userHeightCm),
    }
  }

  // 2. 측정 경로 결정
  const bmi = computeBmi(input.userHeightCm, input.userWeightKg)
  const occlusionSeverity = resolveOcclusionSeverity(verdict)
  const hasSideDepth = hasSideMeasurementData(input.sideMeasurementData)
  const sideData = hasSideDepth ? input.sideMeasurementData : null
  const pathInfo = selectMeasurementPath({
    segmentationMask: input.segmentationMask,
    maskTimestampMs: input.maskTimestampMs,
    frameTimestampMs: input.frameTimestampMs,
    filteredLandmarks: input.filteredLandmarks,
    bmi,
    occlusionSeverity,
    hasSideDepth,
  })

  // user_input 경로: 자동 측정 불가 → height_cm 기반 baseline 생성 (I-1)
  if (pathInfo.method === MEASUREMENT_METHODS.user_input) {
    if (!input.userHeightCm) {
      return {
        result: null,
        userInputRequired: true,
        pathInfo,
        provenance: MEASUREMENT_PROVENANCES.user_only,
      }
    }
    const baseline = createUserInputBaseline(
      input.userHeightCm,
      input.userWeightKg,
      verdict,
      input.frameTimestampMs,
    )
    return {
      result: baseline,
      userInputRequired: false,
      pathInfo,
      provenance: MEASUREMENT_PROVENANCES.user_only,
    }
  }

  // 3. pixel-to-cm 스케일 팩터
  const scaleResult = computePixelScale(input.filteredLandmarks, input.userHeightCm)
  if (!scaleResult) {
    return {
      result: null,
      userInputRequired: true,
      pathInfo: { ...pathInfo, reason: 'scale_computation_failed' },
      provenance: resolveProvenance(null, input.userHeightCm),
    }
  }

  const { scale, heightCm, usedDefaultHeight } = scaleResult

  // 4. 선형 거리 측정 (7개)
  const shoulder_width_cm = measureShoulderWidth(input.filteredLandmarks, scale)
  const arm_length_left_cm = measureArmLength(input.filteredLandmarks, scale, 'left')
  const arm_length_right_cm = measureArmLength(input.filteredLandmarks, scale, 'right')
  const inseam_left_cm = measureInseam(input.filteredLandmarks, scale, 'left')
  const inseam_right_cm = measureInseam(input.filteredLandmarks, scale, 'right')
  const torso_length_cm = measureTorsoLength(input.filteredLandmarks, scale)
  const neck_to_hip_cm = measureNeckToHip(input.filteredLandmarks, scale)

  // 5. 둘레 측정 (3개: chest, waist, hip)
  const method = pathInfo.method

  const chest_circumference_cm = computeCircumferenceForBodyPart(
    input, method, 'chest', scale, bmi, sideData
  )
  const waist_circumference_cm = computeCircumferenceForBodyPart(
    input, method, 'waist', scale, bmi, sideData
  )
  const hip_circumference_cm = computeCircumferenceForBodyPart(
    input, method, 'hip', scale, bmi, sideData
  )

  // 5b. 정면 너비 중간값 (cm) — E3-03 확장 필드
  const chest_width_cm = extractFrontWidthCm(input, 'chest', scale)
  const waist_width_cm = extractFrontWidthCm(input, 'waist', scale)
  const hip_width_cm = extractFrontWidthCm(input, 'hip', scale)

  // 5c. 측면 깊이 값 통과 (이미 cm 단위)
  const chest_depth_cm = sideData?.chest_depth_cm ?? null
  const waist_depth_cm = sideData?.waist_depth_cm ?? null
  const hip_depth_cm = sideData?.hip_depth_cm ?? null

  // 5d. 어깨 기울기
  const shoulder_slope_deg = measureShoulderSlope(input.filteredLandmarks)

  // 6. accuracy_grade = min(gradeCap, pathGrade)
  const gradeCap = verdict.grade ?? verdict.gradeCap ?? pathInfo.grade
  const accuracy_grade = pickLowerAccuracyGrade(gradeCap, pathInfo.grade)

  // 7. confidence_score = clamp(qualityGateConfidence - penalties, 0, 0.99)
  let confidence = verdict.confidence ?? 0.5
  confidence -= pathInfo.confidencePenalty
  if (usedDefaultHeight) {
    confidence -= CONFIDENCE_PENALTY_NO_HEIGHT
  }
  const confidence_score = Math.min(CONFIDENCE_MAX, Math.max(CONFIDENCE_MIN, confidence))

  // 8. MeasurementResult 생성 (18+α 필드)
  const result = createMeasurementResult({
    // 기존 11개
    shoulder_width_cm,
    chest_circumference_cm,
    waist_circumference_cm,
    hip_circumference_cm,
    height_cm: heightCm,
    arm_length_left_cm,
    arm_length_right_cm,
    inseam_left_cm,
    inseam_right_cm,
    torso_length_cm,
    neck_to_hip_cm,
    // E3-03 확장 7개
    chest_depth_cm,
    waist_depth_cm,
    hip_depth_cm,
    chest_width_cm,
    waist_width_cm,
    hip_width_cm,
    shoulder_slope_deg,
    // 메타데이터
    measurement_method: method,
    accuracy_grade,
    confidence_score,
    timestamp_ms: input.frameTimestampMs ?? Date.now(),
  })

  // 9. Core field completeness gate (I-2)
  const coreValidation = validateCoreFields(result)
  if (!coreValidation.valid) {
    return {
      result: null,
      userInputRequired: true,
      pathInfo: { ...pathInfo, reason: `core_fields_incomplete: ${coreValidation.missingFields.join(',')}` },
      provenance: resolveProvenance(null, input.userHeightCm),
    }
  }

  return {
    result,
    userInputRequired: false,
    pathInfo,
    provenance: resolveProvenance(result, input.userHeightCm),
  }
}

// ─── user_input baseline (I-1) ───

/**
 * height_cm + BMI 기반으로 인체 비율 추정 결과를 생성한다.
 * 자동 측정(mask/landmark) 불가 시 structured user_input baseline으로 사용.
 * accuracy_grade는 항상 'estimate'.
 */
export function createUserInputBaseline(
  heightCm: number,
  weightKg: number | null,
  verdict: QualityGateVerdict,
  frameTimestampMs: number | null,
): MeasurementResult {
  const bmi = computeBmi(heightCm, weightKg) ?? DEFAULT_BMI
  const R = ANTHROPOMETRIC_RATIOS

  const shoulder_width_cm = heightCm * R.shoulder_width
  const chest_circumference_cm = heightCm * (R.chest_base + R.chest_bmi_coeff * (bmi - DEFAULT_BMI))
  const waist_circumference_cm = heightCm * (R.waist_base + R.waist_bmi_coeff * (bmi - DEFAULT_BMI))
  const hip_circumference_cm = heightCm * (R.hip_base + R.hip_bmi_coeff * (bmi - DEFAULT_BMI))
  const arm_length_cm = heightCm * R.arm_length
  const inseam_cm = heightCm * R.inseam
  const torso_length_cm = heightCm * R.torso_length
  const neck_to_hip_cm = heightCm * R.neck_to_hip

  let confidence = verdict.confidence ?? 0.3
  confidence -= CONFIDENCE_PENALTY_USER_INPUT
  if (!weightKg) {
    confidence -= 0.10 // BMI 미가용 추가 감점
  }
  const confidence_score = Math.min(CONFIDENCE_MAX, Math.max(CONFIDENCE_MIN, confidence))

  return createMeasurementResult({
    shoulder_width_cm,
    chest_circumference_cm,
    waist_circumference_cm,
    hip_circumference_cm,
    height_cm: heightCm,
    arm_length_left_cm: arm_length_cm,
    arm_length_right_cm: arm_length_cm,
    inseam_left_cm: inseam_cm,
    inseam_right_cm: inseam_cm,
    torso_length_cm,
    neck_to_hip_cm,
    measurement_method: MEASUREMENT_METHODS.user_input,
    accuracy_grade: ACCURACY_GRADES.estimate,
    confidence_score,
    timestamp_ms: frameTimestampMs ?? Date.now(),
  })
}

// ─── internal helpers ───

/**
 * QualityGate verdict에서 occlusion severity를 추출한다.
 * SEVERE_OCCLUSION이 rejectReasons 또는 warnings에 있으면 'severe',
 * PARTIAL_OCCLUSION이면 'partial', 없으면 'none'.
 */
function resolveOcclusionSeverity(verdict: QualityGateVerdict | null): OcclusionSeverity {
  if (!verdict) return 'none'
  const reasons = verdict.rejectReasons || []
  const warnings = verdict.warnings || []
  const all = [...reasons, ...warnings]
  if (all.includes('SEVERE_OCCLUSION')) return 'severe'
  if (all.includes('PARTIAL_OCCLUSION')) return 'partial'
  return 'none'
}

/**
 * 키/몸무게로 BMI를 계산한다.
 */
function computeBmi(heightCm: number | null, weightKg: number | null): number | null {
  if (!heightCm || !weightKg) return null
  if (!Number.isFinite(heightCm) || !Number.isFinite(weightKg)) return null
  if (heightCm <= 0 || weightKg <= 0) return null
  const heightM = heightCm / 100
  return weightKg / (heightM * heightM)
}

/**
 * 경로별로 특정 부위의 둘레를 계산한다.
 * silhouette_depth: 정면 너비(cm) + 측면 깊이(cm) → Ramanujan II
 * silhouette_bmi: mask에서 너비 추출 → BMI factor × scale
 * keypoint: 어깨 너비 pixel 기반 → Ramanujan II
 */
function computeCircumferenceForBodyPart(
  input: MeasurementInput,
  method: MeasurementMethod,
  bodyPart: string,
  scale: number,
  bmi: number | null,
  sideData?: SideMeasurementData | null,
): number | null {
  let widthNorm: number | null = null

  // E3-03: silhouette_depth — 정면 너비(cm) + 측면 깊이(cm)
  if (method === MEASUREMENT_METHODS.silhouette_depth) {
    const frontWidthCm = extractFrontWidthCm(input, bodyPart, scale)
    const depthCm = getSideDepthForPart(sideData, bodyPart)

    if (frontWidthCm !== null && depthCm !== null) {
      return computeCircumference(frontWidthCm, 1.0, method, { bodyPart, depthCm })
    }

    // 측면 depth 미가용 시 silhouette_bmi로 fallback
    return computeCircumferenceForBodyPart(input, MEASUREMENT_METHODS.silhouette_bmi, bodyPart, scale, bmi)
  }

  if (method === MEASUREMENT_METHODS.silhouette_bmi) {
    // silhouette 경로: mask에서 해당 부위 수평 너비 추출 (mask pixel 단위)
    const maskWidthPx = extractBodyPartWidth(input, bodyPart)

    if (maskWidthPx !== null && input.segmentationMaskWidth != null && input.segmentationMaskWidth > 0) {
      // mask pixel → normalized 좌표 변환 (scale과 동일 좌표계)
      widthNorm = maskWidthPx / input.segmentationMaskWidth
      return computeCircumference(widthNorm, scale, method, { bmi, bodyPart })
    }

    // mask에서 너비 추출 실패 시 keypoint fallback
    widthNorm = estimateKeypointWidth(input.filteredLandmarks, bodyPart)
    if (widthNorm !== null) {
      return computeCircumference(widthNorm, scale, MEASUREMENT_METHODS.keypoint, { bmi, bodyPart })
    }
    return null
  }

  // keypoint 경로: 이미 normalized 좌표
  widthNorm = estimateKeypointWidth(input.filteredLandmarks, bodyPart)
  if (widthNorm === null) return null
  return computeCircumference(widthNorm, scale, method, { bmi, bodyPart })
}

/**
 * mask에서 부위별 수평 너비를 추출한다.
 */
function extractBodyPartWidth(input: MeasurementInput, bodyPart: string): number | null {
  const { segmentationMask, segmentationMaskWidth, segmentationMaskHeight, filteredLandmarks } = input
  if (!segmentationMask || !segmentationMaskWidth || !segmentationMaskHeight) return null

  switch (bodyPart) {
    case 'chest':
      return extractChestWidth(segmentationMask, segmentationMaskWidth, segmentationMaskHeight, filteredLandmarks)
    case 'waist':
      return extractWaistWidth(segmentationMask, segmentationMaskWidth, segmentationMaskHeight, filteredLandmarks)
    case 'hip':
      return extractHipWidth(segmentationMask, segmentationMaskWidth, segmentationMaskHeight, filteredLandmarks)
    default:
      return null
  }
}

/**
 * keypoint 기반으로 부위별 pixel 너비를 추정한다.
 * 어깨: L_SHOULDER ↔ R_SHOULDER 거리
 * 가슴/허리/힙: 해당 랜드마크 쌍의 수평 거리
 */
function estimateKeypointWidth(landmarks: Landmark[] | null, bodyPart: string): number | null {
  if (!landmarks) return null

  let a: Landmark | null | undefined
  let b: Landmark | null | undefined
  switch (bodyPart) {
    case 'shoulder':
    case 'chest':
      a = landmarks[LANDMARK.LEFT_SHOULDER]
      b = landmarks[LANDMARK.RIGHT_SHOULDER]
      break
    case 'hip':
      a = landmarks[LANDMARK.LEFT_HIP]
      b = landmarks[LANDMARK.RIGHT_HIP]
      break
    case 'waist': {
      // 허리: 어깨와 힙의 중간 너비 추정
      const shoulderA = landmarks[LANDMARK.LEFT_SHOULDER]
      const shoulderB = landmarks[LANDMARK.RIGHT_SHOULDER]
      const hipA = landmarks[LANDMARK.LEFT_HIP]
      const hipB = landmarks[LANDMARK.RIGHT_HIP]
      if (!shoulderA || !shoulderB || !hipA || !hipB) return null
      const shoulderW = Math.abs(shoulderA.x - shoulderB.x)
      const hipW = Math.abs(hipA.x - hipB.x)
      // 허리는 어깨~힙 너비의 보간 (힙 쪽에서 위로 30%)
      return hipW - (hipW - shoulderW) * 0.30
    }
    default:
      return null
  }

  if (!a || !b) return null
  return Math.abs(a.x - b.x)
}

// ─── E3-03 helpers ───

/**
 * 측면 데이터에서 부위별 깊이(cm)를 가져온다.
 */
function getSideDepthForPart(sideData: SideMeasurementData | null | undefined, bodyPart: string): number | null {
  if (!sideData) return null
  switch (bodyPart) {
    case 'chest': return sideData.chest_depth_cm
    case 'waist': return sideData.waist_depth_cm
    case 'hip': return sideData.hip_depth_cm
    default: return null
  }
}

/**
 * 정면 실루엣에서 부위별 너비를 cm로 변환한다.
 * mask 가용 시 mask 기반, 불가 시 keypoint 기반.
 */
function extractFrontWidthCm(input: MeasurementInput, bodyPart: string, scale: number): number | null {
  if (!Number.isFinite(scale) || scale <= 0) return null

  // mask 기반 시도
  const maskWidthPx = extractBodyPartWidth(input, bodyPart)
  if (maskWidthPx !== null && input.segmentationMaskWidth != null && input.segmentationMaskWidth > 0) {
    const widthNorm = maskWidthPx / input.segmentationMaskWidth
    return widthNorm * scale
  }

  // keypoint 기반 fallback
  const widthNorm = estimateKeypointWidth(input.filteredLandmarks, bodyPart)
  if (widthNorm !== null) {
    return widthNorm * scale
  }

  return null
}

/** 측면 데이터 최대 유효 기간 (ms) — useSideCapture SIDE_DATA_FRESHNESS_MS와 동일 */
const SIDE_DATA_MAX_AGE_MS = 30_000

/**
 * sideMeasurementData에 유효한 depth 값이 하나라도 있고, 만료되지 않았는지 확인한다.
 * useSideCapture의 getter가 이미 만료 체크를 하지만 measureBody()가 직접 호출될 수도 있어
 * 여기서도 한 번 더 방어적으로 검증한다.
 */
function hasSideMeasurementData(sideData: SideMeasurementData | null | undefined): boolean {
  if (!sideData) return false

  if (!Number.isFinite(sideData.timestamp_ms) || sideData.timestamp_ms <= 0) return false

  const age = Date.now() - sideData.timestamp_ms
  if (age < 0 || age > SIDE_DATA_MAX_AGE_MS) return false

  return (
    (sideData.chest_depth_cm !== null && sideData.chest_depth_cm > 0) ||
    (sideData.waist_depth_cm !== null && sideData.waist_depth_cm > 0) ||
    (sideData.hip_depth_cm !== null && sideData.hip_depth_cm > 0)
  )
}
