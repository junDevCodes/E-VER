import {
  BMI_FACTOR_BREAKPOINTS_SILHOUETTE,
  BMI_FACTOR_BREAKPOINTS_KEYPOINT,
  DEFAULT_BMI_CIRCUMFERENCE_FACTOR,
  DEPTH_RATIOS,
  MEASUREMENT_METHODS,
} from './constants'
import type { BodyPart, MeasurementMethod, BmiBreakpoint } from './constants'

// ─── Ramanujan II 타원 둘레 근사 ───

/**
 * Ramanujan II 공식으로 타원 둘레를 근사한다.
 * C ≈ π(a+b)(1 + 3h/(10+√(4-3h)))
 * h = ((a-b)/(a+b))²
 *
 * @param a - 반장축 (cm)
 * @param b - 반단축 (cm)
 * @returns 타원 둘레 (cm), 입력이 유효하지 않으면 0
 */
export function ellipseCircumference(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) return 0
  if (a === 0 && b === 0) return 0
  if (a === 0 || b === 0) return 0

  const sum = a + b
  const diff = a - b
  const h = (diff * diff) / (sum * sum)

  return Math.PI * sum * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)))
}

// ─── BMI 연속 보간 팩터 ───

type PathType = 'silhouette' | 'keypoint'

/**
 * BMI 구간별 선형 보간으로 둘레 보정 계수를 산출한다.
 * Python contract_api/service.py `_lerp_bmi_factor` 포팅.
 *
 * @param bmi - BMI 값
 * @param pathType - 경로 타입에 따른 breakpoint 테이블 선택
 * @returns 보정 계수
 */
export function lerpBmiFactor(bmi: number | null | undefined, pathType: PathType = 'keypoint'): number {
  if (bmi === null || bmi === undefined || !Number.isFinite(bmi)) {
    return DEFAULT_BMI_CIRCUMFERENCE_FACTOR
  }

  const breakpoints: readonly BmiBreakpoint[] = pathType === 'silhouette'
    ? BMI_FACTOR_BREAKPOINTS_SILHOUETTE
    : BMI_FACTOR_BREAKPOINTS_KEYPOINT

  // clamp: BMI가 테이블 범위 밖이면 최소/최대 factor
  if (bmi <= breakpoints[0].bmi) return breakpoints[0].factor
  if (bmi >= breakpoints[breakpoints.length - 1].bmi) return breakpoints[breakpoints.length - 1].factor

  // 구간 찾기 + 선형 보간
  for (let i = 0; i < breakpoints.length - 1; i++) {
    const lo = breakpoints[i]
    const hi = breakpoints[i + 1]
    if (bmi >= lo.bmi && bmi <= hi.bmi) {
      const t = (bmi - lo.bmi) / (hi.bmi - lo.bmi)
      return lo.factor + t * (hi.factor - lo.factor)
    }
  }

  // fallback (도달 불가)
  return DEFAULT_BMI_CIRCUMFERENCE_FACTOR
}

// ─── 경로별 둘레 계산 ───

export interface CircumferenceOptions {
  bmi?: number | null
  bodyPart?: string
  /** E3-03: 측면 깊이 (cm). silhouette_depth 경로에서 사용. */
  depthCm?: number | null
}

/**
 * 정면 너비(pixel)를 기반으로 둘레(cm)를 계산한다.
 *
 * - silhouette_depth: Ramanujan II(a = widthCm/2, b = depthCm/2) — 정면+측면 직접 측정
 * - silhouette_bmi: widthPx × lerpBmiFactor(bmi) × scale
 * - keypoint: Ramanujan II(a = widthPx/2 × scale, b = a × depthRatio)
 *
 * @param widthPx - 정면 너비 (normalized 또는 pixel)
 * @param scale - pixel-to-cm 스케일 팩터
 * @param method - 'silhouette_depth' | 'silhouette_bmi' | 'keypoint'
 * @param options
 * @returns 둘레 (cm), 계산 불가 시 0
 */
export function computeCircumference(widthPx: number, scale: number, method: MeasurementMethod | string, options: CircumferenceOptions = {}): number {
  if (!Number.isFinite(widthPx) || widthPx <= 0) return 0
  if (!Number.isFinite(scale) || scale <= 0) return 0

  const { bmi, bodyPart = 'chest' } = options

  if (method === MEASUREMENT_METHODS.silhouette_depth) {
    // 정면+측면 직접 측정: widthPx는 이미 cm 단위 (정면 너비),
    // depthCm은 옵션으로 받은 측면 깊이 (cm)
    const { depthCm } = options
    if (!depthCm || !Number.isFinite(depthCm) || depthCm <= 0) return 0
    const a = widthPx / 2 // 반장축 (정면 너비/2, cm)
    const b = depthCm / 2 // 반단축 (측면 깊이/2, cm)
    return ellipseCircumference(a, b)
  }

  if (method === MEASUREMENT_METHODS.silhouette_bmi) {
    const factor = lerpBmiFactor(bmi, 'silhouette')
    return widthPx * factor * scale
  }

  if (method === MEASUREMENT_METHODS.keypoint) {
    const depthRatios: Record<string, number> = DEPTH_RATIOS
    const depthRatio = depthRatios[bodyPart] ?? depthRatios.chest
    const a = (widthPx / 2) * scale
    const b = a * depthRatio
    return ellipseCircumference(a, b)
  }

  return 0
}
