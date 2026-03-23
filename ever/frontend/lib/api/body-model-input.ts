/**
 * Body Model Input Schema — 후속 파트(SAM3DBody 아바타 수정, HW 팀)가 소비하는 표준 인터페이스.
 *
 * measureBody() → MeasurementResult → buildBodyModelInput() 변환 후,
 * SAM3DBody Gradio API 또는 내부 아바타 수정 파이프라인에 전달한다.
 *
 * 모든 단위는 cm / deg. null = 해당 부위 미측정.
 */

// ─── Core Schema ───

export interface BodyModelInput {
  /** 소스 세션 ID */
  session_id: string

  /** 측정 방법 (silhouette_depth | silhouette_bmi | keypoint | user_input) */
  measurement_method: string

  /** 정확도 등급 (premium | standard | estimate) */
  accuracy_grade: string

  /** 신뢰도 (0~0.99) */
  confidence_score: number

  /** 신체 치수 — 기본 11필드 (cm) */
  dimensions: BodyDimensions

  /** 단면 형상 — 확장 7필드 (cm/deg), depth 데이터 존재 시에만 채워짐 */
  cross_sections: CrossSectionData | null
}

export interface BodyDimensions {
  height_cm: number | null
  shoulder_width_cm: number | null
  chest_circumference_cm: number | null
  waist_circumference_cm: number | null
  hip_circumference_cm: number | null
  arm_length_left_cm: number | null
  arm_length_right_cm: number | null
  inseam_left_cm: number | null
  inseam_right_cm: number | null
  torso_length_cm: number | null
  neck_to_hip_cm: number | null
}

export interface CrossSectionData {
  /** 가슴 전후 깊이 (cm) */
  chest_depth_cm: number | null
  /** 허리 전후 깊이 (cm) */
  waist_depth_cm: number | null
  /** 힙 전후 깊이 (cm) */
  hip_depth_cm: number | null
  /** 가슴 정면 너비 (cm) */
  chest_width_cm: number | null
  /** 허리 정면 너비 (cm) */
  waist_width_cm: number | null
  /** 힙 정면 너비 (cm) */
  hip_width_cm: number | null
  /** 어깨 기울기 (deg, 0 = 수평) */
  shoulder_slope_deg: number | null
}

// ─── Builder ───

import type { MeasurementResult } from '../vision/body-measurement/contracts'

/**
 * MeasurementResult를 BodyModelInput으로 변환한다.
 *
 * - 기본 11필드 → dimensions
 * - 확장 7필드 → cross_sections (depth 값이 하나라도 있으면 포함)
 * - 메타 → measurement_method, accuracy_grade, confidence_score
 */
export function buildBodyModelInput(
  result: MeasurementResult,
  sessionId: string,
): BodyModelInput {
  const dimensions: BodyDimensions = {
    height_cm: result.height_cm,
    shoulder_width_cm: result.shoulder_width_cm,
    chest_circumference_cm: result.chest_circumference_cm,
    waist_circumference_cm: result.waist_circumference_cm,
    hip_circumference_cm: result.hip_circumference_cm,
    arm_length_left_cm: result.arm_length_left_cm,
    arm_length_right_cm: result.arm_length_right_cm,
    inseam_left_cm: result.inseam_left_cm,
    inseam_right_cm: result.inseam_right_cm,
    torso_length_cm: result.torso_length_cm,
    neck_to_hip_cm: result.neck_to_hip_cm,
  }

  const hasAnyCrossSection =
    isPositive(result.chest_depth_cm) ||
    isPositive(result.waist_depth_cm) ||
    isPositive(result.hip_depth_cm) ||
    isPositive(result.chest_width_cm) ||
    isPositive(result.waist_width_cm) ||
    isPositive(result.hip_width_cm)

  const cross_sections: CrossSectionData | null = hasAnyCrossSection
    ? {
        chest_depth_cm: result.chest_depth_cm,
        waist_depth_cm: result.waist_depth_cm,
        hip_depth_cm: result.hip_depth_cm,
        chest_width_cm: result.chest_width_cm,
        waist_width_cm: result.waist_width_cm,
        hip_width_cm: result.hip_width_cm,
        shoulder_slope_deg: result.shoulder_slope_deg,
      }
    : null

  return {
    session_id: sessionId,
    measurement_method: result.measurement_method || 'user_input',
    accuracy_grade: result.accuracy_grade || 'estimate',
    confidence_score: result.confidence_score ?? 0,
    dimensions,
    cross_sections,
  }
}

function isPositive(v: number | null | undefined): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}
