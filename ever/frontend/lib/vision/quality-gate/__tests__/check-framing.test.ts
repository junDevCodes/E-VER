import { describe, it, expect } from 'vitest'
import { checkFraming } from '../check-framing'
import { CORE_LANDMARK_INDICES } from '../check-occlusion'
import {
  QUALITY_GATE_GRADES,
  OUT_OF_FRAME,
  FRAMING_SUBOPTIMAL,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  VERTICAL_COVERAGE_MIN_REJECT,
  VERTICAL_COVERAGE_MIN_PASS,
  VERTICAL_COVERAGE_MAX_PASS,
  VERTICAL_COVERAGE_MAX_REJECT,
  HORIZONTAL_CENTER_MIN_REJECT,
  HORIZONTAL_CENTER_MIN_WARN,
  HORIZONTAL_CENTER_MAX_WARN,
  HORIZONTAL_CENTER_MAX_REJECT,
} from '../constants'
import type { Landmark } from '../contracts'

/**
 * Helper: create 33 landmark array
 * headY: head (landmark 0) y coordinate
 * ankleY: feet (landmark 27, 28) y coordinate
 * centerX: x center of all landmarks
 */
function makeLandmarks({ headY = 0.1, ankleY = 0.8, centerX = 0.5 } = {}): Landmark[] {
  const landmarks: Landmark[] = Array.from({ length: 33 }, () => ({
    x: centerX,
    y: (headY + ankleY) / 2,
    z: 0,
    visibility: 0.9,
  }))
  // Head (landmark 0)
  landmarks[0] = { x: centerX, y: headY, z: 0, visibility: 0.9 }
  // Ankles (landmark 27, 28)
  landmarks[27] = { x: centerX - 0.05, y: ankleY, z: 0, visibility: 0.9 }
  landmarks[28] = { x: centerX + 0.05, y: ankleY, z: 0, visibility: 0.9 }
  // Shoulders (landmark 11, 12)
  landmarks[11] = { x: centerX - 0.1, y: headY + 0.1, z: 0, visibility: 0.9 }
  landmarks[12] = { x: centerX + 0.1, y: headY + 0.1, z: 0, visibility: 0.9 }
  // Hips (landmark 23, 24)
  landmarks[23] = { x: centerX - 0.08, y: (headY + ankleY) / 2, z: 0, visibility: 0.9 }
  landmarks[24] = { x: centerX + 0.08, y: (headY + ankleY) / 2, z: 0, visibility: 0.9 }
  // Knees (landmark 25, 26)
  landmarks[25] = { x: centerX - 0.06, y: ankleY - 0.1, z: 0, visibility: 0.9 }
  landmarks[26] = { x: centerX + 0.06, y: ankleY - 0.1, z: 0, visibility: 0.9 }
  return landmarks
}

/**
 * verticalCoverage = ankleY - headY
 * Fix headY=0 so verticalCoverage = coverage - 0 = coverage (IEEE 754 exact)
 */
function landmarksWithCoverage(coverage: number, centerX: number = 0.5): Landmark[] {
  const headY = 0
  const ankleY = coverage
  return makeLandmarks({ headY, ankleY, centerX })
}

describe('checkFraming', () => {
  describe('normal pass (vertical 60~95%, horizontal 0.3~0.7)', () => {
    it('vertical coverage 70%, horizontal center 0.5 -> normal pass', () => {
      const landmarks = landmarksWithCoverage(0.7)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(true)
      expect(result.reason).toBe('ok')
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.standard)
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.none)
    })

    it('vertical coverage exactly 60% -> normal pass (lower boundary)', () => {
      const landmarks = landmarksWithCoverage(VERTICAL_COVERAGE_MIN_PASS)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe('ok')
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.standard)
    })

    it('vertical coverage exactly 95% -> normal pass (upper boundary)', () => {
      const landmarks = landmarksWithCoverage(VERTICAL_COVERAGE_MAX_PASS)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe('ok')
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.standard)
    })

    it('horizontal center exactly 0.3 -> normal pass (left boundary)', () => {
      const landmarks = landmarksWithCoverage(0.7, HORIZONTAL_CENTER_MIN_WARN)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe('ok')
    })

    it('horizontal center exactly 0.7 -> normal pass (right boundary)', () => {
      const landmarks = landmarksWithCoverage(0.7, HORIZONTAL_CENTER_MAX_WARN)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe('ok')
    })
  })

  describe('vertical coverage warning (FRAMING_SUBOPTIMAL)', () => {
    it('vertical coverage 59% -> FRAMING_SUBOPTIMAL warning (pass)', () => {
      const landmarks = landmarksWithCoverage(0.59)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
    })

    it('vertical coverage exactly 40% -> FRAMING_SUBOPTIMAL warning (lower boundary, pass)', () => {
      const landmarks = landmarksWithCoverage(VERTICAL_COVERAGE_MIN_REJECT)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
    })

    it('vertical coverage 96% -> FRAMING_SUBOPTIMAL warning (pass)', () => {
      const landmarks = landmarksWithCoverage(0.96)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
    })

    it('vertical coverage exactly 98% -> FRAMING_SUBOPTIMAL warning (upper boundary, pass)', () => {
      const landmarks = landmarksWithCoverage(VERTICAL_COVERAGE_MAX_REJECT)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
    })
  })

  describe('vertical coverage reject (OUT_OF_FRAME)', () => {
    it('vertical coverage 39% -> OUT_OF_FRAME reject (too far)', () => {
      const landmarks = landmarksWithCoverage(0.39)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody)
    })

    it('vertical coverage 10% -> OUT_OF_FRAME reject', () => {
      const landmarks = landmarksWithCoverage(0.1)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
    })

    it('vertical coverage 99% -> OUT_OF_FRAME reject (too close)', () => {
      const landmarks = landmarksWithCoverage(0.99)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.reject)
    })
  })

  describe('horizontal center warning/reject', () => {
    it('horizontal center 0.29 -> FRAMING_SUBOPTIMAL warning (pass)', () => {
      const landmarks = landmarksWithCoverage(0.7, 0.29)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
    })

    it('horizontal center exactly 0.2 -> FRAMING_SUBOPTIMAL warning (pass, left boundary)', () => {
      const landmarks = landmarksWithCoverage(0.7, HORIZONTAL_CENTER_MIN_REJECT)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
    })

    it('horizontal center 0.19 -> OUT_OF_FRAME reject', () => {
      const landmarks = landmarksWithCoverage(0.7, 0.19)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.reject)
    })

    it('horizontal center 0.71 -> FRAMING_SUBOPTIMAL warning (pass)', () => {
      const landmarks = landmarksWithCoverage(0.7, 0.71)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
    })

    it('horizontal center exactly 0.8 -> FRAMING_SUBOPTIMAL warning (pass, right boundary)', () => {
      const landmarks = landmarksWithCoverage(0.7, HORIZONTAL_CENTER_MAX_REJECT)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
    })

    it('horizontal center 0.81 -> OUT_OF_FRAME reject', () => {
      const landmarks = landmarksWithCoverage(0.7, 0.81)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
    })
  })

  describe('frame escape (core landmarks out of bounds)', () => {
    it('2 core landmarks out of bounds -> pass (count < 3)', () => {
      const landmarks = landmarksWithCoverage(0.7)
      // Move 2 shoulders outside frame
      landmarks[11] = { x: 0.01, y: 0.3, z: 0, visibility: 0.9 }
      landmarks[12] = { x: 0.99, y: 0.3, z: 0, visibility: 0.9 }
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.outOfBoundsCount).toBe(2)
    })

    it('3 core landmarks out of bounds -> OUT_OF_FRAME reject', () => {
      const landmarks = landmarksWithCoverage(0.7)
      // 2 shoulders + 1 hip outside frame
      landmarks[11] = { x: 0.01, y: 0.3, z: 0, visibility: 0.9 }
      landmarks[12] = { x: 0.99, y: 0.3, z: 0, visibility: 0.9 }
      landmarks[23] = { x: 0.01, y: 0.5, z: 0, visibility: 0.9 }
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
      expect(result.outOfBoundsCount).toBe(3)
    })

    it('all core landmarks outside frame -> OUT_OF_FRAME reject', () => {
      const landmarks = landmarksWithCoverage(0.7)
      for (const idx of CORE_LANDMARK_INDICES) {
        landmarks[idx] = { x: 0.01, y: 0.01, z: 0, visibility: 0.9 }
      }
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
      expect(result.outOfBoundsCount).toBe(8)
    })
  })

  describe('defensive behavior', () => {
    it('null landmarks -> OUT_OF_FRAME reject', () => {
      const result = checkFraming(null, 1280, 720)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.reject)
    })

    it('undefined landmarks -> OUT_OF_FRAME reject', () => {
      const result = checkFraming(undefined, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
    })

    it('empty array -> OUT_OF_FRAME reject', () => {
      const result = checkFraming([], 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
    })

    it('insufficient landmarks (10) -> defensive handling', () => {
      const landmarks: Landmark[] = Array.from({ length: 10 }, () => ({
        x: 0.5,
        y: 0.5,
        z: 0,
        visibility: 0.9,
      }))
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.evaluated).toBe(true)
      // Most core landmarks are missing so likely rejects as out of bounds
    })
  })

  describe('return shape verification', () => {
    it('return object includes all required fields', () => {
      const landmarks = landmarksWithCoverage(0.7)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result).toHaveProperty('evaluated')
      expect(result).toHaveProperty('passed')
      expect(result).toHaveProperty('reason')
      expect(result).toHaveProperty('verticalCoverage')
      expect(result).toHaveProperty('horizontalCenter')
      expect(result).toHaveProperty('boundingBox')
      expect(result).toHaveProperty('outOfBoundsCount')
      expect(result).toHaveProperty('recommendedGrade')
      expect(result).toHaveProperty('recommendedAction')
    })

    it('boundingBox includes minX, maxX, minY, maxY', () => {
      const landmarks = landmarksWithCoverage(0.7)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.boundingBox).toHaveProperty('minX')
      expect(result.boundingBox).toHaveProperty('maxX')
      expect(result.boundingBox).toHaveProperty('minY')
      expect(result.boundingBox).toHaveProperty('maxY')
    })

    it('verticalCoverage is a numeric value', () => {
      const landmarks = landmarksWithCoverage(0.7)
      const result = checkFraming(landmarks, 1280, 720)

      expect(typeof result.verticalCoverage).toBe('number')
      expect(Number.isFinite(result.verticalCoverage)).toBe(true)
    })
  })

  describe('compound conditions', () => {
    it('vertical warning + horizontal warning -> FRAMING_SUBOPTIMAL (both in warn range)', () => {
      const landmarks = landmarksWithCoverage(0.55, 0.25)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(true)
      expect(result.reason).toBe(FRAMING_SUBOPTIMAL)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
    })

    it('vertical reject takes priority over horizontal warning', () => {
      const landmarks = landmarksWithCoverage(0.39, 0.25)
      const result = checkFraming(landmarks, 1280, 720)

      expect(result.passed).toBe(false)
      expect(result.reason).toBe(OUT_OF_FRAME)
    })
  })
})
