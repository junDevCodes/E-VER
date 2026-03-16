import { describe, it, expect } from 'vitest'
import {
  computeLinearDistance,
  computeSegmentChainLength,
  computePixelScale,
} from '../scale-utils'
import { DEFAULT_HEIGHT_CM, LANDMARK } from '../constants'
import type { Landmark } from '../constants'

// ─── fixture helpers ───

function makeLandmark(x: number, y: number): Landmark {
  return { x, y, z: 0, visibility: 1.0 }
}

/**
 * 33-landmark 배열을 생성한다.
 * 기본: 정면 직립 자세, 수직으로 배치.
 * heightPixels: 머리(0)~발(27,28) 수직 pixel 거리
 */
function makeStandingLandmarks(heightPixels: number = 500): (Landmark | null)[] {
  const landmarks: (Landmark | null)[] = new Array(33).fill(null)

  // 머리 (NOSE = 0) → y=100
  const headY = 100
  const footY = headY + heightPixels

  landmarks[LANDMARK.NOSE] = makeLandmark(250, headY)

  // 어깨
  landmarks[LANDMARK.LEFT_SHOULDER] = makeLandmark(200, headY + 80)
  landmarks[LANDMARK.RIGHT_SHOULDER] = makeLandmark(300, headY + 80)

  // 팔꿈치
  landmarks[LANDMARK.LEFT_ELBOW] = makeLandmark(180, headY + 180)
  landmarks[LANDMARK.RIGHT_ELBOW] = makeLandmark(320, headY + 180)

  // 손목
  landmarks[LANDMARK.LEFT_WRIST] = makeLandmark(170, headY + 280)
  landmarks[LANDMARK.RIGHT_WRIST] = makeLandmark(330, headY + 280)

  // 힙
  landmarks[LANDMARK.LEFT_HIP] = makeLandmark(220, headY + 280)
  landmarks[LANDMARK.RIGHT_HIP] = makeLandmark(280, headY + 280)

  // 무릎
  landmarks[LANDMARK.LEFT_KNEE] = makeLandmark(215, headY + 380)
  landmarks[LANDMARK.RIGHT_KNEE] = makeLandmark(285, headY + 380)

  // 발목
  landmarks[LANDMARK.LEFT_ANKLE] = makeLandmark(210, footY)
  landmarks[LANDMARK.RIGHT_ANKLE] = makeLandmark(290, footY)

  return landmarks
}

// ─── computeLinearDistance ───

describe('computeLinearDistance', () => {
  it('두 랜드마크 간 pixel 거리를 계산한다', () => {
    const landmarks = makeStandingLandmarks()
    // LEFT_SHOULDER(200,180) ↔ RIGHT_SHOULDER(300,180) → 100px
    const dist = computeLinearDistance(landmarks as Landmark[], LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER)
    expect(dist).toBeCloseTo(100, 5)
  })

  it('대각선 거리를 계산한다', () => {
    const landmarks = [makeLandmark(0, 0), makeLandmark(3, 4)]
    expect(computeLinearDistance(landmarks, 0, 1)).toBeCloseTo(5, 5)
  })

  it('같은 위치이면 0을 반환한다', () => {
    const landmarks = [makeLandmark(50, 50), makeLandmark(50, 50)]
    expect(computeLinearDistance(landmarks, 0, 1)).toBe(0)
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(computeLinearDistance(null, 0, 1)).toBeNull()
  })

  it('인덱스에 해당하는 landmark가 없으면 null을 반환한다', () => {
    const landmarks = [makeLandmark(0, 0)]
    expect(computeLinearDistance(landmarks, 0, 5)).toBeNull()
  })

  it('빈 배열이면 null을 반환한다', () => {
    expect(computeLinearDistance([], 0, 1)).toBeNull()
  })
})

// ─── computeSegmentChainLength ───

describe('computeSegmentChainLength', () => {
  it('segment chain 합산 거리를 계산한다', () => {
    const landmarks = [
      makeLandmark(0, 0),   // 0
      makeLandmark(3, 4),   // 1 → dist(0→1) = 5
      makeLandmark(3, 10),  // 2 → dist(1→2) = 6
    ]
    expect(computeSegmentChainLength(landmarks, [0, 1, 2])).toBeCloseTo(11, 5)
  })

  it('2개 인덱스일 때 단일 거리를 반환한다', () => {
    const landmarks = [makeLandmark(0, 0), makeLandmark(0, 10)]
    expect(computeSegmentChainLength(landmarks, [0, 1])).toBeCloseTo(10, 5)
  })

  it('중간 landmark가 없으면 null을 반환한다', () => {
    const landmarks: (Landmark | null)[] = new Array(33).fill(null)
    landmarks[0] = makeLandmark(0, 0)
    landmarks[2] = makeLandmark(10, 0)
    // index 1이 null
    expect(computeSegmentChainLength(landmarks as Landmark[], [0, 1, 2])).toBeNull()
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(computeSegmentChainLength(null, [0, 1])).toBeNull()
  })

  it('indices가 1개 미만이면 null을 반환한다', () => {
    const landmarks = [makeLandmark(0, 0)]
    expect(computeSegmentChainLength(landmarks, [0])).toBeNull()
    expect(computeSegmentChainLength(landmarks, [])).toBeNull()
  })

  it('indices가 null/undefined이면 null을 반환한다', () => {
    const landmarks = [makeLandmark(0, 0)]
    expect(computeSegmentChainLength(landmarks, null)).toBeNull()
    expect(computeSegmentChainLength(landmarks, undefined)).toBeNull()
  })
})

// ─── computePixelScale ───

describe('computePixelScale', () => {
  it('정상 입력에서 scale을 정확히 계산한다', () => {
    const landmarks = makeStandingLandmarks(500)
    const result = computePixelScale(landmarks as Landmark[], 170)

    expect(result).not.toBeNull()
    expect(result!.scale).toBeCloseTo(170 / 500, 5)
    expect(result!.heightCm).toBe(170)
    expect(result!.usedDefaultHeight).toBe(false)
  })

  it('userHeightCm가 null이면 기본값 170cm을 사용한다', () => {
    const landmarks = makeStandingLandmarks(500)
    const result = computePixelScale(landmarks as Landmark[], null)

    expect(result).not.toBeNull()
    expect(result!.heightCm).toBe(DEFAULT_HEIGHT_CM)
    expect(result!.usedDefaultHeight).toBe(true)
    expect(result!.scale).toBeCloseTo(DEFAULT_HEIGHT_CM / 500, 5)
  })

  it('userHeightCm가 undefined이면 기본값을 사용한다', () => {
    const landmarks = makeStandingLandmarks(500)
    const result = computePixelScale(landmarks as Landmark[], undefined)
    expect(result!.usedDefaultHeight).toBe(true)
  })

  it('userHeightCm가 0이면 기본값을 사용한다', () => {
    const landmarks = makeStandingLandmarks(500)
    const result = computePixelScale(landmarks as Landmark[], 0)
    expect(result!.usedDefaultHeight).toBe(true)
  })

  it('userHeightCm가 음수이면 기본값을 사용한다', () => {
    const landmarks = makeStandingLandmarks(500)
    const result = computePixelScale(landmarks as Landmark[], -10)
    expect(result!.usedDefaultHeight).toBe(true)
  })

  it('한쪽 발목만 있어도 계산한다', () => {
    const landmarks = makeStandingLandmarks(500)
    landmarks[LANDMARK.LEFT_ANKLE] = null
    const result = computePixelScale(landmarks as Landmark[], 170)

    expect(result).not.toBeNull()
    // 우측 발목만 사용
    const expectedPixelHeight = Math.abs(landmarks[LANDMARK.RIGHT_ANKLE]!.y - landmarks[LANDMARK.NOSE]!.y)
    expect(result!.scale).toBeCloseTo(170 / expectedPixelHeight, 5)
  })

  it('양발 모두 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks(500)
    landmarks[LANDMARK.LEFT_ANKLE] = null
    landmarks[LANDMARK.RIGHT_ANKLE] = null
    expect(computePixelScale(landmarks as Landmark[], 170)).toBeNull()
  })

  it('머리(NOSE) landmark가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks(500)
    landmarks[LANDMARK.NOSE] = null
    expect(computePixelScale(landmarks as Landmark[], 170)).toBeNull()
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(computePixelScale(null, 170)).toBeNull()
  })

  it('landmarks가 undefined이면 null을 반환한다', () => {
    expect(computePixelScale(undefined, 170)).toBeNull()
  })

  it('pixel height가 0이면 null을 반환한다 (머리와 발이 같은 y)', () => {
    const landmarks = makeStandingLandmarks(500)
    // 발을 머리와 같은 y로 설정
    const headY = landmarks[LANDMARK.NOSE]!.y
    landmarks[LANDMARK.LEFT_ANKLE] = makeLandmark(210, headY)
    landmarks[LANDMARK.RIGHT_ANKLE] = makeLandmark(290, headY)
    expect(computePixelScale(landmarks as Landmark[], 170)).toBeNull()
  })

  it('다양한 키 값으로 scale이 비례한다', () => {
    const landmarks = makeStandingLandmarks(500)

    const result180 = computePixelScale(landmarks as Landmark[], 180)
    const result160 = computePixelScale(landmarks as Landmark[], 160)

    expect(result180!.scale / result160!.scale).toBeCloseTo(180 / 160, 5)
  })
})
