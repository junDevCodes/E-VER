import { describe, it, expect } from 'vitest'
import { checkResolution } from '../check-resolution'
import {
  QUALITY_GATE_GRADES,
  RESOLUTION_REJECT,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
} from '../constants'

describe('checkResolution', () => {
  describe('standard gradeCap (>= 1280x720)', () => {
    it('standard gradeCap -> passed=true, grade=standard', () => {
      const result = checkResolution(QUALITY_GATE_GRADES.standard)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(true)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.standard)
      expect(result.gradeCap).toBe(QUALITY_GATE_GRADES.standard)
      expect(result.reason).toBe('ok')
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.none)
    })
  })

  describe('estimate gradeCap (640x480 ~ 1279x719)', () => {
    it('estimate gradeCap -> passed=true, grade=estimate', () => {
      const result = checkResolution(QUALITY_GATE_GRADES.estimate)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(true)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.estimate)
      expect(result.gradeCap).toBe(QUALITY_GATE_GRADES.estimate)
      expect(result.reason).toBe('ok')
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.none)
    })
  })

  describe('reject gradeCap (< 640x480)', () => {
    it('reject gradeCap -> passed=false, RESOLUTION_REJECT', () => {
      const result = checkResolution(QUALITY_GATE_GRADES.reject)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.gradeCap).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.reason).toBe(RESOLUTION_REJECT)
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.promptUserInput)
    })
  })

  describe('boundary: resolution boundary values', () => {
    it('1280x720 actual -> gradeCap=standard -> passed', () => {
      const result = checkResolution('standard')
      expect(result.passed).toBe(true)
      expect(result.grade).toBe('standard')
    })

    it('1279x719 actual -> gradeCap=estimate -> passed, grade capped', () => {
      const result = checkResolution('estimate')
      expect(result.passed).toBe(true)
      expect(result.grade).toBe('estimate')
    })

    it('640x480 actual -> gradeCap=estimate -> passed, grade capped', () => {
      const result = checkResolution('estimate')
      expect(result.passed).toBe(true)
      expect(result.grade).toBe('estimate')
    })

    it('639x479 actual -> gradeCap=reject -> RESOLUTION_REJECT', () => {
      const result = checkResolution('reject')
      expect(result.passed).toBe(false)
      expect(result.grade).toBe('reject')
      expect(result.reason).toBe(RESOLUTION_REJECT)
    })
  })

  describe('defensive: null/undefined gradeCap', () => {
    it('null gradeCap -> fallback to reject', () => {
      const result = checkResolution(null)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.gradeCap).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.reason).toBe(RESOLUTION_REJECT)
    })

    it('undefined gradeCap -> fallback to reject', () => {
      const result = checkResolution(undefined)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.reason).toBe(RESOLUTION_REJECT)
    })

    it('invalid string gradeCap -> fallback to reject', () => {
      const result = checkResolution('invalid_grade')

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.reason).toBe(RESOLUTION_REJECT)
    })

    it('empty string gradeCap -> fallback to reject', () => {
      const result = checkResolution('')

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
    })

    it('no argument -> fallback to reject', () => {
      const result = checkResolution()

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
    })
  })

  describe('return shape', () => {
    it('all required fields are present', () => {
      const result = checkResolution('standard')

      expect(result).toHaveProperty('evaluated')
      expect(result).toHaveProperty('passed')
      expect(result).toHaveProperty('grade')
      expect(result).toHaveProperty('gradeCap')
      expect(result).toHaveProperty('reason')
      expect(result).toHaveProperty('recommendedAction')
      expect(Object.keys(result)).toHaveLength(6)
    })
  })
})
