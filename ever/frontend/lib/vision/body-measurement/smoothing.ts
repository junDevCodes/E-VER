import {
  SMOOTHING_WINDOW_SIZE,
  SMOOTHING_OUTLIER_SIGMA,
  MEASUREMENT_FIELDS,
} from './constants'
import type { MeasurementField } from './constants'

export interface SmootherOptions {
  windowSize?: number
  outlierSigma?: number
}

export interface SmootherOutput {
  smoothed: Record<string, number | null>
  stable: boolean
  windowSize: number
  currentSize: number
}

export interface SmootherState {
  sizes: Record<string, number>
  windowSize: number
  outlierSigma: number
}

export interface MeasurementSmoother {
  push(result: Record<string, unknown> | null | undefined): SmootherOutput | null
  reset(): void
  getState(): SmootherState
}

/**
 * 측정치 temporal smoothing 관리자.
 *
 * - 최근 N프레임(기본 5) 측정치의 이동 평균으로 안정화
 * - 중앙값 기준 ±2σ 벗어나는 프레임은 아웃라이어로 제거
 * - smoothing 윈도우가 가득 찬 경우에만 stable=true
 */
export function createMeasurementSmoother(options: SmootherOptions = {}): MeasurementSmoother {
  const windowSize = options.windowSize ?? SMOOTHING_WINDOW_SIZE
  const outlierSigma = options.outlierSigma ?? SMOOTHING_OUTLIER_SIGMA

  // 각 측정 필드별 최근 값 링 버퍼
  const buffers: Record<string, number[]> = {}
  for (const field of MEASUREMENT_FIELDS) {
    buffers[field] = []
  }

  return {
    /**
     * 새로운 측정 결과를 추가하고 smoothing된 값을 반환한다.
     *
     * @param result - createMeasurementResult() 출력 (11개 측정치 포함)
     * @returns smoothing 결과 또는 null
     */
    push(result: Record<string, unknown> | null | undefined): SmootherOutput | null {
      if (!result) return null

      // 각 필드의 값을 버퍼에 추가
      for (const field of MEASUREMENT_FIELDS) {
        const value = result[field]
        if (value !== null && value !== undefined && Number.isFinite(value) && (value as number) > 0) {
          buffers[field].push(value as number)
          if (buffers[field].length > windowSize) {
            buffers[field].shift()
          }
        }
      }

      // 현재 버퍼 중 가장 작은 길이 (모든 필드가 windowSize 이상이어야 stable)
      const currentSize = Math.min(
        ...MEASUREMENT_FIELDS.map(f => buffers[f].length)
      )
      const stable = currentSize >= windowSize

      // smoothing된 값 계산
      const smoothed: Record<string, number | null> = {}
      for (const field of MEASUREMENT_FIELDS) {
        smoothed[field] = computeSmoothedValue(buffers[field], outlierSigma)
      }

      return { smoothed, stable, windowSize, currentSize }
    },

    /**
     * 버퍼를 초기화한다.
     */
    reset(): void {
      for (const field of MEASUREMENT_FIELDS) {
        buffers[field] = []
      }
    },

    /**
     * 현재 버퍼 상태를 반환한다 (테스트/진단용).
     */
    getState(): SmootherState {
      const sizes: Record<string, number> = {}
      for (const field of MEASUREMENT_FIELDS) {
        sizes[field] = buffers[field].length
      }
      return { sizes, windowSize, outlierSigma }
    },
  }
}

/**
 * 값 배열에서 아웃라이어를 제거하고 평균을 계산한다.
 *
 * 1. 중앙값 계산
 * 2. 표준편차 계산
 * 3. 중앙값 기준 ±(outlierSigma × σ) 범위 밖 값 제거
 * 4. 남은 값의 평균 반환
 *
 * @param values - 측정값 배열
 * @param sigma - 아웃라이어 제거 기준 σ 배수
 * @returns smoothing된 값 또는 null
 */
export function computeSmoothedValue(values: number[] | null | undefined, sigma: number = SMOOTHING_OUTLIER_SIGMA): number | null {
  if (!values || values.length === 0) return null
  if (values.length === 1) return values[0]

  // 중앙값
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]

  // 표준편차 (중앙값 기준)
  const squaredDiffs = values.map(v => (v - median) ** 2)
  const variance = squaredDiffs.reduce((sum, d) => sum + d, 0) / values.length
  const stdDev = Math.sqrt(variance)

  // 아웃라이어 제거: stdDev가 0이면 모든 값이 동일 → 전체 유지
  const threshold = sigma * stdDev
  const filtered = threshold > 0
    ? values.filter(v => Math.abs(v - median) <= threshold)
    : values

  // 필터 후 비어있으면 (극단적 경우) 중앙값 반환
  if (filtered.length === 0) return median

  // 평균
  return filtered.reduce((sum, v) => sum + v, 0) / filtered.length
}
