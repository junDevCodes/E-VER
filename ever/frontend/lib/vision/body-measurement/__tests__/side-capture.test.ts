import { describe, it, expect } from 'vitest'
import {
  detectSidePose,
  extractSideDepths,
} from '../side-pose-detector'
import type {
  SidePoseDetectorInput,
  SideDepthExtractionInput,
} from '../side-pose-detector'
import type { Landmark } from '../constants'

// ─── helpers ───

function makeLandmarks(overrides: Partial<Record<number, Partial<Landmark>>> = {}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, (_, i) => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }))

  // Standard frontal pose
  lm[0] = { x: 0.50, y: 0.20, z: 0, visibility: 0.95 } // NOSE
  lm[7] = { x: 0.45, y: 0.22, z: 0, visibility: 0.90 } // LEFT_EAR
  lm[8] = { x: 0.55, y: 0.22, z: 0, visibility: 0.90 } // RIGHT_EAR
  lm[11] = { x: 0.35, y: 0.35, z: 0, visibility: 0.95 } // LEFT_SHOULDER
  lm[12] = { x: 0.65, y: 0.35, z: 0, visibility: 0.95 } // RIGHT_SHOULDER
  lm[23] = { x: 0.40, y: 0.60, z: 0, visibility: 0.90 } // LEFT_HIP
  lm[24] = { x: 0.60, y: 0.60, z: 0, visibility: 0.90 } // RIGHT_HIP
  lm[27] = { x: 0.42, y: 0.90, z: 0, visibility: 0.85 } // LEFT_ANKLE
  lm[28] = { x: 0.58, y: 0.90, z: 0, visibility: 0.85 } // RIGHT_ANKLE

  for (const [idx, override] of Object.entries(overrides)) {
    lm[Number(idx)] = { ...lm[Number(idx)], ...override }
  }

  return lm
}

function makeSideLandmarks(direction: 'left' | 'right'): Landmark[] {
  const lm = makeLandmarks()

  if (direction === 'left') {
    // 왼쪽 어깨가 카메라 쪽 → 어깨 x간격 좁음, 왼쪽 vis 높음
    lm[11] = { x: 0.48, y: 0.35, z: 0, visibility: 0.92 }
    lm[12] = { x: 0.52, y: 0.35, z: 0, visibility: 0.30 }
    lm[0] = { x: 0.47, y: 0.20, z: 0, visibility: 0.80 }
    lm[7] = { x: 0.47, y: 0.22, z: 0, visibility: 0.85 }
    lm[8] = { x: 0.50, y: 0.22, z: 0, visibility: 0.40 }
    // hip도 좁게
    lm[23] = { x: 0.47, y: 0.60, z: 0, visibility: 0.80 }
    lm[24] = { x: 0.53, y: 0.60, z: 0, visibility: 0.40 }
  } else {
    lm[11] = { x: 0.48, y: 0.35, z: 0, visibility: 0.30 }
    lm[12] = { x: 0.52, y: 0.35, z: 0, visibility: 0.92 }
    lm[0] = { x: 0.53, y: 0.20, z: 0, visibility: 0.80 }
    lm[7] = { x: 0.50, y: 0.22, z: 0, visibility: 0.40 }
    lm[8] = { x: 0.53, y: 0.22, z: 0, visibility: 0.85 }
    lm[23] = { x: 0.47, y: 0.60, z: 0, visibility: 0.40 }
    lm[24] = { x: 0.53, y: 0.60, z: 0, visibility: 0.80 }
  }

  return lm
}

function makeMask(width: number, height: number, bodyLeft: number, bodyRight: number): Float32Array {
  const mask = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = bodyLeft; x <= bodyRight && x < width; x++) {
      mask[y * width + x] = 1.0
    }
  }
  return mask
}

// ─── detectSidePose tests ───

describe('detectSidePose', () => {
  it('frontal pose → not side', () => {
    const result = detectSidePose({ landmarks: makeLandmarks() })
    expect(result.isSide).toBe(false)
    expect(result.facingDirection).toBeNull()
  })

  it('left side pose → isSide + left direction', () => {
    const result = detectSidePose({
      landmarks: makeSideLandmarks('left'),
      frontalShoulderWidth: 0.30,
    })
    expect(result.isSide).toBe(true)
    expect(result.facingDirection).toBe('left')
    expect(result.agreeCount).toBeGreaterThanOrEqual(2)
  })

  it('right side pose → isSide + right direction', () => {
    const result = detectSidePose({
      landmarks: makeSideLandmarks('right'),
      frontalShoulderWidth: 0.30,
    })
    expect(result.isSide).toBe(true)
    expect(result.facingDirection).toBe('right')
  })

  it('null landmarks → not side', () => {
    const result = detectSidePose({ landmarks: null })
    expect(result.isSide).toBe(false)
    expect(result.agreeCount).toBe(0)
  })

  it('too few landmarks → not side', () => {
    const result = detectSidePose({ landmarks: Array(10).fill({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }) })
    expect(result.isSide).toBe(false)
  })
})

// ─── extractSideDepths tests ───

describe('extractSideDepths', () => {
  it('returns depths from side silhouette', () => {
    const landmarks = makeSideLandmarks('left')
    const maskWidth = 100
    const maskHeight = 100
    // 측면 실루엣: 좁은 수평 너비 (예: x=40~60 → width=21px)
    const mask = makeMask(maskWidth, maskHeight, 40, 60)
    const scale = 5.0 // cm/normalized unit

    const result = extractSideDepths({
      segmentationMask: mask,
      maskWidth,
      maskHeight,
      landmarks,
      scale,
    })

    // 21px wide on a 100px mask → 0.21 normalized → 0.21 * 5.0 = 1.05cm
    expect(result.chest_depth_cm).toBeGreaterThan(0)
    expect(result.waist_depth_cm).toBeGreaterThan(0)
    expect(result.hip_depth_cm).toBeGreaterThan(0)
  })

  it('null mask → null depths', () => {
    const result = extractSideDepths({
      segmentationMask: null,
      maskWidth: 100,
      maskHeight: 100,
      landmarks: makeSideLandmarks('left'),
      scale: 5.0,
    })

    expect(result.chest_depth_cm).toBeNull()
    expect(result.waist_depth_cm).toBeNull()
    expect(result.hip_depth_cm).toBeNull()
  })

  it('zero scale → null depths', () => {
    const result = extractSideDepths({
      segmentationMask: makeMask(100, 100, 40, 60),
      maskWidth: 100,
      maskHeight: 100,
      landmarks: makeSideLandmarks('left'),
      scale: 0,
    })

    expect(result.chest_depth_cm).toBeNull()
  })

  it('null landmarks → null depths', () => {
    const result = extractSideDepths({
      segmentationMask: makeMask(100, 100, 40, 60),
      maskWidth: 100,
      maskHeight: 100,
      landmarks: null,
      scale: 5.0,
    })

    expect(result.chest_depth_cm).toBeNull()
  })

  it('empty mask (no foreground) → null depths', () => {
    const mask = new Float32Array(100 * 100) // all zeros
    const result = extractSideDepths({
      segmentationMask: mask,
      maskWidth: 100,
      maskHeight: 100,
      landmarks: makeSideLandmarks('left'),
      scale: 5.0,
    })

    expect(result.chest_depth_cm).toBeNull()
    expect(result.waist_depth_cm).toBeNull()
    expect(result.hip_depth_cm).toBeNull()
  })

  it('scale proportional: wider body → larger depth', () => {
    const landmarks = makeSideLandmarks('left')
    const narrow = extractSideDepths({
      segmentationMask: makeMask(100, 100, 45, 55),
      maskWidth: 100,
      maskHeight: 100,
      landmarks,
      scale: 5.0,
    })
    const wide = extractSideDepths({
      segmentationMask: makeMask(100, 100, 30, 70),
      maskWidth: 100,
      maskHeight: 100,
      landmarks,
      scale: 5.0,
    })

    expect(wide.chest_depth_cm).toBeGreaterThan(narrow.chest_depth_cm!)
  })
})
