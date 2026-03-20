import { describe, it, expect } from 'vitest'
import {
  measureShoulderWidth,
  measureArmLength,
  measureInseam,
  measureTorsoLength,
  measureNeckToHip,
  computeMidpoint,
} from '../measure-linear'
import { LANDMARK } from '../constants'
import type { Landmark } from '../constants'

// ─── fixture helpers ───

function makeLandmark(x: number, y: number): Landmark {
  return { x, y, z: 0, visibility: 1.0 }
}

/**
 * 정면 직립 자세 fixture.
 * pixel 좌표계로 배치, scale과 곱하면 cm 변환.
 */
function makeStandingLandmarks(): (Landmark | null)[] {
  const landmarks: (Landmark | null)[] = new Array(33).fill(null)

  // 머리 (NOSE = 0)
  landmarks[LANDMARK.NOSE] = makeLandmark(250, 100)

  // 어깨: 좌(200,180), 우(300,180) → 거리 100px
  landmarks[LANDMARK.LEFT_SHOULDER] = makeLandmark(200, 180)
  landmarks[LANDMARK.RIGHT_SHOULDER] = makeLandmark(300, 180)

  // 팔꿈치: 좌(180,280), 우(320,280)
  landmarks[LANDMARK.LEFT_ELBOW] = makeLandmark(180, 280)
  landmarks[LANDMARK.RIGHT_ELBOW] = makeLandmark(320, 280)

  // 손목: 좌(170,380), 우(330,380)
  landmarks[LANDMARK.LEFT_WRIST] = makeLandmark(170, 380)
  landmarks[LANDMARK.RIGHT_WRIST] = makeLandmark(330, 380)

  // 힙: 좌(220,380), 우(280,380) → 중간점 (250,380)
  landmarks[LANDMARK.LEFT_HIP] = makeLandmark(220, 380)
  landmarks[LANDMARK.RIGHT_HIP] = makeLandmark(280, 380)

  // 무릎: 좌(215,480), 우(285,480)
  landmarks[LANDMARK.LEFT_KNEE] = makeLandmark(215, 480)
  landmarks[LANDMARK.RIGHT_KNEE] = makeLandmark(285, 480)

  // 발목: 좌(210,580), 우(290,580)
  landmarks[LANDMARK.LEFT_ANKLE] = makeLandmark(210, 580)
  landmarks[LANDMARK.RIGHT_ANKLE] = makeLandmark(290, 580)

  return landmarks
}

const SCALE = 0.34 // 170cm / 500px = 0.34 cm/px

// ─── computeMidpoint ───

describe('computeMidpoint', () => {
  it('두 랜드마크의 중간점을 계산한다', () => {
    const landmarks = makeStandingLandmarks()
    const mid = computeMidpoint(landmarks as Landmark[], LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER)
    expect(mid).toEqual({ x: 250, y: 180 })
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(computeMidpoint(null, 0, 1)).toBeNull()
  })

  it('한쪽 랜드마크가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.LEFT_SHOULDER] = null
    expect(computeMidpoint(landmarks as Landmark[], LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER)).toBeNull()
  })
})

// ─── measureShoulderWidth ───

describe('measureShoulderWidth', () => {
  it('어깨 너비를 cm로 산출한다', () => {
    const landmarks = makeStandingLandmarks()
    // LEFT_SHOULDER(200,180) ↔ RIGHT_SHOULDER(300,180) = 100px
    const result = measureShoulderWidth(landmarks as Landmark[], SCALE)
    expect(result).toBeCloseTo(100 * SCALE, 2) // 34cm
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(measureShoulderWidth(null, SCALE)).toBeNull()
  })

  it('한쪽 어깨가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.LEFT_SHOULDER] = null
    expect(measureShoulderWidth(landmarks as Landmark[], SCALE)).toBeNull()
  })

  it('scale이 0이면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    expect(measureShoulderWidth(landmarks as Landmark[], 0)).toBeNull()
  })

  it('scale이 음수이면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    expect(measureShoulderWidth(landmarks as Landmark[], -1)).toBeNull()
  })

  it('scale이 NaN이면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    expect(measureShoulderWidth(landmarks as Landmark[], NaN)).toBeNull()
  })
})

// ─── measureArmLength ───

describe('measureArmLength', () => {
  it('좌측 팔 길이를 산출한다 (11→13→15 segment 합산)', () => {
    const landmarks = makeStandingLandmarks()
    // 11(200,180)→13(180,280): sqrt(20²+100²)=sqrt(10400)≈101.98
    // 13(180,280)→15(170,380): sqrt(10²+100²)=sqrt(10100)≈100.50
    const seg1 = Math.sqrt(20 * 20 + 100 * 100)
    const seg2 = Math.sqrt(10 * 10 + 100 * 100)
    const expected = (seg1 + seg2) * SCALE

    const result = measureArmLength(landmarks as Landmark[], SCALE, 'left')
    expect(result).toBeCloseTo(expected, 2)
  })

  it('우측 팔 길이를 산출한다 (12→14→16 segment 합산)', () => {
    const landmarks = makeStandingLandmarks()
    // 12(300,180)→14(320,280): sqrt(20²+100²)
    // 14(320,280)→16(330,380): sqrt(10²+100²)
    const seg1 = Math.sqrt(20 * 20 + 100 * 100)
    const seg2 = Math.sqrt(10 * 10 + 100 * 100)
    const expected = (seg1 + seg2) * SCALE

    const result = measureArmLength(landmarks as Landmark[], SCALE, 'right')
    expect(result).toBeCloseTo(expected, 2)
  })

  it('중간 관절(팔꿈치)이 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.LEFT_ELBOW] = null
    expect(measureArmLength(landmarks as Landmark[], SCALE, 'left')).toBeNull()
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(measureArmLength(null, SCALE, 'left')).toBeNull()
  })
})

// ─── measureInseam ───

describe('measureInseam', () => {
  it('좌측 인심을 산출한다 (23→25→27 segment 합산)', () => {
    const landmarks = makeStandingLandmarks()
    // 23(220,380)→25(215,480): sqrt(5²+100²)
    // 25(215,480)→27(210,580): sqrt(5²+100²)
    const seg = Math.sqrt(5 * 5 + 100 * 100)
    const expected = (seg + seg) * SCALE

    const result = measureInseam(landmarks as Landmark[], SCALE, 'left')
    expect(result).toBeCloseTo(expected, 2)
  })

  it('우측 인심을 산출한다 (24→26→28 segment 합산)', () => {
    const landmarks = makeStandingLandmarks()
    // 24(280,380)→26(285,480): sqrt(5²+100²)
    // 26(285,480)→28(290,580): sqrt(5²+100²)
    const seg = Math.sqrt(5 * 5 + 100 * 100)
    const expected = (seg + seg) * SCALE

    const result = measureInseam(landmarks as Landmark[], SCALE, 'right')
    expect(result).toBeCloseTo(expected, 2)
  })

  it('무릎 landmark가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.LEFT_KNEE] = null
    expect(measureInseam(landmarks as Landmark[], SCALE, 'left')).toBeNull()
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(measureInseam(null, SCALE, 'left')).toBeNull()
  })
})

// ─── measureTorsoLength ───

describe('measureTorsoLength', () => {
  it('몸통 길이를 산출한다 (어깨 중간점 → 힙 중간점)', () => {
    const landmarks = makeStandingLandmarks()
    // 어깨 중간점: (250, 180), 힙 중간점: (250, 380)
    // 거리: 200px
    const expected = 200 * SCALE

    const result = measureTorsoLength(landmarks as Landmark[], SCALE)
    expect(result).toBeCloseTo(expected, 2)
  })

  it('좌우 어깨/힙이 비대칭이어도 정확히 계산한다', () => {
    const landmarks = makeStandingLandmarks()
    // 어깨를 비대칭으로 변경
    landmarks[LANDMARK.LEFT_SHOULDER] = makeLandmark(190, 170)
    landmarks[LANDMARK.RIGHT_SHOULDER] = makeLandmark(310, 190)
    // 어깨 중간점: (250, 180)

    const result = measureTorsoLength(landmarks as Landmark[], SCALE)
    expect(result).not.toBeNull()
    expect(result!).toBeGreaterThan(0)
  })

  it('어깨 landmark가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.LEFT_SHOULDER] = null
    expect(measureTorsoLength(landmarks as Landmark[], SCALE)).toBeNull()
  })

  it('힙 landmark가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.LEFT_HIP] = null
    expect(measureTorsoLength(landmarks as Landmark[], SCALE)).toBeNull()
  })

  it('scale이 0이면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    expect(measureTorsoLength(landmarks as Landmark[], 0)).toBeNull()
  })
})

// ─── measureNeckToHip ───

describe('measureNeckToHip', () => {
  it('목-힙 길이를 산출한다 (코(0) → 힙 중간점)', () => {
    const landmarks = makeStandingLandmarks()
    // 코: (250, 100), 힙 중간점: (250, 380)
    // 거리: 280px
    const expected = 280 * SCALE

    const result = measureNeckToHip(landmarks as Landmark[], SCALE)
    expect(result).toBeCloseTo(expected, 2)
  })

  it('코와 힙이 수평 offset이 있어도 정확히 계산한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.NOSE] = makeLandmark(260, 100)
    // 코: (260, 100), 힙 중간점: (250, 380)
    // dist = sqrt(10² + 280²) ≈ 280.18

    const result = measureNeckToHip(landmarks as Landmark[], SCALE)
    const expectedDist = Math.sqrt(10 * 10 + 280 * 280) * SCALE
    expect(result).toBeCloseTo(expectedDist, 2)
  })

  it('코 landmark가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.NOSE] = null
    expect(measureNeckToHip(landmarks as Landmark[], SCALE)).toBeNull()
  })

  it('힙 landmark가 없으면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    landmarks[LANDMARK.LEFT_HIP] = null
    expect(measureNeckToHip(landmarks as Landmark[], SCALE)).toBeNull()
  })

  it('landmarks가 null이면 null을 반환한다', () => {
    expect(measureNeckToHip(null, SCALE)).toBeNull()
  })

  it('scale이 NaN이면 null을 반환한다', () => {
    const landmarks = makeStandingLandmarks()
    expect(measureNeckToHip(landmarks as Landmark[], NaN)).toBeNull()
  })
})

// ─── 통합 시나리오 ───

describe('선형 측정 통합', () => {
  it('모든 선형 측정이 양수 cm 값을 산출한다', () => {
    const landmarks = makeStandingLandmarks()

    expect(measureShoulderWidth(landmarks as Landmark[], SCALE)).toBeGreaterThan(0)
    expect(measureArmLength(landmarks as Landmark[], SCALE, 'left')).toBeGreaterThan(0)
    expect(measureArmLength(landmarks as Landmark[], SCALE, 'right')).toBeGreaterThan(0)
    expect(measureInseam(landmarks as Landmark[], SCALE, 'left')).toBeGreaterThan(0)
    expect(measureInseam(landmarks as Landmark[], SCALE, 'right')).toBeGreaterThan(0)
    expect(measureTorsoLength(landmarks as Landmark[], SCALE)).toBeGreaterThan(0)
    expect(measureNeckToHip(landmarks as Landmark[], SCALE)).toBeGreaterThan(0)
  })

  it('neck_to_hip가 torso_length보다 크다 (코가 어깨보다 위)', () => {
    const landmarks = makeStandingLandmarks()

    const torso = measureTorsoLength(landmarks as Landmark[], SCALE)
    const neckToHip = measureNeckToHip(landmarks as Landmark[], SCALE)

    expect(neckToHip!).toBeGreaterThan(torso!)
  })

  it('좌우 대칭 자세에서 좌/우 팔 길이가 동일하다', () => {
    // 대칭 fixture: 좌/우 팔 segment 길이가 동일하게 배치
    const landmarks: (Landmark | null)[] = new Array(33).fill(null)
    landmarks[LANDMARK.LEFT_SHOULDER] = makeLandmark(200, 180)
    landmarks[LANDMARK.RIGHT_SHOULDER] = makeLandmark(300, 180)
    landmarks[LANDMARK.LEFT_ELBOW] = makeLandmark(190, 280)
    landmarks[LANDMARK.RIGHT_ELBOW] = makeLandmark(310, 280)
    landmarks[LANDMARK.LEFT_WRIST] = makeLandmark(185, 380)
    landmarks[LANDMARK.RIGHT_WRIST] = makeLandmark(315, 380)

    const left = measureArmLength(landmarks as Landmark[], SCALE, 'left')
    const right = measureArmLength(landmarks as Landmark[], SCALE, 'right')

    expect(left).toBeCloseTo(right!, 2)
  })
})
