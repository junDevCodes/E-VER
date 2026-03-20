import { describe, it, expect, vi, afterEach } from 'vitest'
import { checkBacklight, classifyBacklightResult } from '../check-backlight'
import {
  computeRoiLuma,
  computeBackgroundLuma,
  computeFaceBoundingBox,
  computeBodyBoundingBox,
} from '../luma-utils'
import {
  LUMA_RATIO_NORMAL,
  LUMA_RATIO_SEVERE,
  BACKLIGHT_STALE_THRESHOLD_MS,
  QUALITY_GATE_GRADES,
  STRONG_BACKLIGHT,
  WEAK_BACKLIGHT,
} from '../constants'
import type { Landmark } from '../contracts'

// ---- luma-utils unit tests ----

describe('computeRoiLuma', () => {
  it('computes mean luma for a ROI', () => {
    // 4x4 buffer, all pixels = 100
    const buffer = new Uint8Array(16).fill(100)
    const result = computeRoiLuma(buffer, 4, 4, { x: 1, y: 1, w: 2, h: 2 })
    expect(result.mean).toBe(100)
    expect(result.pixelCount).toBe(4)
  })

  it('returns fallback for null buffer', () => {
    const result = computeRoiLuma(null, 4, 4, { x: 0, y: 0, w: 2, h: 2 })
    expect(result.mean).toBe(0)
    expect(result.pixelCount).toBe(0)
  })

  it('returns fallback for null roi', () => {
    const buffer = new Uint8Array(16).fill(50)
    const result = computeRoiLuma(buffer, 4, 4, null)
    expect(result.mean).toBe(0)
    expect(result.pixelCount).toBe(0)
  })

  it('clamps ROI to buffer boundaries', () => {
    const buffer = new Uint8Array(16).fill(80)
    const result = computeRoiLuma(buffer, 4, 4, { x: -1, y: -1, w: 3, h: 3 })
    // clamps to (0,0)-(2,2) = 4 pixels
    expect(result.pixelCount).toBe(4)
    expect(result.mean).toBe(80)
  })
})

describe('computeBackgroundLuma', () => {
  it('computes mean luma excluding ROI', () => {
    // 4x4 buffer: ROI pixels = 200, background = 50
    const buffer = new Uint8Array(16).fill(50)
    // Set ROI area (1,1)-(3,3) to 200
    buffer[5] = 200; buffer[6] = 200
    buffer[9] = 200; buffer[10] = 200
    const result = computeBackgroundLuma(buffer, 4, 4, { x: 1, y: 1, w: 2, h: 2 })
    expect(result.pixelCount).toBe(12) // 16 - 4
    expect(result.mean).toBe(50)
  })

  it('returns fallback for null buffer', () => {
    const result = computeBackgroundLuma(null, 4, 4, { x: 0, y: 0, w: 2, h: 2 })
    expect(result.mean).toBe(0)
    expect(result.pixelCount).toBe(0)
  })
})

describe('computeFaceBoundingBox', () => {
  it('computes bounding box from face landmarks', () => {
    const landmarks: Landmark[] = Array.from({ length: 11 }, (_, i) => ({
      x: 0.4 + i * 0.01,
      y: 0.3 + i * 0.005,
    }))
    const box = computeFaceBoundingBox(landmarks, 640, 480)
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.w).toBeGreaterThan(0)
    expect(box!.h).toBeGreaterThan(0)
  })

  it('returns null for empty landmarks', () => {
    expect(computeFaceBoundingBox([], 640, 480)).toBeNull()
  })

  it('returns null for insufficient valid landmarks', () => {
    expect(computeFaceBoundingBox([{ x: 0.5, y: 0.5 }], 640, 480)).toBeNull()
  })
})

describe('computeBodyBoundingBox', () => {
  it('computes body bounding box from body landmarks', () => {
    const landmarks: Landmark[] = []
    // nose
    landmarks[0] = { x: 0.5, y: 0.15 }
    // shoulders
    landmarks[11] = { x: 0.35, y: 0.3 }
    landmarks[12] = { x: 0.65, y: 0.3 }
    // hips
    landmarks[23] = { x: 0.4, y: 0.55 }
    landmarks[24] = { x: 0.6, y: 0.55 }
    // ankles
    landmarks[27] = { x: 0.42, y: 0.9 }
    landmarks[28] = { x: 0.58, y: 0.9 }
    const box = computeBodyBoundingBox(landmarks, 640, 480)
    expect(box).not.toBeNull()
    expect(box!.w).toBeGreaterThan(0)
    expect(box!.h).toBeGreaterThan(0)
  })

  it('returns null for empty landmarks', () => {
    expect(computeBodyBoundingBox([], 640, 480)).toBeNull()
  })
})

// ---- checkBacklight tests ----

// Mock extractLuma to avoid canvas dependency in tests
vi.mock('../luma-utils', async () => {
  const actual = await vi.importActual<typeof import('../luma-utils')>('../luma-utils')
  return {
    ...actual,
    extractLuma: vi.fn(),
  }
})

// Re-import after mock
import { extractLuma } from '../luma-utils'

const mockedExtractLuma = extractLuma as ReturnType<typeof vi.fn>

function makeLandmarks(): Landmark[] {
  // Standard face + body landmarks for testing
  const landmarks: Landmark[] = []
  // Face landmarks 0-10
  for (let i = 0; i <= 10; i++) {
    landmarks[i] = { x: 0.45 + i * 0.01, y: 0.1 + i * 0.005 }
  }
  // Shoulders
  landmarks[11] = { x: 0.35, y: 0.3 }
  landmarks[12] = { x: 0.65, y: 0.3 }
  // Hips
  landmarks[23] = { x: 0.4, y: 0.55 }
  landmarks[24] = { x: 0.6, y: 0.55 }
  // Ankles
  landmarks[27] = { x: 0.42, y: 0.9 }
  landmarks[28] = { x: 0.58, y: 0.9 }
  return landmarks
}

function createLumaBuffer(
  width: number,
  height: number,
  fgLuma: number,
  bgLuma: number,
  landmarks: Landmark[],
  videoWidth: number,
  videoHeight: number,
): Uint8Array {
  // Create a luma buffer where face ROI pixels = fgLuma and rest = bgLuma
  const scaleX = width / videoWidth
  const scaleY = height / videoHeight

  const buf = new Uint8Array(width * height).fill(bgLuma)

  // Fill body region with a middle value
  const bodyBox = computeBodyBoundingBox(landmarks, videoWidth, videoHeight)
  if (bodyBox) {
    const x0 = Math.max(0, Math.floor(bodyBox.x * scaleX))
    const y0 = Math.max(0, Math.floor(bodyBox.y * scaleY))
    const x1 = Math.min(width, Math.ceil((bodyBox.x + bodyBox.w) * scaleX))
    const y1 = Math.min(height, Math.ceil((bodyBox.y + bodyBox.h) * scaleY))
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        buf[y * width + x] = fgLuma
      }
    }
  }

  // Fill face ROI with foreground luma
  const faceBox = computeFaceBoundingBox(landmarks, videoWidth, videoHeight)
  if (faceBox) {
    const fx0 = Math.max(0, Math.floor(faceBox.x * scaleX))
    const fy0 = Math.max(0, Math.floor(faceBox.y * scaleY))
    const fx1 = Math.min(width, Math.ceil((faceBox.x + faceBox.w) * scaleX))
    const fy1 = Math.min(height, Math.ceil((faceBox.y + faceBox.h) * scaleY))
    for (let y = fy0; y < fy1; y++) {
      for (let x = fx0; x < fx1; x++) {
        buf[y * width + x] = fgLuma
      }
    }
  }

  return buf
}

const VIDEO_WIDTH = 1280
const VIDEO_HEIGHT = 720
const EXTRACT_W = 160
const EXTRACT_H = 120

function setupLumaBuffer(fgLuma: number, bgLuma: number): Landmark[] {
  const landmarks = makeLandmarks()
  const buf = createLumaBuffer(EXTRACT_W, EXTRACT_H, fgLuma, bgLuma, landmarks, VIDEO_WIDTH, VIDEO_HEIGHT)
  mockedExtractLuma.mockReturnValue(buf)
  return landmarks
}

const VIDEO_ELEMENT = { tagName: 'VIDEO' }

describe('checkBacklight', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('returns default result for empty landmarks', () => {
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: [],
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
    expect(result.severity).toBe('none')
  })

  it('returns default result for null videoElement', () => {
    const result = checkBacklight({
      videoElement: null,
      filteredLandmarks: makeLandmarks(),
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
  })

  // -- Boundary: luma ratio 0.6 exactly -> normal pass --

  it('luma ratio 0.6 exactly -> normal pass', () => {
    // fg=60, bg=100 -> ratio=0.6
    const landmarks = setupLumaBuffer(60, 100)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: landmarks,
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
      frameTimestampMs: 1000,
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
    expect(result.severity).toBe('none')
    expect(result.lumaRatio).toBeGreaterThanOrEqual(LUMA_RATIO_NORMAL)
  })

  // -- Boundary: luma ratio 0.59 -> weak backlight warning --

  it('luma ratio below 0.6 -> WEAK_BACKLIGHT warning, pass', () => {
    // fg=59, bg=100 -> ratio=0.59
    const landmarks = setupLumaBuffer(59, 100)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: landmarks,
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
      frameTimestampMs: 1000,
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
    expect(result.severity).toBe('weak')
    expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.estimate)
  })

  // -- Boundary: luma ratio 0.4 exactly -> weak backlight (boundary, still pass) --

  it('luma ratio 0.4 exactly -> WEAK_BACKLIGHT warning, pass (boundary)', () => {
    // fg=40, bg=100 -> ratio=0.4
    const landmarks = setupLumaBuffer(40, 100)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: landmarks,
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
      frameTimestampMs: 1000,
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
    expect(result.severity).toBe('weak')
  })

  // -- Boundary: luma ratio 0.39 -> strong backlight reject --

  it('luma ratio below 0.4 -> STRONG_BACKLIGHT reject', () => {
    // fg=39, bg=100 -> ratio=0.39
    const landmarks = setupLumaBuffer(39, 100)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: landmarks,
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
      frameTimestampMs: 1000,
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(false)
    expect(result.severity).toBe('strong')
    expect(result.recommendedGrade).toBe(QUALITY_GATE_GRADES.reject)
  })

  // -- mask null -> landmark fallback, dataSource='landmark_fallback' --

  it('mask null -> landmark fallback path', () => {
    const landmarks = setupLumaBuffer(80, 100)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: landmarks,
      segmentationMask: null,
      maskTimestampMs: null,
      frameTimestampMs: 1000,
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
    })
    expect(result.dataSource).toBe('landmark_fallback')
    expect(result.maskFresh).toBe(false)
    expect(result.evaluated).toBe(true)
  })

  // -- mask stale (500ms exceeded) -> fallback + maskFresh=false --

  it('mask stale (>500ms) -> landmark_fallback + maskFresh=false', () => {
    const landmarks = setupLumaBuffer(80, 100)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: landmarks,
      segmentationMask: { width: 160, height: 120 },
      maskTimestampMs: 400,
      frameTimestampMs: 1000, // delta = 600 > 500
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
    })
    expect(result.dataSource).toBe('landmark_fallback')
    expect(result.maskFresh).toBe(false)
  })

  // -- mask fresh (500ms exactly) -> segmentation path --

  it('mask fresh (delta=500ms exactly) -> segmentation dataSource', () => {
    const landmarks = setupLumaBuffer(80, 100)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: landmarks,
      segmentationMask: { width: 160, height: 120 },
      maskTimestampMs: 500,
      frameTimestampMs: 1000, // delta = 500 exactly -> fresh
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
    })
    expect(result.dataSource).toBe('segmentation')
    expect(result.maskFresh).toBe(true)
  })

  // -- extractLuma returns null -> default result --

  it('extractLuma failure -> default pass result', () => {
    mockedExtractLuma.mockReturnValue(null)
    const result = checkBacklight({
      videoElement: VIDEO_ELEMENT,
      filteredLandmarks: makeLandmarks(),
      videoWidth: VIDEO_WIDTH,
      videoHeight: VIDEO_HEIGHT,
      gradeCap: QUALITY_GATE_GRADES.standard,
      frameTimestampMs: 1000,
    })
    expect(result.passed).toBe(true)
    expect(result.severity).toBe('none')
  })
})

// ---- classifyBacklightResult tests ----

describe('classifyBacklightResult', () => {
  it('strong backlight -> STRONG_BACKLIGHT reject code', () => {
    const { rejectReason, warning } = classifyBacklightResult({ severity: 'strong', passed: false })
    expect(rejectReason).toBe(STRONG_BACKLIGHT)
    expect(warning).toBeNull()
  })

  it('weak backlight -> WEAK_BACKLIGHT warning code', () => {
    const { rejectReason, warning } = classifyBacklightResult({ severity: 'weak', passed: true })
    expect(rejectReason).toBeNull()
    expect(warning).toBe(WEAK_BACKLIGHT)
  })

  it('normal -> no reject or warning', () => {
    const { rejectReason, warning } = classifyBacklightResult({ severity: 'none', passed: true })
    expect(rejectReason).toBeNull()
    expect(warning).toBeNull()
  })

  it('null result -> no reject or warning', () => {
    const { rejectReason, warning } = classifyBacklightResult(null)
    expect(rejectReason).toBeNull()
    expect(warning).toBeNull()
  })
})
