import { describe, it, expect } from 'vitest'
import {
  extractSilhouetteBounds,
  extractSilhouetteWidth,
  extractWidthAtLandmarkY,
  extractChestWidth,
  extractWaistWidth,
  extractHipWidth,
} from '../silhouette-width'
import { LANDMARK, WAIST_Y_INTERPOLATION_RATIO, SILHOUETTE_MULTI_ROW_RADIUS } from '../constants'
import type { Landmark } from '../constants'

// ─── helpers ───

/**
 * w×h mock mask를 생성한다.
 * fill(row, startX, endX)로 특정 행의 foreground 영역을 지정한다.
 */
function createMockMask(width: number, height: number) {
  const mask = new Uint8Array(width * height)
  return {
    data: mask,
    fill(row: number, startX: number, endX: number) {
      for (let x = startX; x <= endX; x++) {
        mask[row * width + x] = 1
      }
      return this
    },
    fillAll(startX: number, endX: number) {
      for (let row = 0; row < height; row++) {
        this.fill(row, startX, endX)
      }
      return this
    },
  }
}

/**
 * normalized 좌표로 landmark 배열을 생성한다.
 * entries: { [index]: { x, y } }
 */
function createLandmarks(entries: Record<number, { x: number; y: number }> = {}): (Landmark | null)[] {
  const landmarks: (Landmark | null)[] = new Array(33).fill(null)
  for (const [idx, coords] of Object.entries(entries)) {
    landmarks[Number(idx)] = { x: coords.x, y: coords.y }
  }
  return landmarks
}

// ─── extractSilhouetteWidth ───

describe('extractSilhouetteWidth', () => {
  it('정상 mask에서 foreground 너비를 반환한다', () => {
    const m = createMockMask(100, 100)
    m.fill(50, 20, 79) // row 50: x=20~79, 너비=60

    const result = extractSilhouetteWidth(m.data, 100, 100, 0.505) // round(0.505*99) = 50
    expect(result).toBe(60)
  })

  it('y=0 (최상단 행)에서 동작한다', () => {
    const m = createMockMask(50, 50)
    m.fill(0, 10, 39) // row 0: 너비=30

    expect(extractSilhouetteWidth(m.data, 50, 50, 0)).toBe(30)
  })

  it('y=1 (최하단 행)에서 동작한다', () => {
    const m = createMockMask(50, 50)
    m.fill(49, 5, 44) // row 49: 너비=40

    expect(extractSilhouetteWidth(m.data, 50, 50, 1.0)).toBe(40)
  })

  it('foreground pixel이 하나만 있으면 너비 1을 반환한다', () => {
    const m = createMockMask(100, 100)
    m.fill(25, 50, 50) // single pixel

    expect(extractSilhouetteWidth(m.data, 100, 100, 0.2525)).toBe(1)
  })

  it('foreground pixel이 없는 행에서 null을 반환한다', () => {
    const m = createMockMask(100, 100)
    // row 50은 비어있음

    expect(extractSilhouetteWidth(m.data, 100, 100, 0.505)).toBeNull()
  })

  it('mask가 null이면 null을 반환한다', () => {
    expect(extractSilhouetteWidth(null, 100, 100, 0.5)).toBeNull()
  })

  it('maskWidth가 0이면 null을 반환한다', () => {
    expect(extractSilhouetteWidth(new Uint8Array(100), 0, 100, 0.5)).toBeNull()
  })

  it('maskHeight가 0이면 null을 반환한다', () => {
    expect(extractSilhouetteWidth(new Uint8Array(100), 100, 0, 0.5)).toBeNull()
  })

  it('yNormalized가 음수이면 null을 반환한다', () => {
    const m = createMockMask(10, 10)
    m.fillAll(2, 7)
    expect(extractSilhouetteWidth(m.data, 10, 10, -0.1)).toBeNull()
  })

  it('yNormalized가 1 초과이면 null을 반환한다', () => {
    const m = createMockMask(10, 10)
    m.fillAll(2, 7)
    expect(extractSilhouetteWidth(m.data, 10, 10, 1.1)).toBeNull()
  })

  it('yNormalized가 NaN이면 null을 반환한다', () => {
    expect(extractSilhouetteWidth(new Uint8Array(100), 10, 10, NaN)).toBeNull()
  })

  it('갭이 있는 foreground에서 최외곽 거리를 반환한다', () => {
    const m = createMockMask(100, 100)
    // row 50: x=10과 x=90만 foreground (중간에 갭)
    m.data[50 * 100 + 10] = 1
    m.data[50 * 100 + 90] = 1

    expect(extractSilhouetteWidth(m.data, 100, 100, 0.505)).toBe(81) // 90-10+1
  })
})

// ─── extractSilhouetteBounds (multi-row median) ───

describe('extractSilhouetteBounds multi-row median', () => {
  it('SILHOUETTE_MULTI_ROW_RADIUS=2 상수가 정의되어 있다', () => {
    expect(SILHOUETTE_MULTI_ROW_RADIUS).toBe(2)
  })

  it('균일한 mask에서 모든 row가 같은 너비이면 동일 결과를 반환한다', () => {
    const m = createMockMask(100, 100)
    m.fillAll(20, 79) // 전 행 너비=60

    const bounds = extractSilhouetteBounds(m.data, 100, 100, 0.505)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(20)
    expect(bounds!.right).toBe(79)
    expect(bounds!.width).toBe(60)
  })

  it('row별 너비가 다를 때 median이 적용된다', () => {
    // 100x100 mask, target row = 50 (yNorm ≈ 0.505)
    // rows 48~52를 스캔, 각 row에 다른 너비:
    //   row 48: left=18, right=81 → width=64
    //   row 49: left=20, right=79 → width=60
    //   row 50: left=20, right=79 → width=60  (center)
    //   row 51: left=22, right=77 → width=56
    //   row 52: left=15, right=84 → width=70  (outlier)
    // lefts sorted: [15, 18, 20, 20, 22] → median = 20
    // rights sorted: [77, 79, 79, 81, 84] → median = 79
    // width = 79 - 20 + 1 = 60
    const m = createMockMask(100, 100)
    m.fill(48, 18, 81)
    m.fill(49, 20, 79)
    m.fill(50, 20, 79)
    m.fill(51, 22, 77)
    m.fill(52, 15, 84) // outlier

    const bounds = extractSilhouetteBounds(m.data, 100, 100, 0.505)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(20)
    expect(bounds!.right).toBe(79)
    expect(bounds!.width).toBe(60)
  })

  it('outlier row가 있어도 median으로 억제된다', () => {
    // 5 rows: 4개는 left=30,right=69 (width=40), 1개는 left=10,right=89 (width=80)
    const m = createMockMask(100, 100)
    m.fill(48, 30, 69)
    m.fill(49, 30, 69)
    m.fill(50, 10, 89) // outlier center
    m.fill(51, 30, 69)
    m.fill(52, 30, 69)
    // lefts sorted: [10, 30, 30, 30, 30] → median = 30
    // rights sorted: [69, 69, 69, 69, 89] → median = 69

    const bounds = extractSilhouetteBounds(m.data, 100, 100, 0.505)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(30)
    expect(bounds!.right).toBe(69)
    expect(bounds!.width).toBe(40)
  })

  it('상단 가장자리(y=0)에서 가용 row만 사용한다', () => {
    // 50x50 mask, row 0 target. rowMin=0, rowMax=2 → 3 rows only
    const m = createMockMask(50, 50)
    m.fill(0, 10, 39) // width=30
    m.fill(1, 12, 37) // width=26
    m.fill(2, 8, 41)  // width=34
    // lefts sorted: [8, 10, 12] → median = 10
    // rights sorted: [37, 39, 41] → median = 39

    const bounds = extractSilhouetteBounds(m.data, 50, 50, 0)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(10)
    expect(bounds!.right).toBe(39)
    expect(bounds!.width).toBe(30)
  })

  it('하단 가장자리(y=1)에서 가용 row만 사용한다', () => {
    // 50x50 mask, row 49 target. rowMin=47, rowMax=49 → 3 rows only
    const m = createMockMask(50, 50)
    m.fill(47, 14, 35) // width=22
    m.fill(48, 10, 39) // width=30
    m.fill(49, 12, 37) // width=26
    // lefts sorted: [10, 12, 14] → median = 12
    // rights sorted: [35, 37, 39] → median = 37

    const bounds = extractSilhouetteBounds(m.data, 50, 50, 1.0)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(12)
    expect(bounds!.right).toBe(37)
    expect(bounds!.width).toBe(26)
  })

  it('일부 인접 row에 foreground가 없으면 유효한 row만으로 median을 계산한다', () => {
    // row 49, 51은 비어있음. row 48, 50, 52만 유효
    const m = createMockMask(100, 100)
    m.fill(48, 25, 74) // width=50
    // row 49: empty
    m.fill(50, 20, 79) // width=60
    // row 51: empty
    m.fill(52, 22, 77) // width=56
    // lefts sorted: [20, 22, 25] → median = 22
    // rights sorted: [74, 77, 79] → median = 77

    const bounds = extractSilhouetteBounds(m.data, 100, 100, 0.505)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(22)
    expect(bounds!.right).toBe(77)
    expect(bounds!.width).toBe(56)
  })

  it('인접 row 전부 비어있고 center row만 유효하면 center row 결과를 반환한다', () => {
    const m = createMockMask(100, 100)
    m.fill(50, 30, 69) // width=40, center only

    const bounds = extractSilhouetteBounds(m.data, 100, 100, 0.505)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(30)
    expect(bounds!.right).toBe(69)
    expect(bounds!.width).toBe(40)
  })

  it('짝수 개 유효 row에서 median이 올바르게 계산된다', () => {
    // 4 rows valid (row 49 empty)
    const m = createMockMask(100, 100)
    m.fill(48, 20, 79) // left=20, right=79
    // row 49: empty
    m.fill(50, 22, 77) // left=22, right=77
    m.fill(51, 24, 75) // left=24, right=75
    m.fill(52, 18, 81) // left=18, right=81
    // lefts sorted: [18, 20, 22, 24] → median = round((20+22)/2) = 21
    // rights sorted: [75, 77, 79, 81] → median = round((77+79)/2) = 78

    const bounds = extractSilhouetteBounds(m.data, 100, 100, 0.505)
    expect(bounds).not.toBeNull()
    expect(bounds!.left).toBe(21)
    expect(bounds!.right).toBe(78)
    expect(bounds!.width).toBe(58)
  })
})

// ─── extractWidthAtLandmarkY ───

describe('extractWidthAtLandmarkY', () => {
  it('랜드마크 y좌표 평균에서 너비를 추출한다', () => {
    const m = createMockMask(100, 100)
    // row 50 center, multi-row scans rows 48~52
    for (let r = 48; r <= 52; r++) m.fill(r, 15, 84) // 너비=70

    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.3, y: 0.505 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.7, y: 0.505 },
    })

    const result = extractWidthAtLandmarkY(
      m.data, 100, 100, landmarks as Landmark[],
      [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER]
    )
    expect(result).toBe(70)
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(extractWidthAtLandmarkY(new Uint8Array(100), 10, 10, null, [0])).toBeNull()
  })

  it('landmarkIndices가 빈 배열이면 null을 반환한다', () => {
    const landmarks = createLandmarks({ 0: { x: 0.5, y: 0.5 } })
    expect(extractWidthAtLandmarkY(new Uint8Array(100), 10, 10, landmarks as Landmark[], [])).toBeNull()
  })

  it('해당 인덱스의 landmark가 null이면 null을 반환한다', () => {
    const landmarks = createLandmarks({}) // 모두 null
    expect(extractWidthAtLandmarkY(new Uint8Array(100), 10, 10, landmarks as Landmark[], [0, 1])).toBeNull()
  })

  it('일부 landmark만 유효하면 유효한 것의 y 평균을 사용한다', () => {
    const m = createMockMask(100, 100)
    // row 50 center, multi-row scans rows 48~52
    for (let r = 48; r <= 52; r++) m.fill(r, 20, 79) // 너비=60

    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.3, y: 0.505 },
      // RIGHT_SHOULDER는 null
    })

    const result = extractWidthAtLandmarkY(
      m.data, 100, 100, landmarks as Landmark[],
      [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER]
    )
    expect(result).toBe(60)
  })
})

// ─── extractChestWidth ───

describe('extractChestWidth', () => {
  it('어깨 중간점 y에서 가슴 너비를 추출한다', () => {
    const m = createMockMask(100, 100)
    // 어깨 y = 0.3 → row = round(0.3*99) = 30, multi-row scans rows 28~32
    for (let r = 28; r <= 32; r++) m.fill(r, 10, 89) // 너비=80

    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.2, y: 0.3 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.8, y: 0.3 },
    })

    expect(extractChestWidth(m.data, 100, 100, landmarks as Landmark[])).toBe(80)
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(extractChestWidth(new Uint8Array(100), 10, 10, null)).toBeNull()
  })
})

// ─── extractWaistWidth ───

describe('extractWaistWidth', () => {
  it('어깨-힙 중간에서 위로 30% 지점에서 허리 너비를 추출한다', () => {
    // shoulderMidY=0.3, hipMidY=0.7
    // waistY = 0.7 - (0.7 - 0.3) * 0.3 = 0.7 - 0.12 = 0.58
    // row = round(0.58 * 99) = round(57.42) = 57, multi-row scans rows 55~59
    const m = createMockMask(100, 100)
    for (let r = 55; r <= 59; r++) m.fill(r, 25, 74) // 너비=50

    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.3, y: 0.3 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.7, y: 0.3 },
      [LANDMARK.LEFT_HIP]: { x: 0.35, y: 0.7 },
      [LANDMARK.RIGHT_HIP]: { x: 0.65, y: 0.7 },
    })

    expect(extractWaistWidth(m.data, 100, 100, landmarks as Landmark[])).toBe(50)
  })

  it('어깨 또는 힙 landmark가 없으면 null을 반환한다', () => {
    const landmarks = createLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.3, y: 0.3 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.7, y: 0.3 },
      // 힙 없음
    })

    expect(extractWaistWidth(new Uint8Array(100), 10, 10, landmarks as Landmark[])).toBeNull()
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(extractWaistWidth(new Uint8Array(100), 10, 10, null)).toBeNull()
  })

  it('WAIST_Y_INTERPOLATION_RATIO=0.30이 상수로 적용된다', () => {
    expect(WAIST_Y_INTERPOLATION_RATIO).toBe(0.30)
  })
})

// ─── extractHipWidth ───

describe('extractHipWidth', () => {
  it('힙 중간점 y에서 힙 너비를 추출한다', () => {
    const m = createMockMask(100, 100)
    // 힙 y = 0.7 → row = round(0.7*99) = 69, multi-row scans rows 67~71
    for (let r = 67; r <= 71; r++) m.fill(r, 15, 84) // 너비=70

    const landmarks = createLandmarks({
      [LANDMARK.LEFT_HIP]: { x: 0.35, y: 0.7 },
      [LANDMARK.RIGHT_HIP]: { x: 0.65, y: 0.7 },
    })

    expect(extractHipWidth(m.data, 100, 100, landmarks as Landmark[])).toBe(70)
  })

  it('힙 landmark가 없으면 null을 반환한다', () => {
    const landmarks = createLandmarks({})
    expect(extractHipWidth(new Uint8Array(100), 10, 10, landmarks as Landmark[])).toBeNull()
  })
})

// ─── multi-row median CV% 개선 검증 ───

describe('multi-row median: 프레임간 변동 CV% 개선', () => {
  /**
   * 프레임마다 foreground 경계가 ±jitter만큼 흔들리는 mask 시퀀스를 시뮬레이션한다.
   * single-row (center only) 방식과 multi-row median 방식의 CV%를 비교한다.
   */
  it('multi-row median이 single-row 대비 프레임간 width 변동을 줄인다', () => {
    const W = 200
    const H = 200
    const baseLeft = 40
    const baseRight = 159 // base width = 120
    const targetYNorm = 0.5 // center row = 100
    const frameCount = 20

    // 프레임별 jitter seed (각 row에 ±0~5 px 편차 부여)
    const jitters = [
      [0, 0, 0, 0, 0],
      [2, -1, 3, -2, 1],
      [-3, 4, -1, 2, -4],
      [5, -5, 2, -3, 4],
      [-2, 1, -4, 5, -1],
      [3, -3, 0, 1, -2],
      [-1, 5, -5, 3, 0],
      [4, -2, 1, -1, 2],
      [-4, 3, -2, 0, 5],
      [1, -4, 4, -5, 3],
      [0, 2, -3, 4, -1],
      [-5, 0, 5, -2, 1],
      [3, 1, -1, 2, -3],
      [-1, -2, 3, -4, 5],
      [2, 4, -5, 1, 0],
      [-3, -1, 2, 5, -4],
      [4, 0, -2, -3, 3],
      [1, -5, 4, 0, -2],
      [-2, 3, 0, -1, 5],
      [5, -3, 1, 4, -5],
    ]

    const multiRowWidths: number[] = []
    const singleRowWidths: number[] = []

    for (let frame = 0; frame < frameCount; frame++) {
      const mask = new Uint8Array(W * H)
      const jitter = jitters[frame]

      // center row ± SILHOUETTE_MULTI_ROW_RADIUS 범위의 각 row에 jitter 적용
      for (let ri = 0; ri < 2 * SILHOUETTE_MULTI_ROW_RADIUS + 1; ri++) {
        const row = 100 - SILHOUETTE_MULTI_ROW_RADIUS + ri
        const jitterVal = jitter[ri]
        const left = Math.max(0, baseLeft + jitterVal)
        const right = Math.min(W - 1, baseRight - jitterVal)
        for (let x = left; x <= right; x++) {
          mask[row * W + x] = 1
        }
      }

      // multi-row median result (실제 함수 사용)
      const bounds = extractSilhouetteBounds(mask, W, H, targetYNorm)
      if (bounds) multiRowWidths.push(bounds.width)

      // single-row center만의 width (비교 기준)
      const centerRow = Math.round(targetYNorm * (H - 1))
      let sLeft = -1, sRight = -1
      for (let x = 0; x < W; x++) {
        if (mask[centerRow * W + x] > 0) {
          if (sLeft === -1) sLeft = x
          sRight = x
        }
      }
      if (sLeft !== -1) singleRowWidths.push(sRight - sLeft + 1)
    }

    // CV% 계산: std / mean * 100
    function computeCV(values: number[]): number {
      const mean = values.reduce((a, b) => a + b, 0) / values.length
      const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length
      return (Math.sqrt(variance) / mean) * 100
    }

    const singleRowCV = computeCV(singleRowWidths)
    const multiRowCV = computeCV(multiRowWidths)

    // multi-row median의 CV%가 single-row보다 작아야 한다
    expect(multiRowCV).toBeLessThan(singleRowCV)
    // multi-row median으로 변동이 유의미하게 감소해야 한다 (최소 30% 이상 개선)
    expect(multiRowCV).toBeLessThan(singleRowCV * 0.7)
  })
})
