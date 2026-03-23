import { describe, it, expect } from 'vitest'
import { checkOcclusion, CORE_LANDMARK_INDICES } from '../check-occlusion'
import {
  QUALITY_GATE_GRADES,
  SEVERE_OCCLUSION,
  PARTIAL_OCCLUSION,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  VISIBILITY_NORMAL_THRESHOLD,
  VISIBILITY_SEVERE_THRESHOLD,
  SEVERE_OCCLUSION_MIN_COUNT,
} from '../constants'
import type { Landmark } from '../contracts'

/**
 * Helper: create 33 landmark array (MediaPipe Pose Lite basis)
 * Sets specified visibility on core landmark indices, fills rest with defaultVis.
 */
function makeLandmarks(coreVisibilities: number[], defaultVis: number = 0.9): Landmark[] {
  const landmarks: Landmark[] = Array.from({ length: 33 }, () => ({ visibility: defaultVis, x: 0.5, y: 0.5, z: 0 }))
  CORE_LANDMARK_INDICES.forEach((idx, i) => {
    landmarks[idx] = { visibility: coreVisibilities[i], x: 0.5, y: 0.5, z: 0 }
  })
  return landmarks
}

describe('checkOcclusion', () => {
  describe('normal pass (all core visibility >= 0.5)', () => {
    it('8 core points all visibility 0.5 -> normal pass', () => {
      const landmarks = makeLandmarks(Array(8).fill(VISIBILITY_NORMAL_THRESHOLD))
      const result = checkOcclusion(landmarks)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(true)
      expect(result.severity).toBe('none')
      expect(result.visibleCoreCount).toBe(8)
      expect(result.requiredCoreCount).toBe(8)
      expect(result.reason).toBe('ok')
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.standard)
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.none)
    })

    it('8 core points all visibility 0.9 -> normal pass', () => {
      const landmarks = makeLandmarks(Array(8).fill(0.9))
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(true)
      expect(result.severity).toBe('none')
      expect(result.visibleCoreCount).toBe(8)
    })

    it('8 core points all visibility 1.0 -> normal pass', () => {
      const landmarks = makeLandmarks(Array(8).fill(1.0))
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(true)
      expect(result.severity).toBe('none')
    })
  })

  describe('partial occlusion (PARTIAL_OCCLUSION)', () => {
    it('8 core points all visibility 0.49 -> PARTIAL_OCCLUSION warning, pass', () => {
      const landmarks = makeLandmarks(Array(8).fill(0.49))
      const result = checkOcclusion(landmarks)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(true)
      expect(result.severity).toBe('partial')
      expect(result.reason).toBe(PARTIAL_OCCLUSION)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody)
    })

    it('1 core point visibility 0.35 + 7 visibility 0.9 -> PARTIAL_OCCLUSION, pass', () => {
      const vis = [0.35, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(true)
      expect(result.severity).toBe('partial')
      expect(result.reason).toBe(PARTIAL_OCCLUSION)
    })

    it('visibility 0.3 exactly -> partial boundary check', () => {
      // 0.3 is >= VISIBILITY_SEVERE_THRESHOLD so classified as partial
      const vis = [VISIBILITY_SEVERE_THRESHOLD, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(true)
      expect(result.severity).toBe('partial')
      expect(result.visibleCoreCount).toBe(8) // 0.3 is partial so included in visible
    })
  })

  describe('severe occlusion (SEVERE_OCCLUSION)', () => {
    it('3 core points visibility 0.29 + 5 visibility 0.5 -> PARTIAL_OCCLUSION, pass (3 < 4)', () => {
      const vis = [0.29, 0.29, 0.29, 0.5, 0.5, 0.5, 0.5, 0.5]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(true)
      expect(result.severity).toBe('partial')
      expect(result.reason).toBe(PARTIAL_OCCLUSION)
      expect(result.visibleCoreCount).toBe(5) // severe 3 are not counted as visible
    })

    it('4 core points visibility 0.29 + 4 visibility 0.5 -> SEVERE_OCCLUSION reject', () => {
      const vis = [0.29, 0.29, 0.29, 0.29, 0.5, 0.5, 0.5, 0.5]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
      expect(result.reason).toBe(SEVERE_OCCLUSION)
      expect(result.visibleCoreCount).toBe(4)
      expect(result.requiredCoreCount).toBe(8)
      expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.reject)
      expect(result.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody)
    })

    it('8 core points all visibility 0.0 -> SEVERE_OCCLUSION reject', () => {
      const landmarks = makeLandmarks(Array(8).fill(0))
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
      expect(result.reason).toBe(SEVERE_OCCLUSION)
      expect(result.visibleCoreCount).toBe(0)
    })

    it('5 core points visibility 0.1 + 3 visibility 0.9 -> SEVERE_OCCLUSION reject (5 >= 4)', () => {
      const vis = [0.1, 0.1, 0.1, 0.1, 0.1, 0.9, 0.9, 0.9]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
      expect(result.visibleCoreCount).toBe(3)
    })
  })

  describe('boundary precision verification', () => {
    it('visibility 0.5 exactly -> normal (>= threshold)', () => {
      const landmarks = makeLandmarks(Array(8).fill(0.5))
      const result = checkOcclusion(landmarks)

      expect(result.severity).toBe('none')
      expect(result.visibleCoreCount).toBe(8)
    })

    it('visibility 0.4999 -> partial (< 0.5)', () => {
      const vis = [0.4999, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.severity).toBe('partial')
    })

    it('visibility 0.3 exactly -> partial (>= 0.3)', () => {
      const vis = Array(8).fill(VISIBILITY_SEVERE_THRESHOLD)
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(true)
      expect(result.severity).toBe('partial')
    })

    it('visibility 0.2999 -> severe (< 0.3)', () => {
      // 8 all 0.2999 means severeCount=8 >= 4
      const landmarks = makeLandmarks(Array(8).fill(0.2999))
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
    })

    it('severe boundary: exactly 4 severe (= SEVERE_OCCLUSION_MIN_COUNT) -> reject', () => {
      const vis = [0.29, 0.29, 0.29, 0.29, 0.9, 0.9, 0.9, 0.9]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
    })

    it('severe boundary: exactly 3 severe (< SEVERE_OCCLUSION_MIN_COUNT) -> partial, pass', () => {
      const vis = [0.29, 0.29, 0.29, 0.9, 0.9, 0.9, 0.9, 0.9]
      const landmarks = makeLandmarks(vis)
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(true)
      expect(result.severity).toBe('partial')
    })
  })

  describe('defensive behavior', () => {
    it('empty landmarks array -> SEVERE_OCCLUSION reject', () => {
      const result = checkOcclusion([])

      expect(result.evaluated).toBe(true)
      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
      expect(result.reason).toBe(SEVERE_OCCLUSION)
      expect(result.visibleCoreCount).toBe(0)
      expect(result.coreVisibilities).toEqual([])
    })

    it('null landmarks -> SEVERE_OCCLUSION reject', () => {
      const result = checkOcclusion(null)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
      expect(result.reason).toBe(SEVERE_OCCLUSION)
    })

    it('undefined landmarks -> SEVERE_OCCLUSION reject', () => {
      const result = checkOcclusion(undefined)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
    })

    it('short landmarks array missing core indices -> visibility=0 treatment', () => {
      // Only 10 elements, idx 11-28 inaccessible -> visibility 0
      const landmarks: Landmark[] = Array.from({ length: 10 }, () => ({ visibility: 0.9, x: 0.5, y: 0.5, z: 0 }))
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
      expect(result.visibleCoreCount).toBe(0)
    })

    it('core landmark visibility undefined -> treated as 0', () => {
      const landmarks: Landmark[] = Array.from({ length: 33 }, () => ({ visibility: 0.9, x: 0.5, y: 0.5, z: 0 }))
      CORE_LANDMARK_INDICES.forEach((idx) => {
        landmarks[idx] = { x: 0.5, y: 0.5, z: 0 } // visibility missing
      })
      const result = checkOcclusion(landmarks)

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
    })

    it('core landmark null -> treated as visibility 0', () => {
      const landmarks: (Landmark | null)[] = Array.from({ length: 33 }, () => ({ visibility: 0.9, x: 0.5, y: 0.5, z: 0 }))
      CORE_LANDMARK_INDICES.forEach((idx) => {
        landmarks[idx] = null
      })
      const result = checkOcclusion(landmarks as Landmark[])

      expect(result.passed).toBe(false)
      expect(result.severity).toBe('severe')
    })
  })

  describe('return shape', () => {
    it('all required fields are present', () => {
      const landmarks = makeLandmarks(Array(8).fill(0.9))
      const result = checkOcclusion(landmarks)

      expect(result).toHaveProperty('evaluated')
      expect(result).toHaveProperty('passed')
      expect(result).toHaveProperty('severity')
      expect(result).toHaveProperty('visibleCoreCount')
      expect(result).toHaveProperty('requiredCoreCount')
      expect(result).toHaveProperty('coreVisibilities')
      expect(result).toHaveProperty('recommendedGrade')
      expect(result).toHaveProperty('reason')
      expect(result).toHaveProperty('recommendedAction')
      expect(Object.keys(result)).toHaveLength(9)
    })

    it('coreVisibilities length matches core landmark count', () => {
      const landmarks = makeLandmarks(Array(8).fill(0.9))
      const result = checkOcclusion(landmarks)

      expect(result.coreVisibilities).toHaveLength(CORE_LANDMARK_INDICES.length)
    })
  })

  describe('constant verification', () => {
    it('CORE_LANDMARK_INDICES has 8 correct indices', () => {
      expect(CORE_LANDMARK_INDICES).toEqual([11, 12, 23, 24, 25, 26, 27, 28])
      expect(CORE_LANDMARK_INDICES).toHaveLength(8)
    })

    it('threshold constants match task.md contract', () => {
      expect(VISIBILITY_NORMAL_THRESHOLD).toBe(0.5)
      expect(VISIBILITY_SEVERE_THRESHOLD).toBe(0.3)
      expect(SEVERE_OCCLUSION_MIN_COUNT).toBe(4)
    })
  })
})
