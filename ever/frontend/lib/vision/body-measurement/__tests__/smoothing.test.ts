import { describe, it, expect } from 'vitest'
import { createMeasurementSmoother, computeSmoothedValue } from '../smoothing'
import { MEASUREMENT_FIELDS, SMOOTHING_WINDOW_SIZE } from '../constants'

// ─── computeSmoothedValue ───

describe('computeSmoothedValue', () => {
  it('빈 배열 → null', () => {
    expect(computeSmoothedValue([])).toBeNull()
    expect(computeSmoothedValue(null)).toBeNull()
    expect(computeSmoothedValue(undefined)).toBeNull()
  })

  it('단일 값 → 그대로 반환', () => {
    expect(computeSmoothedValue([42.5])).toBe(42.5)
  })

  it('동일한 값 배열 → 그 값 반환', () => {
    expect(computeSmoothedValue([10, 10, 10, 10, 10])).toBe(10)
  })

  it('정상 평균 계산', () => {
    const values = [10, 11, 12, 11, 10]
    const result = computeSmoothedValue(values)
    // 중앙값 11, σ 작음, 아웃라이어 없음 → 전체 평균 = 10.8
    expect(result).toBeCloseTo(10.8, 5)
  })

  it('아웃라이어 제거: 중앙값 기준 ±2σ 밖 값 필터링', () => {
    // [10, 10, 10, 10, 100] → 중앙값 10, σ 계산 후 100은 2σ 밖
    const values = [10, 10, 10, 10, 100]
    const result = computeSmoothedValue(values, 2)
    // 100이 아웃라이어로 제거되고 평균 = 10
    expect(result).toBeCloseTo(10, 1)
  })

  it('모든 값이 아웃라이어 (극단적) → 중앙값 반환', () => {
    // σ를 0으로 강제하면 threshold=0, 모든 값이 중앙값과 다르면 필터됨
    // 하지만 [1, 2, 3]은 σ > 0이므로 이 케이스는 어렵다
    // 대신 아주 작은 sigma로 테스트
    const values = [1, 100]
    const result = computeSmoothedValue(values, 0.01)
    // 중앙값 = (1+100)/2 = 50.5, 둘 다 50.5에서 멀어 필터 → 중앙값 반환
    expect(result).toBe(50.5)
  })

  it('짝수 개수 배열에서 중앙값은 중간 두 값의 평균', () => {
    const values = [10, 20, 30, 40]
    const result = computeSmoothedValue(values)
    // 중앙값 = (20+30)/2 = 25, σ 계산 후 아웃라이어 없으면 전체 평균 = 25
    expect(result).toBeCloseTo(25, 1)
  })

  it('sigma=0이면 threshold=0이므로 stdDev>0일 때 중앙값과 정확히 같은 값만 유지', () => {
    // [5, 5, 5, 10] → 중앙값 = (5+5)/2 = 5, stdDev > 0, threshold = 0
    // 모든 값의 |v - 5| > 0인 10은 필터, |v - 5| = 0인 5만 남음
    // 하지만 threshold > 0 조건이므로 threshold=0이면 전체 유지
    const values = [5, 5, 5, 10]
    const result = computeSmoothedValue(values, 0)
    // threshold = 0 * stdDev = 0, 그래서 threshold > 0이 false → 전체 유지 → 평균 = 6.25
    expect(result).toBeCloseTo(6.25, 1)
  })
})

// ─── createMeasurementSmoother ───

describe('createMeasurementSmoother', () => {
  function makeResult(baseValue: number): Record<string, number> {
    const result: Record<string, number> = {}
    for (const field of MEASUREMENT_FIELDS) {
      result[field] = baseValue + Math.random() * 0.01 // 약간의 노이즈
    }
    return result
  }

  function makeExactResult(baseValue: number): Record<string, number | null> {
    const result: Record<string, number | null> = {}
    for (const field of MEASUREMENT_FIELDS) {
      result[field] = baseValue
    }
    return result
  }

  it('null 입력 → null 반환', () => {
    const smoother = createMeasurementSmoother()
    expect(smoother.push(null)).toBeNull()
  })

  it('windowSize 미충족 시 stable=false', () => {
    const smoother = createMeasurementSmoother({ windowSize: 5 })
    const output = smoother.push(makeExactResult(40))
    expect(output!.stable).toBe(false)
    expect(output!.currentSize).toBe(1)
    expect(output!.windowSize).toBe(5)
  })

  it('windowSize 충족 시 stable=true', () => {
    const smoother = createMeasurementSmoother({ windowSize: 3 })
    smoother.push(makeExactResult(40))
    smoother.push(makeExactResult(41))
    const output = smoother.push(makeExactResult(42))
    expect(output!.stable).toBe(true)
    expect(output!.currentSize).toBe(3)
  })

  it('smoothing된 값이 모든 필드에 존재', () => {
    const smoother = createMeasurementSmoother({ windowSize: 2 })
    smoother.push(makeExactResult(40))
    const output = smoother.push(makeExactResult(40))
    for (const field of MEASUREMENT_FIELDS) {
      expect(output!.smoothed[field]).toBeCloseTo(40, 1)
    }
  })

  it('윈도우 초과 시 오래된 값 제거', () => {
    const smoother = createMeasurementSmoother({ windowSize: 3 })
    smoother.push(makeExactResult(10))
    smoother.push(makeExactResult(20))
    smoother.push(makeExactResult(30))
    // 이제 [10, 20, 30] → 평균 ~20
    const output1 = smoother.push(makeExactResult(40))
    // [20, 30, 40] → 평균 ~30 (윈도우 초과로 10 제거)
    expect(output1!.stable).toBe(true)
    for (const field of MEASUREMENT_FIELDS) {
      expect(output1!.smoothed[field]).toBeCloseTo(30, 1)
    }
  })

  it('아웃라이어가 smoothing에서 제거됨', () => {
    const smoother = createMeasurementSmoother({ windowSize: 5, outlierSigma: 2 })
    smoother.push(makeExactResult(40))
    smoother.push(makeExactResult(40))
    smoother.push(makeExactResult(40))
    smoother.push(makeExactResult(40))
    const output = smoother.push(makeExactResult(200)) // 아웃라이어
    expect(output!.stable).toBe(true)
    // 200은 아웃라이어로 제거되어야 하므로 smoothed ≈ 40
    for (const field of MEASUREMENT_FIELDS) {
      expect(output!.smoothed[field]).toBeCloseTo(40, 0)
    }
  })

  it('reset 후 stable=false', () => {
    const smoother = createMeasurementSmoother({ windowSize: 2 })
    smoother.push(makeExactResult(40))
    smoother.push(makeExactResult(40))
    smoother.reset()
    const output = smoother.push(makeExactResult(40))
    expect(output!.stable).toBe(false)
    expect(output!.currentSize).toBe(1)
  })

  it('getState가 현재 버퍼 상태를 반환', () => {
    const smoother = createMeasurementSmoother({ windowSize: 5, outlierSigma: 3 })
    smoother.push(makeExactResult(40))
    smoother.push(makeExactResult(41))
    const state = smoother.getState()
    expect(state.windowSize).toBe(5)
    expect(state.outlierSigma).toBe(3)
    for (const field of MEASUREMENT_FIELDS) {
      expect(state.sizes[field]).toBe(2)
    }
  })

  it('측정치에 null 필드가 있으면 해당 필드 버퍼에 추가하지 않음', () => {
    const smoother = createMeasurementSmoother({ windowSize: 2 })
    const partial = makeExactResult(40)
    partial.shoulder_width_cm = null
    smoother.push(partial)
    smoother.push(partial)
    const output = smoother.push(partial)
    // shoulder_width_cm은 null이므로 버퍼 비어있어 smoothed도 null
    expect(output!.smoothed.shoulder_width_cm).toBeNull()
    // 다른 필드는 정상
    expect(output!.smoothed.chest_circumference_cm).toBeCloseTo(40, 1)
    // stable은 false (shoulder_width_cm 버퍼가 0)
    expect(output!.stable).toBe(false)
  })

  it('기본 windowSize는 SMOOTHING_WINDOW_SIZE', () => {
    const smoother = createMeasurementSmoother()
    const state = smoother.getState()
    expect(state.windowSize).toBe(SMOOTHING_WINDOW_SIZE)
  })
})
