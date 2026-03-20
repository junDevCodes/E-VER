import { describe, it, expect } from 'vitest'
import {
  ellipseCircumference,
  lerpBmiFactor,
  computeCircumference,
} from '../circumference'
import {
  DEFAULT_BMI_CIRCUMFERENCE_FACTOR,
  DEPTH_RATIOS,
} from '../constants'

// ─── ellipseCircumference ───

describe('ellipseCircumference', () => {
  it('원(a=b=r)일 때 2πr에 근사한다', () => {
    const r = 10
    const result = ellipseCircumference(r, r)
    const expected = 2 * Math.PI * r
    // Ramanujan II는 원에서 정확히 2πr
    expect(result).toBeCloseTo(expected, 6)
  })

  it('알려진 타원 둘레 값과 일치한다', () => {
    // a=10, b=5 → known ≈ 48.442 (수치 적분 기준)
    const result = ellipseCircumference(10, 5)
    expect(result).toBeCloseTo(48.442, 1)
  })

  it('a와 b 순서를 바꿔도 동일한 결과를 반환한다', () => {
    expect(ellipseCircumference(10, 5)).toBeCloseTo(ellipseCircumference(5, 10), 10)
  })

  it('a=0이면 0을 반환한다', () => {
    expect(ellipseCircumference(0, 10)).toBe(0)
  })

  it('b=0이면 0을 반환한다', () => {
    expect(ellipseCircumference(10, 0)).toBe(0)
  })

  it('a=0, b=0이면 0을 반환한다', () => {
    expect(ellipseCircumference(0, 0)).toBe(0)
  })

  it('음수 입력이면 0을 반환한다', () => {
    expect(ellipseCircumference(-5, 10)).toBe(0)
    expect(ellipseCircumference(5, -10)).toBe(0)
  })

  it('NaN 입력이면 0을 반환한다', () => {
    expect(ellipseCircumference(NaN, 10)).toBe(0)
    expect(ellipseCircumference(10, NaN)).toBe(0)
  })

  it('Infinity 입력이면 0을 반환한다', () => {
    expect(ellipseCircumference(Infinity, 10)).toBe(0)
  })

  it('매우 편평한 타원(a >> b)에서 양수를 반환한다', () => {
    const result = ellipseCircumference(100, 1)
    expect(result).toBeGreaterThan(0)
  })
})

// ─── lerpBmiFactor ───

describe('lerpBmiFactor', () => {
  // silhouette 경로
  describe('silhouette pathType', () => {
    it('BMI 22.0 breakpoint에서 정확히 0.91을 반환한다', () => {
      expect(lerpBmiFactor(22.0, 'silhouette')).toBe(0.91)
    })

    it('BMI 15.0 breakpoint에서 정확히 0.88을 반환한다', () => {
      expect(lerpBmiFactor(15.0, 'silhouette')).toBe(0.88)
    })

    it('BMI 40.0 breakpoint에서 정확히 0.95를 반환한다', () => {
      expect(lerpBmiFactor(40.0, 'silhouette')).toBe(0.95)
    })

    it('BMI < 15.0 → 최소 factor clamp', () => {
      expect(lerpBmiFactor(10.0, 'silhouette')).toBe(0.88)
    })

    it('BMI > 40.0 → 최대 factor clamp', () => {
      expect(lerpBmiFactor(50.0, 'silhouette')).toBe(0.95)
    })

    it('BMI 18.5~22.0 구간 중간 보간', () => {
      // 18.5→0.90, 22.0→0.91, 중간(20.25)→0.905
      const result = lerpBmiFactor(20.25, 'silhouette')
      expect(result).toBeCloseTo(0.905, 3)
    })
  })

  // keypoint 경로
  describe('keypoint pathType', () => {
    it('BMI 22.0 breakpoint에서 정확히 0.88을 반환한다', () => {
      expect(lerpBmiFactor(22.0, 'keypoint')).toBe(0.88)
    })

    it('BMI 15.0 breakpoint에서 정확히 0.80을 반환한다', () => {
      expect(lerpBmiFactor(15.0, 'keypoint')).toBe(0.80)
    })

    it('BMI 40.0 breakpoint에서 정확히 0.96을 반환한다', () => {
      expect(lerpBmiFactor(40.0, 'keypoint')).toBe(0.96)
    })

    it('BMI < 15.0 → 최소 factor clamp', () => {
      expect(lerpBmiFactor(10.0, 'keypoint')).toBe(0.80)
    })

    it('BMI > 40.0 → 최대 factor clamp', () => {
      expect(lerpBmiFactor(50.0, 'keypoint')).toBe(0.96)
    })

    it('BMI 18.5~22.0 구간 50% 지점 보간 ≈ 0.86', () => {
      // 18.5→0.84, 22.0→0.88, 중간(20.25)→0.86
      const result = lerpBmiFactor(20.25, 'keypoint')
      expect(result).toBeCloseTo(0.86, 2)
    })
  })

  // 기본값
  describe('BMI null/undefined/NaN', () => {
    it('BMI null → DEFAULT_BMI_CIRCUMFERENCE_FACTOR', () => {
      expect(lerpBmiFactor(null)).toBe(DEFAULT_BMI_CIRCUMFERENCE_FACTOR)
    })

    it('BMI undefined → DEFAULT_BMI_CIRCUMFERENCE_FACTOR', () => {
      expect(lerpBmiFactor(undefined)).toBe(DEFAULT_BMI_CIRCUMFERENCE_FACTOR)
    })

    it('BMI NaN → DEFAULT_BMI_CIRCUMFERENCE_FACTOR', () => {
      expect(lerpBmiFactor(NaN)).toBe(DEFAULT_BMI_CIRCUMFERENCE_FACTOR)
    })
  })

  // pathType 기본값
  it('pathType 미지정 시 keypoint 테이블을 사용한다', () => {
    expect(lerpBmiFactor(22.0)).toBe(0.88)
  })

  // Python 교차 검증: ±0.01 이내
  describe('Python _lerp_bmi_factor 교차 검증 (±0.01)', () => {
    const cases: { bmi: number; path: 'keypoint' | 'silhouette'; expected: number }[] = [
      { bmi: 15.0, path: 'keypoint', expected: 0.80 },
      { bmi: 20.0, path: 'keypoint', expected: 0.8571 },
      { bmi: 25.0, path: 'keypoint', expected: 0.91 },
      { bmi: 30.0, path: 'keypoint', expected: 0.94 },
      { bmi: 15.0, path: 'silhouette', expected: 0.88 },
      { bmi: 20.0, path: 'silhouette', expected: 0.9043 },
      { bmi: 25.0, path: 'silhouette', expected: 0.92 },
    ]

    for (const { bmi, path, expected } of cases) {
      it(`bmi=${bmi}, path=${path} → ≈${expected}`, () => {
        expect(lerpBmiFactor(bmi, path)).toBeCloseTo(expected, 2)
      })
    }
  })
})

// ─── computeCircumference ───

describe('computeCircumference', () => {
  describe('silhouette_bmi method', () => {
    it('widthPx × bmiFactor × scale 으로 둘레를 계산한다', () => {
      // widthPx=40, scale=0.5, bmi=22.0(silhouette factor=0.91)
      // 40 * 0.91 * 0.5 = 18.2
      const result = computeCircumference(40, 0.5, 'silhouette_bmi', { bmi: 22.0 })
      expect(result).toBeCloseTo(18.2, 2)
    })

    it('BMI 미입력 시 DEFAULT factor를 사용한다', () => {
      // widthPx=40, scale=0.5, bmi=null → silhouette default factor
      const factor = lerpBmiFactor(null, 'silhouette')
      const result = computeCircumference(40, 0.5, 'silhouette_bmi', { bmi: null })
      expect(result).toBeCloseTo(40 * factor * 0.5, 4)
    })
  })

  describe('keypoint method', () => {
    it('Ramanujan II 기반으로 둘레를 계산한다', () => {
      // widthPx=40, scale=0.5 → a=10, depthRatio(chest)=0.62 → b=6.2
      const a = 10
      const b = a * DEPTH_RATIOS.chest // 6.2
      const result = computeCircumference(40, 0.5, 'keypoint', { bodyPart: 'chest' })

      // Ramanujan II 수동 계산
      const sum = a + b
      const diff = a - b
      const h = (diff * diff) / (sum * sum)
      const expected = Math.PI * sum * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)))

      expect(result).toBeCloseTo(expected, 4)
    })

    it('bodyPart별 다른 depth ratio를 적용한다', () => {
      const waist = computeCircumference(40, 0.5, 'keypoint', { bodyPart: 'waist' })
      const shoulder = computeCircumference(40, 0.5, 'keypoint', { bodyPart: 'shoulder' })
      // waist depth=0.71 > shoulder depth=0.60 → waist 둘레 > shoulder 둘레
      expect(waist).toBeGreaterThan(shoulder)
    })

    it('bodyPart 미지정 시 chest 기본값을 사용한다', () => {
      const withChest = computeCircumference(40, 0.5, 'keypoint', { bodyPart: 'chest' })
      const withDefault = computeCircumference(40, 0.5, 'keypoint', {})
      expect(withDefault).toBeCloseTo(withChest, 10)
    })
  })

  describe('방어 동작', () => {
    it('widthPx=0 → 0', () => {
      expect(computeCircumference(0, 0.5, 'silhouette_bmi')).toBe(0)
    })

    it('widthPx 음수 → 0', () => {
      expect(computeCircumference(-10, 0.5, 'keypoint')).toBe(0)
    })

    it('scale=0 → 0', () => {
      expect(computeCircumference(40, 0, 'keypoint')).toBe(0)
    })

    it('scale NaN → 0', () => {
      expect(computeCircumference(40, NaN, 'keypoint')).toBe(0)
    })

    it('widthPx NaN → 0', () => {
      expect(computeCircumference(NaN, 0.5, 'silhouette_bmi')).toBe(0)
    })

    it('알 수 없는 method → 0', () => {
      expect(computeCircumference(40, 0.5, 'unknown')).toBe(0)
    })
  })
})
