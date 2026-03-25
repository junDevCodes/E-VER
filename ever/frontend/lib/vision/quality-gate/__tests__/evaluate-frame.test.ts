import { describe, expect, it } from 'vitest'

import {
  evaluateFrame,
  QUALITY_GATE_GRADES,
  QUALITY_GATE_STATES,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  RESOLUTION_REJECT,
  SEVERE_OCCLUSION,
  PARTIAL_OCCLUSION,
  STRONG_BACKLIGHT,
  WEAK_BACKLIGHT,
  OUT_OF_FRAME,
  FRAMING_SUBOPTIMAL,
  MULTI_PERSON_DETECTED,
} from '../index'
import type { Landmark } from '../contracts'

// Helper: create landmarks with visibility for 33 points
function makeLandmarks({ visibility = 0.9, yHead = 0.1, yAnkle = 0.85, xCenter = 0.5 } = {}): Landmark[] {
  const landmarks: Landmark[] = []
  for (let i = 0; i < 33; i++) {
    const x = xCenter
    let y = 0.5
    if (i === 0) y = yHead
    if (i === 27 || i === 28) y = yAnkle
    landmarks.push({ x, y, z: 0, visibility })
  }
  return landmarks
}

// Helper: create landmarks with specific core visibilities
function makeLandmarksWithCoreVisibility(coreVisibilities: number[]): Landmark[] {
  const coreIndices = [11, 12, 23, 24, 25, 26, 27, 28]
  const landmarks: Landmark[] = []
  for (let i = 0; i < 33; i++) {
    const coreIdx = coreIndices.indexOf(i)
    const vis = coreIdx >= 0 ? coreVisibilities[coreIdx] : 0.9
    let y = 0.5
    if (i === 0) y = 0.1
    if (i === 27 || i === 28) y = 0.85
    landmarks.push({ x: 0.5, y, z: 0, visibility: vis })
  }
  return landmarks
}

describe('evaluateFrame', () => {
  describe('resolution check', () => {
    it('gradeCap=standard -> passed=true, grade=standard', () => {
      const result = evaluateFrame({ gradeCap: 'standard', rawLandmarks: makeLandmarks(), filteredLandmarks: makeLandmarks() })
      expect(result.passed).toBe(true)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.standard)
      expect(result.rejectReasons).toEqual([])
    })

    it('gradeCap=estimate -> passed=true, grade=estimate', () => {
      const result = evaluateFrame({ gradeCap: 'estimate', rawLandmarks: makeLandmarks(), filteredLandmarks: makeLandmarks() })
      expect(result.passed).toBe(true)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.estimate)
    })

    it('gradeCap=reject -> RESOLUTION_REJECT, subsequent checks skipped', () => {
      const result = evaluateFrame({ gradeCap: 'reject' })
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.rejectReasons).toContain(RESOLUTION_REJECT)
      expect(result.confidence).toBe(0)
    })
  })

  describe('occlusion check', () => {
    it('all core visibility >= 0.5 -> no warning', () => {
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarks({ visibility: 0.9 }),
        filteredLandmarks: makeLandmarks({ visibility: 0.9 }),
      })
      expect(result.passed).toBe(true)
      expect(result.warnings).not.toContain(PARTIAL_OCCLUSION)
    })

    it('partial occlusion -> PARTIAL_OCCLUSION warning, grade estimate', () => {
      const coreVis = [0.4, 0.4, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarksWithCoreVisibility(coreVis),
        filteredLandmarks: makeLandmarks(),
      })
      expect(result.passed).toBe(true)
      expect(result.warnings).toContain(PARTIAL_OCCLUSION)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.estimate)
      expect(result.confidence).toBeLessThan(1)
    })

    it('severe occlusion (4+ core < 0.3) -> SEVERE_OCCLUSION reject', () => {
      const coreVis = [0.1, 0.1, 0.1, 0.1, 0.9, 0.9, 0.9, 0.9]
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarksWithCoreVisibility(coreVis),
        filteredLandmarks: makeLandmarks(),
      })
      expect(result.passed).toBe(false)
      expect(result.rejectReasons).toContain(SEVERE_OCCLUSION)
      expect(result.confidence).toBe(0)
    })
  })

  describe('framing check', () => {
    it('good framing -> pass', () => {
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarks({ yHead: 0.15, yAnkle: 0.9 }),
        filteredLandmarks: makeLandmarks({ yHead: 0.15, yAnkle: 0.9 }),
        videoWidth: 1280,
        videoHeight: 720,
      })
      expect(result.passed).toBe(true)
    })

    it('too far (vertical coverage < 40%) -> OUT_OF_FRAME reject', () => {
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarks({ yHead: 0.4, yAnkle: 0.6 }),
        filteredLandmarks: makeLandmarks({ yHead: 0.4, yAnkle: 0.6 }),
        videoWidth: 1280,
        videoHeight: 720,
      })
      expect(result.passed).toBe(false)
      expect(result.rejectReasons).toContain(OUT_OF_FRAME)
    })
  })

  describe('grade aggregation', () => {
    it('no issues -> grade=gradeCap, confidence=1', () => {
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarks(),
        filteredLandmarks: makeLandmarks(),
      })
      expect(result.grade).toBe(QUALITY_GATE_GRADES.standard)
      expect(result.confidence).toBe(1)
    })

    it('PARTIAL_OCCLUSION + FRAMING_SUBOPTIMAL -> grade=estimate, confidence=0.75', () => {
      const coreVis = [0.4, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarksWithCoreVisibility(coreVis),
        filteredLandmarks: makeLandmarks({ yHead: 0.15, yAnkle: 0.55 }),
        videoWidth: 1280,
        videoHeight: 720,
      })
      expect(result.passed).toBe(true)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.estimate)
      expect(result.warnings).toContain(PARTIAL_OCCLUSION)
      expect(result.warnings).toContain(FRAMING_SUBOPTIMAL)
      expect(result.confidence).toBeCloseTo(0.75, 2)
    })

    it('gradeCap=estimate + PARTIAL_OCCLUSION -> grade=estimate (already capped)', () => {
      const coreVis = [0.4, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]
      const result = evaluateFrame({
        gradeCap: 'estimate',
        rawLandmarks: makeLandmarksWithCoreVisibility(coreVis),
        filteredLandmarks: makeLandmarks(),
      })
      expect(result.grade).toBe(QUALITY_GATE_GRADES.estimate)
      expect(result.confidence).toBeCloseTo(0.85, 2)
    })

    it('hard reject -> confidence=0', () => {
      const result = evaluateFrame({ gradeCap: 'reject' })
      expect(result.confidence).toBe(0)
    })
  })

  describe('short-circuit on reject', () => {
    it('resolution reject -> subsequent checks have null results', () => {
      const result = evaluateFrame({ gradeCap: 'reject' })
      expect(result.checks.resolution.passed).toBe(false)
      // Subsequent checks should not have been evaluated (null -> merged with defaults)
      expect(result.rejectReasons.length).toBe(1)
      expect(result.rejectReasons[0]).toBe(RESOLUTION_REJECT)
    })
  })

  describe('verdict shape', () => {
    it('verdict includes all required fields', () => {
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarks(),
        filteredLandmarks: makeLandmarks(),
      })
      expect(result).toHaveProperty('passed')
      expect(result).toHaveProperty('grade')
      expect(result).toHaveProperty('gradeCap')
      expect(result).toHaveProperty('gateState')
      expect(result).toHaveProperty('rejectReasons')
      expect(result).toHaveProperty('warnings')
      expect(result).toHaveProperty('recommendedAction')
      expect(result).toHaveProperty('checks')
      expect(result).toHaveProperty('confidence')
      expect(result).toHaveProperty('stablePassCount')
      expect(result).toHaveProperty('consecutiveRejectCount')
      expect(result).toHaveProperty('userInputRecommended')
      expect(result).toHaveProperty('timestampMs')
    })

    it('checks object includes all five check results', () => {
      const result = evaluateFrame({
        gradeCap: 'standard',
        rawLandmarks: makeLandmarks(),
        filteredLandmarks: makeLandmarks(),
      })
      expect(result.checks).toHaveProperty('resolution')
      expect(result.checks).toHaveProperty('occlusion')
      expect(result.checks).toHaveProperty('backlight')
      expect(result.checks).toHaveProperty('framing')
      expect(result.checks).toHaveProperty('multiPerson')
    })
  })

  describe('empty/null input defense', () => {
    it('no input -> reject (gradeCap defaults to reject)', () => {
      const result = evaluateFrame()
      expect(result.passed).toBe(false)
      expect(result.grade).toBe(QUALITY_GATE_GRADES.reject)
    })

    it('empty object -> reject (gradeCap defaults to reject)', () => {
      const result = evaluateFrame({})
      expect(result.passed).toBe(false)
    })
  })
})
