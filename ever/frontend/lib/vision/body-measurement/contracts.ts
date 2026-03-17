import {
  MEASUREMENT_METHODS,
  ACCURACY_GRADES,
  ACCURACY_GRADE_ORDER,
  MEASUREMENT_PROVENANCES,
  CONFIDENCE_MAX,
  CONFIDENCE_MIN,
  MEASUREMENT_FIELDS,
  EXTENDED_MEASUREMENT_FIELDS,
  CORE_FIELDS,
  USER_INPUT_RANGES,
} from './constants'
import type { MeasurementMethod, AccuracyGrade, MeasurementProvenance, MeasurementField, ExtendedMeasurementField, CoreField, Landmark } from './constants'

// ─── validation helpers ───

function normalizeFiniteNumber(value: unknown, fallback: number | null = null): number | null {
  return Number.isFinite(value) ? (value as number) : fallback
}

function normalizePositiveNumber(value: unknown, fallback: number | null = null): number | null {
  const parsed = normalizeFiniteNumber(value, fallback)
  return parsed !== null && parsed > 0 ? parsed : fallback
}

function normalizeNonNegativeNumber(value: unknown, fallback: number | null = null): number | null {
  const parsed = normalizeFiniteNumber(value, fallback)
  return parsed !== null && parsed >= 0 ? parsed : fallback
}

function clampConfidence(value: unknown): number {
  const parsed = normalizeFiniteNumber(value, 0) ?? 0
  return Math.min(CONFIDENCE_MAX, Math.max(CONFIDENCE_MIN, parsed))
}

const VALID_METHODS = new Set<string>(Object.values(MEASUREMENT_METHODS))
const VALID_GRADES = new Set<string>(Object.values(ACCURACY_GRADES))

function normalizeMeasurementMethod(value: unknown): MeasurementMethod | null {
  return VALID_METHODS.has(value as string) ? (value as MeasurementMethod) : null
}

function normalizeAccuracyGrade(value: unknown, fallback: AccuracyGrade = ACCURACY_GRADES.estimate): AccuracyGrade {
  return VALID_GRADES.has(value as string) ? (value as AccuracyGrade) : fallback
}

// ─── QualityGate verdict 타입 ───

/** Minimal verdict shape consumed by measureBody().
 *  Compatible with the full QualityGateVerdict from quality-gate/contracts. */
export interface QualityGateVerdictLike {
  passed: boolean
  grade?: string
  gradeCap?: string
  confidence?: number
  rejectReasons?: string[]
  warnings?: string[]
}
/** @deprecated Use QualityGateVerdictLike — kept for backward compat */
export type QualityGateVerdict = QualityGateVerdictLike

// ─── MeasurementInput ───

// ─── 측면 측정 데이터 (E3-03) ───
// harness가 측면 포즈 캡처 시 저장하고, measureBody()에 전달하는 구조.
export interface SideMeasurementData {
  /** 가슴 높이 측면 깊이 (cm) */
  chest_depth_cm: number | null
  /** 허리 높이 측면 깊이 (cm) */
  waist_depth_cm: number | null
  /** 힙 높이 측면 깊이 (cm) */
  hip_depth_cm: number | null
  /** 측면 캡처 시각 (ms) */
  timestamp_ms: number
}

export interface MeasurementInputRaw {
  filteredLandmarks?: Landmark[] | null
  rawLandmarks?: Landmark[] | null
  segmentationMask?: ArrayLike<number> | null
  maskTimestampMs?: number | null
  frameTimestampMs?: number | null
  segmentationMaskWidth?: number | null
  segmentationMaskHeight?: number | null
  videoWidth?: number | null
  videoHeight?: number | null
  userHeightCm?: number | null
  userWeightKg?: number | null
  qualityGateVerdict?: QualityGateVerdictLike | null
  /** E3-03: 측면 포즈에서 추출한 깊이 데이터 (정면+측면 결합용) */
  sideMeasurementData?: SideMeasurementData | null
}

export interface MeasurementInput {
  filteredLandmarks: Landmark[] | null
  rawLandmarks: Landmark[] | null
  segmentationMask: ArrayLike<number> | null
  maskTimestampMs: number | null
  frameTimestampMs: number | null
  segmentationMaskWidth: number | null
  segmentationMaskHeight: number | null
  videoWidth: number | null
  videoHeight: number | null
  userHeightCm: number | null
  userWeightKg: number | null
  qualityGateVerdict: QualityGateVerdictLike | null
  sideMeasurementData: SideMeasurementData | null
}

/**
 * 측정 함수에 전달할 입력을 정규화한다.
 * QualityGate verdict + per-frame 데이터 + 사용자 입력을 하나로 묶는다.
 */
export function createMeasurementInput(input: MeasurementInputRaw = {}): MeasurementInput {
  return {
    // per-frame 데이터
    filteredLandmarks: input.filteredLandmarks ?? null,
    rawLandmarks: input.rawLandmarks ?? null,
    segmentationMask: input.segmentationMask ?? null,
    maskTimestampMs: normalizeNonNegativeNumber(input.maskTimestampMs),
    frameTimestampMs: normalizeNonNegativeNumber(input.frameTimestampMs, Date.now()),
    segmentationMaskWidth: normalizeNonNegativeNumber(input.segmentationMaskWidth),
    segmentationMaskHeight: normalizeNonNegativeNumber(input.segmentationMaskHeight),
    videoWidth: normalizeNonNegativeNumber(input.videoWidth),
    videoHeight: normalizeNonNegativeNumber(input.videoHeight),

    // 사용자 입력
    userHeightCm: normalizePositiveNumber(input.userHeightCm),
    userWeightKg: normalizePositiveNumber(input.userWeightKg),

    // QualityGate verdict
    qualityGateVerdict: input.qualityGateVerdict ?? null,

    // E3-03: 측면 깊이 데이터
    sideMeasurementData: input.sideMeasurementData ?? null,
  }
}

// ─── MeasurementResult ───

export interface MeasurementResult {
  // 기존 11개 측정치
  shoulder_width_cm: number | null
  chest_circumference_cm: number | null
  waist_circumference_cm: number | null
  hip_circumference_cm: number | null
  height_cm: number | null
  arm_length_left_cm: number | null
  arm_length_right_cm: number | null
  inseam_left_cm: number | null
  inseam_right_cm: number | null
  torso_length_cm: number | null
  neck_to_hip_cm: number | null
  // E3-03: 측면/추가 7개 필드
  chest_depth_cm: number | null
  waist_depth_cm: number | null
  hip_depth_cm: number | null
  chest_width_cm: number | null
  waist_width_cm: number | null
  hip_width_cm: number | null
  shoulder_slope_deg: number | null
  // 메타데이터
  measurement_method: MeasurementMethod | null
  accuracy_grade: AccuracyGrade
  confidence_score: number
  timestamp_ms: number | null
}

/**
 * 측정 결과 계약 객체를 생성한다.
 * 11개 측정치 + measurement_method + accuracy_grade + confidence_score + timestamp_ms.
 */
export function createMeasurementResult(partial: Partial<MeasurementResult> = {}): MeasurementResult {
  return {
    // 기존 11개 측정치 (cm, 양수)
    shoulder_width_cm: normalizePositiveNumber(partial.shoulder_width_cm),
    chest_circumference_cm: normalizePositiveNumber(partial.chest_circumference_cm),
    waist_circumference_cm: normalizePositiveNumber(partial.waist_circumference_cm),
    hip_circumference_cm: normalizePositiveNumber(partial.hip_circumference_cm),
    height_cm: normalizePositiveNumber(partial.height_cm),
    arm_length_left_cm: normalizePositiveNumber(partial.arm_length_left_cm),
    arm_length_right_cm: normalizePositiveNumber(partial.arm_length_right_cm),
    inseam_left_cm: normalizePositiveNumber(partial.inseam_left_cm),
    inseam_right_cm: normalizePositiveNumber(partial.inseam_right_cm),
    torso_length_cm: normalizePositiveNumber(partial.torso_length_cm),
    neck_to_hip_cm: normalizePositiveNumber(partial.neck_to_hip_cm),

    // E3-03: 측면/추가 7개 필드
    chest_depth_cm: normalizePositiveNumber(partial.chest_depth_cm),
    waist_depth_cm: normalizePositiveNumber(partial.waist_depth_cm),
    hip_depth_cm: normalizePositiveNumber(partial.hip_depth_cm),
    chest_width_cm: normalizePositiveNumber(partial.chest_width_cm),
    waist_width_cm: normalizePositiveNumber(partial.waist_width_cm),
    hip_width_cm: normalizePositiveNumber(partial.hip_width_cm),
    shoulder_slope_deg: normalizeNonNegativeNumber(partial.shoulder_slope_deg),

    // 메타데이터
    measurement_method: normalizeMeasurementMethod(partial.measurement_method),
    accuracy_grade: normalizeAccuracyGrade(partial.accuracy_grade),
    confidence_score: clampConfidence(partial.confidence_score),
    timestamp_ms: normalizeNonNegativeNumber(partial.timestamp_ms, Date.now()),
  }
}

// ─── accuracy_grade 비교 유틸 ───

/**
 * 두 accuracy_grade 중 낮은 쪽을 반환한다.
 * min(gradeCap, pathGrade) 계산에 사용.
 */
export function pickLowerAccuracyGrade(left: unknown, right: unknown): AccuracyGrade {
  const normalizedLeft = normalizeAccuracyGrade(left)
  const normalizedRight = normalizeAccuracyGrade(right)

  return ACCURACY_GRADE_ORDER[normalizedLeft] <= ACCURACY_GRADE_ORDER[normalizedRight]
    ? normalizedLeft
    : normalizedRight
}

// ─── field validator ───

export interface ValidationResult {
  valid: boolean
  missingFields: string[]
  invalidFields: string[]
}

/**
 * MeasurementResult가 계약을 만족하는지 검증한다.
 * 반환: { valid: boolean, missingFields: string[], invalidFields: string[] }
 */
export function validateMeasurementResult(result: MeasurementResult | null | undefined): ValidationResult {
  if (!result || typeof result !== 'object') {
    return { valid: false, missingFields: [...MEASUREMENT_FIELDS], invalidFields: [] }
  }

  const missingFields: string[] = []
  const invalidFields: string[] = []

  for (const field of MEASUREMENT_FIELDS) {
    const value = result[field as MeasurementField] as number | null | undefined
    if (value === null || value === undefined) {
      missingFields.push(field)
    } else if (!Number.isFinite(value) || value <= 0) {
      invalidFields.push(field)
    }
  }

  if (!VALID_METHODS.has(result.measurement_method as string)) {
    invalidFields.push('measurement_method')
  }
  if (!VALID_GRADES.has(result.accuracy_grade as string)) {
    invalidFields.push('accuracy_grade')
  }
  if (!Number.isFinite(result.confidence_score) || result.confidence_score < 0 || result.confidence_score > CONFIDENCE_MAX) {
    invalidFields.push('confidence_score')
  }

  return {
    valid: missingFields.length === 0 && invalidFields.length === 0,
    missingFields,
    invalidFields,
  }
}

// ─── core field completeness gate ───

export interface CoreFieldValidation {
  valid: boolean
  missingFields: string[]
}

/**
 * 추천 핵심 필드(core 5)가 모두 non-null 양수인지 검증한다.
 * I-2: measureBody() 반환 직전 호출하여, 미달이면 result를 null로 전환한다.
 */
export function validateCoreFields(result: MeasurementResult | null | undefined): CoreFieldValidation {
  if (!result) {
    return { valid: false, missingFields: [...CORE_FIELDS] }
  }

  const missingFields: string[] = []
  for (const field of CORE_FIELDS) {
    const value = result[field as keyof MeasurementResult]
    if (value === null || value === undefined) {
      missingFields.push(field)
    } else if (typeof value === 'number' && (!Number.isFinite(value) || value <= 0)) {
      missingFields.push(field)
    }
  }

  return { valid: missingFields.length === 0, missingFields }
}

// ─── structured user_input baseline 계약 (E3-A02) ───

/**
 * structured user_input baseline 입력 계약.
 * - height_cm: 필수 (자동 측정 실패 시에도 추천 유지 가능)
 * - weight_kg: 선택 (BMI 기반 정밀 보정에 사용)
 * - body_shape_hint: 확장(비차단), E3-B+ 에서 활용
 */
export interface UserInput {
  height_cm: number
  weight_kg?: number | null
  body_shape_hint?: string | null
}

export interface UserInputValidation {
  valid: boolean
  errors: string[]
}

/**
 * structured user_input의 유효성을 검증한다.
 * height_cm은 필수이며 USER_INPUT_RANGES 범위 내여야 한다.
 * weight_kg은 선택이며, 제공된 경우 범위를 검증한다.
 */
export function validateUserInput(input: Partial<UserInput> | null | undefined): UserInputValidation {
  const errors: string[] = []

  if (!input || input.height_cm === undefined || input.height_cm === null) {
    errors.push('height_cm is required')
    return { valid: false, errors }
  }

  const h = input.height_cm
  if (!Number.isFinite(h) || h < USER_INPUT_RANGES.heightCm.min || h > USER_INPUT_RANGES.heightCm.max) {
    errors.push(`height_cm must be between ${USER_INPUT_RANGES.heightCm.min} and ${USER_INPUT_RANGES.heightCm.max}`)
  }

  if (input.weight_kg != null) {
    const w = input.weight_kg
    if (!Number.isFinite(w) || w < USER_INPUT_RANGES.weightKg.min || w > USER_INPUT_RANGES.weightKg.max) {
      errors.push(`weight_kg must be between ${USER_INPUT_RANGES.weightKg.min} and ${USER_INPUT_RANGES.weightKg.max}`)
    }
  }

  return { valid: errors.length === 0, errors }
}

// ─── measurement_provenance 해석 (E3-A02) ───

const VALID_PROVENANCES = new Set<string>(Object.values(MEASUREMENT_PROVENANCES))

/**
 * 측정 결과와 사용자 입력 상태로 measurement_provenance를 결정한다.
 * - auto: 자동 측정 결과만 사용
 * - auto_plus_user: 자동 측정 + 사용자 입력 병용
 * - user_only: 사용자 입력만으로 추천 유지
 */
export function resolveProvenance(
  measurementResult: MeasurementResult | null,
  userHeightCm: number | null,
): MeasurementProvenance {
  const hasAutoMeasurement = measurementResult !== null
  const hasUserInput = userHeightCm !== null && Number.isFinite(userHeightCm) && userHeightCm > 0

  if (hasAutoMeasurement && hasUserInput) return MEASUREMENT_PROVENANCES.auto_plus_user
  if (hasAutoMeasurement) return MEASUREMENT_PROVENANCES.auto
  return MEASUREMENT_PROVENANCES.user_only
}

export function normalizeMeasurementProvenance(value: unknown): MeasurementProvenance {
  return VALID_PROVENANCES.has(value as string)
    ? (value as MeasurementProvenance)
    : MEASUREMENT_PROVENANCES.user_only
}
