import { describe, it, expect } from 'vitest'
import { checkMultiPerson } from '../check-multi-person'
import { extractConnectedComponents, filterComponentsByArea } from '../connected-component'
import type { ConnectedComponent } from '../connected-component'
import {
  MULTI_PERSON_DETECTED,
  MULTI_PERSON_MIN_AREA_RATIO,
  BACKLIGHT_STALE_THRESHOLD_MS,
} from '../constants'

// --- Helper: create a mask with N separated blobs ---

function createMaskWithBlobs(
  width: number,
  height: number,
  blobAreaFractions: number[],
): { data: Uint8Array; width: number; height: number; totalExpected: number } {
  const data = new Uint8Array(width * height)

  const blobCount = blobAreaFractions.length
  if (blobCount === 0) return { data, width, height, totalExpected: 0 }

  const gapRows = blobCount + 1
  const availableRows = height - gapRows
  if (availableRows <= 0) return { data, width, height, totalExpected: 0 }

  const totalFraction = blobAreaFractions.reduce((sum, f) => sum + f, 0)

  let currentY = 1
  let totalForeground = 0

  for (let i = 0; i < blobCount; i++) {
    const fraction = blobAreaFractions[i] / totalFraction
    const blobRows = Math.max(1, Math.floor(availableRows * fraction))
    const blobWidth = width

    for (let y = currentY; y < currentY + blobRows && y < height - 1; y++) {
      for (let x = 0; x < blobWidth; x++) {
        data[y * width + x] = 1
        totalForeground++
      }
    }

    currentY += blobRows + 1
  }

  return { data, width, height, totalExpected: totalForeground }
}

function createSingleBlobMask(
  width: number,
  height: number,
): { data: Uint8Array; width: number; height: number } {
  const data = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    data[i] = 1
  }
  return { data, width, height }
}

// =============================================================================
// connected-component.ts unit tests
// =============================================================================

describe('extractConnectedComponents', () => {
  it('returns empty for null mask', () => {
    const result = extractConnectedComponents(null, 10, 10)
    expect(result.components).toEqual([])
    expect(result.totalForeground).toBe(0)
  })

  it('returns empty for all-zero mask', () => {
    const data = new Uint8Array(100) // 10x10, all zeros
    const result = extractConnectedComponents(data, 10, 10)
    expect(result.components).toEqual([])
    expect(result.totalForeground).toBe(0)
  })

  it('detects single connected region', () => {
    const { data, width, height } = createSingleBlobMask(10, 10)
    const result = extractConnectedComponents(data, width, height)
    expect(result.components.length).toBe(1)
    expect(result.totalForeground).toBe(100)
    expect(result.components[0].area).toBe(100)
  })

  it('detects two separated regions', () => {
    // Create 10x10 mask with 2 blobs separated by a gap row
    const data = new Uint8Array(100)
    // Blob 1: rows 0-3 (40 pixels)
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 10; x++) {
        data[y * 10 + x] = 1
      }
    }
    // Row 4: gap (all zeros)
    // Blob 2: rows 5-9 (50 pixels)
    for (let y = 5; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        data[y * 10 + x] = 1
      }
    }

    const result = extractConnectedComponents(data, 10, 10)
    expect(result.components.length).toBe(2)
    expect(result.totalForeground).toBe(90)
    // Sorted by area descending
    expect(result.components[0].area).toBe(50)
    expect(result.components[1].area).toBe(40)
  })

  it('detects three separated regions', () => {
    const data = new Uint8Array(150) // 10x15
    // Blob 1: rows 0-3 (40 pixels)
    for (let y = 0; y < 4; y++) for (let x = 0; x < 10; x++) data[y * 10 + x] = 1
    // Gap: row 4
    // Blob 2: rows 5-8 (40 pixels)
    for (let y = 5; y < 9; y++) for (let x = 0; x < 10; x++) data[y * 10 + x] = 1
    // Gap: row 9
    // Blob 3: rows 10-14 (50 pixels)
    for (let y = 10; y < 15; y++) for (let x = 0; x < 10; x++) data[y * 10 + x] = 1

    const result = extractConnectedComponents(data, 10, 15)
    expect(result.components.length).toBe(3)
    expect(result.totalForeground).toBe(130)
  })

  it('handles invalid dimensions', () => {
    expect(extractConnectedComponents(new Uint8Array(10), 0, 10).components).toEqual([])
    expect(extractConnectedComponents(new Uint8Array(10), 10, 0).components).toEqual([])
    expect(extractConnectedComponents(new Uint8Array(10), -1, 10).components).toEqual([])
  })
})

describe('filterComponentsByArea', () => {
  it('filters out small noise components', () => {
    const components: ConnectedComponent[] = [
      { label: 0, area: 100 },
      { label: 1, area: 3 }, // 3/103 ~ 2.9% < 5%
    ]
    const filtered = filterComponentsByArea(components, 103, MULTI_PERSON_MIN_AREA_RATIO)
    expect(filtered.length).toBe(1)
    expect(filtered[0].area).toBe(100)
  })

  it('keeps component at exactly threshold boundary (5%)', () => {
    // 5 / 100 = 0.05 exactly -> threshold = 100 * 0.05 = 5, area=5 >= 5 -> keep
    const components: ConnectedComponent[] = [
      { label: 0, area: 95 },
      { label: 1, area: 5 },
    ]
    const filtered = filterComponentsByArea(components, 100, MULTI_PERSON_MIN_AREA_RATIO)
    expect(filtered.length).toBe(2)
  })

  it('removes component just below threshold (4%)', () => {
    // 4 / 100 = 4% < 5%  -> threshold = 100 * 0.05 = 5, area=4 < 5 -> remove
    const components: ConnectedComponent[] = [
      { label: 0, area: 96 },
      { label: 1, area: 4 },
    ]
    const filtered = filterComponentsByArea(components, 100, MULTI_PERSON_MIN_AREA_RATIO)
    expect(filtered.length).toBe(1)
  })

  it('returns empty for null/invalid inputs', () => {
    expect(filterComponentsByArea(null, 100, 0.05)).toEqual([])
    expect(filterComponentsByArea([], 0, 0.05)).toEqual([])
    expect(filterComponentsByArea([], 100, NaN)).toEqual([])
  })
})

// =============================================================================
// checkMultiPerson unit tests
// =============================================================================

describe('checkMultiPerson', () => {
  const NOW = 10000

  // --- Mask null -> skip ---
  it('mask null -> evaluated=false, passed=true, method=skipped_no_mask', () => {
    const result = checkMultiPerson({
      segmentationMask: null,
      maskTimestampMs: null,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 0,
      segmentationMaskHeight: 0,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(false)
    expect(result.passed).toBe(true)
    expect(result.detectedCount).toBe(0)
    expect(result.method).toBe('skipped_no_mask')
    expect(result.pauseSuggested).toBe(false)
  })

  // --- Mask stale (>500ms) -> skip ---
  it('mask stale (501ms) -> evaluated=false, passed=true, method=skipped_stale_mask', () => {
    const mask = createSingleBlobMask(10, 10)
    const result = checkMultiPerson({
      segmentationMask: { data: mask.data, width: mask.width, height: mask.height },
      maskTimestampMs: NOW - BACKLIGHT_STALE_THRESHOLD_MS - 1,
      frameTimestampMs: NOW,
      segmentationMaskWidth: mask.width,
      segmentationMaskHeight: mask.height,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(false)
    expect(result.passed).toBe(true)
    expect(result.method).toBe('skipped_stale_mask')
  })

  // --- Mask fresh at exactly 500ms boundary -> NOT stale ---
  it('mask at exactly 500ms -> evaluated=true (not stale)', () => {
    const mask = createSingleBlobMask(10, 10)
    const result = checkMultiPerson({
      segmentationMask: { data: mask.data, width: mask.width, height: mask.height },
      maskTimestampMs: NOW - BACKLIGHT_STALE_THRESHOLD_MS,
      frameTimestampMs: NOW,
      segmentationMaskWidth: mask.width,
      segmentationMaskHeight: mask.height,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(true)
  })

  // --- Single person (1 component) -> pass ---
  it('single person (1 component 100%) -> pass', () => {
    const mask = createSingleBlobMask(20, 20)
    const result = checkMultiPerson({
      segmentationMask: { data: mask.data, width: mask.width, height: mask.height },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: mask.width,
      segmentationMaskHeight: mask.height,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
    expect(result.detectedCount).toBe(1)
    expect(result.method).toBe('segmentation_component')
    expect(result.pauseSuggested).toBe(false)
    expect(result.reason).toBeNull()
  })

  // --- Two persons (2 components, each ~50%) -> reject ---
  it('two persons (each ~50%) -> MULTI_PERSON_DETECTED reject', () => {
    // 20x20 mask, blob1 rows 0-8, gap row 9, blob2 rows 10-19
    const data = new Uint8Array(400)
    for (let y = 0; y < 9; y++) for (let x = 0; x < 20; x++) data[y * 20 + x] = 1
    for (let y = 10; y < 20; y++) for (let x = 0; x < 20; x++) data[y * 20 + x] = 1

    const result = checkMultiPerson({
      segmentationMask: { data, width: 20, height: 20 },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 20,
      segmentationMaskHeight: 20,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(false)
    expect(result.detectedCount).toBe(2)
    expect(result.reason).toBe(MULTI_PERSON_DETECTED)
    expect(result.pauseSuggested).toBe(false)
    expect(result.recommendedAction).toBe('single_person_only')
  })

  // --- Three persons -> reject + pauseSuggested ---
  it('three persons (each ~33%) -> reject + pauseSuggested=true', () => {
    const data = new Uint8Array(300) // 10x30
    // Blob 1: rows 0-8
    for (let y = 0; y < 9; y++) for (let x = 0; x < 10; x++) data[y * 10 + x] = 1
    // Gap: row 9
    // Blob 2: rows 10-18
    for (let y = 10; y < 19; y++) for (let x = 0; x < 10; x++) data[y * 10 + x] = 1
    // Gap: row 19
    // Blob 3: rows 20-29
    for (let y = 20; y < 30; y++) for (let x = 0; x < 10; x++) data[y * 10 + x] = 1

    const result = checkMultiPerson({
      segmentationMask: { data, width: 10, height: 30 },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 10,
      segmentationMaskHeight: 30,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(false)
    expect(result.detectedCount).toBe(3)
    expect(result.reason).toBe(MULTI_PERSON_DETECTED)
    expect(result.pauseSuggested).toBe(true)
    expect(result.recommendedAction).toBe('pause_measurement')
  })

  // --- Noise filtering: 2 components, 1 has area < 5% -> pass (noise removed) ---
  it('2 components, small one < 5% -> noise removed, pass', () => {
    // 100x1 mask: 96 pixels in one blob, gap, 4 pixels in another
    const data = new Uint8Array(101) // 101x1
    for (let x = 0; x < 96; x++) data[x] = 1
    // gap at x=96
    for (let x = 97; x < 101; x++) data[x] = 1

    const result = checkMultiPerson({
      segmentationMask: { data, width: 101, height: 1 },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 101,
      segmentationMaskHeight: 1,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
    expect(result.detectedCount).toBe(1)
  })

  // --- Noise filtering: 2 components, small one exactly 5% -> reject (at boundary) ---
  it('2 components, small one = 5% -> reject (boundary)', () => {
    // 100x1 mask: 95 pixels + gap + 5 pixels = 100 foreground
    const data = new Uint8Array(101) // 101x1
    for (let x = 0; x < 95; x++) data[x] = 1
    // gap at x=95
    for (let x = 96; x < 101; x++) data[x] = 1

    const result = checkMultiPerson({
      segmentationMask: { data, width: 101, height: 1 },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 101,
      segmentationMaskHeight: 1,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(false)
    expect(result.detectedCount).toBe(2)
    expect(result.reason).toBe(MULTI_PERSON_DETECTED)
  })

  // --- Empty mask (all zeros) -> pass with 0 detected ---
  it('empty foreground mask -> pass, detectedCount=0', () => {
    const data = new Uint8Array(100) // all zeros
    const result = checkMultiPerson({
      segmentationMask: { data, width: 10, height: 10 },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 10,
      segmentationMaskHeight: 10,
      gradeCap: 'standard',
    })
    expect(result.evaluated).toBe(true)
    expect(result.passed).toBe(true)
    expect(result.detectedCount).toBe(0)
  })

  // --- No options -> defensive ---
  it('no arguments -> evaluated=false, passed=true', () => {
    const result = checkMultiPerson()
    expect(result.evaluated).toBe(false)
    expect(result.passed).toBe(true)
  })

  // --- Return shape check ---
  it('return object has all required fields', () => {
    const result = checkMultiPerson({
      segmentationMask: null,
      maskTimestampMs: null,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 0,
      segmentationMaskHeight: 0,
      gradeCap: 'standard',
    })
    expect(result).toHaveProperty('evaluated')
    expect(result).toHaveProperty('passed')
    expect(result).toHaveProperty('detectedCount')
    expect(result).toHaveProperty('method')
    expect(result).toHaveProperty('pauseSuggested')
    expect(result).toHaveProperty('recommendedGrade')
    expect(result).toHaveProperty('reason')
    expect(result).toHaveProperty('recommendedAction')
  })

  // --- gradeCap passthrough ---
  it('gradeCap is passed through on non-reject result', () => {
    const mask = createSingleBlobMask(10, 10)
    const result = checkMultiPerson({
      segmentationMask: { data: mask.data, width: mask.width, height: mask.height },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: mask.width,
      segmentationMaskHeight: mask.height,
      gradeCap: 'estimate',
    })
    expect(result.recommendedGrade).toBe('estimate')
  })

  // --- Reject result always has reject grade ---
  it('reject result has recommendedGrade=reject', () => {
    const data = new Uint8Array(400) // 20x20
    for (let y = 0; y < 9; y++) for (let x = 0; x < 20; x++) data[y * 20 + x] = 1
    for (let y = 10; y < 20; y++) for (let x = 0; x < 20; x++) data[y * 20 + x] = 1

    const result = checkMultiPerson({
      segmentationMask: { data, width: 20, height: 20 },
      maskTimestampMs: NOW,
      frameTimestampMs: NOW,
      segmentationMaskWidth: 20,
      segmentationMaskHeight: 20,
      gradeCap: 'standard',
    })
    expect(result.recommendedGrade).toBe('reject')
  })
})
