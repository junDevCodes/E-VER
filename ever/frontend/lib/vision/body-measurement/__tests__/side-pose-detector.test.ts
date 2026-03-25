import { describe, it, expect } from 'vitest'
import { detectSidePose } from '../side-pose-detector'
import type { SidePoseDetectorInput } from '../side-pose-detector'
import { LANDMARK } from '../constants'
import type { Landmark } from '../constants'

// ─── 테스트 헬퍼 ───

function makeLandmarks(overrides: Partial<Record<number, Partial<Landmark>>> = {}): Landmark[] {
  const defaults: Landmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }))

  // 정면 기본: 어깨 좌우로 벌어져 있고, 양 귀 간격 넓음
  defaults[LANDMARK.LEFT_SHOULDER] = { x: 0.35, y: 0.35, visibility: 0.95 }
  defaults[LANDMARK.RIGHT_SHOULDER] = { x: 0.65, y: 0.35, visibility: 0.95 }
  defaults[LANDMARK.NOSE] = { x: 0.50, y: 0.20, visibility: 0.99 }
  defaults[LANDMARK.LEFT_EAR] = { x: 0.42, y: 0.22, visibility: 0.90 }
  defaults[LANDMARK.RIGHT_EAR] = { x: 0.58, y: 0.22, visibility: 0.90 }

  for (const [idx, patch] of Object.entries(overrides)) {
    defaults[Number(idx)] = { ...defaults[Number(idx)], ...patch }
  }

  return defaults
}

const FRONTAL_SHOULDER_WIDTH = 0.30 // |0.35 - 0.65|

// ─── 정면 포즈 (모든 시그널 off) ───

describe('detectSidePose — 정면 판정', () => {
  it('정면 포즈에서 isSide=false', () => {
    const result = detectSidePose({
      landmarks: makeLandmarks(),
      frontalShoulderWidth: FRONTAL_SHOULDER_WIDTH,
    })
    expect(result.isSide).toBe(false)
    expect(result.agreeCount).toBe(0)
    expect(result.facingDirection).toBeNull()
  })

  it('landmarks null이면 기본 정면', () => {
    const result = detectSidePose({ landmarks: null })
    expect(result.isSide).toBe(false)
    expect(result.agreeCount).toBe(0)
  })

  it('landmarks 길이 부족이면 기본 정면', () => {
    const result = detectSidePose({ landmarks: [] })
    expect(result.isSide).toBe(false)
  })
})

// ─── 측면 포즈 (3 시그널 모두 on) ───

describe('detectSidePose — 측면 판정 (3/3 합의)', () => {
  function makeSideLandmarks(facing: 'left' | 'right'): Landmark[] {
    if (facing === 'left') {
      // 왼쪽이 카메라를 향함 → 왼쪽 어깨 visibility 높음, 어깨 x간격 좁음, 코가 왼쪽 귀 근처
      return makeLandmarks({
        [LANDMARK.LEFT_SHOULDER]: { x: 0.48, y: 0.35, visibility: 0.95 },
        [LANDMARK.RIGHT_SHOULDER]: { x: 0.52, y: 0.35, visibility: 0.20 },
        [LANDMARK.NOSE]: { x: 0.45, y: 0.20, visibility: 0.99 },
        [LANDMARK.LEFT_EAR]: { x: 0.44, y: 0.22, visibility: 0.95 },
        [LANDMARK.RIGHT_EAR]: { x: 0.48, y: 0.22, visibility: 0.30 },
      })
    }
    // 오른쪽이 카메라를 향함
    return makeLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.48, y: 0.35, visibility: 0.20 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.52, y: 0.35, visibility: 0.95 },
      [LANDMARK.NOSE]: { x: 0.55, y: 0.20, visibility: 0.99 },
      [LANDMARK.LEFT_EAR]: { x: 0.52, y: 0.22, visibility: 0.30 },
      [LANDMARK.RIGHT_EAR]: { x: 0.56, y: 0.22, visibility: 0.95 },
    })
  }

  it('왼쪽 측면: isSide=true, facingDirection=left', () => {
    const result = detectSidePose({
      landmarks: makeSideLandmarks('left'),
      frontalShoulderWidth: FRONTAL_SHOULDER_WIDTH,
    })
    expect(result.isSide).toBe(true)
    expect(result.agreeCount).toBeGreaterThanOrEqual(2)
    expect(result.facingDirection).toBe('left')
    expect(result.shoulderRotation).toBe(true)
    expect(result.visibilityAsymmetry).toBe(true)
  })

  it('오른쪽 측면: isSide=true, facingDirection=right', () => {
    const result = detectSidePose({
      landmarks: makeSideLandmarks('right'),
      frontalShoulderWidth: FRONTAL_SHOULDER_WIDTH,
    })
    expect(result.isSide).toBe(true)
    expect(result.agreeCount).toBeGreaterThanOrEqual(2)
    expect(result.facingDirection).toBe('right')
  })
})

// ─── 개별 시그널 단독 (1/3 → 정면) ───

describe('detectSidePose — 단일 시그널 (quorum 미달)', () => {
  it('어깨 회전만 감지 → 정면', () => {
    // 어깨 x간격만 좁게 (visibility + nose-ear는 정면)
    const landmarks = makeLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.48, y: 0.35, visibility: 0.90 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.52, y: 0.35, visibility: 0.88 },
    })
    const result = detectSidePose({
      landmarks,
      frontalShoulderWidth: FRONTAL_SHOULDER_WIDTH,
    })
    expect(result.shoulderRotation).toBe(true)
    expect(result.visibilityAsymmetry).toBe(false)
    expect(result.isSide).toBe(false) // 1/3 only
  })

  it('visibility 비대칭만 감지 → 정면', () => {
    // visibility 차이만 큼 (어깨 간격 + nose-ear는 정면)
    const landmarks = makeLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.35, y: 0.35, visibility: 0.95 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.65, y: 0.35, visibility: 0.30 },
    })
    const result = detectSidePose({
      landmarks,
      frontalShoulderWidth: FRONTAL_SHOULDER_WIDTH,
    })
    expect(result.visibilityAsymmetry).toBe(true)
    expect(result.shoulderRotation).toBe(false)
    expect(result.isSide).toBe(false) // 1/3 only
  })
})

// ─── 2/3 합의 (최소 quorum) ───

describe('detectSidePose — 2/3 합의', () => {
  it('어깨 회전 + visibility → 측면 판정', () => {
    const landmarks = makeLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.48, y: 0.35, visibility: 0.95 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.52, y: 0.35, visibility: 0.20 },
      // 코-귀는 정면 배치 유지
      [LANDMARK.NOSE]: { x: 0.50, y: 0.20, visibility: 0.99 },
      [LANDMARK.LEFT_EAR]: { x: 0.42, y: 0.22, visibility: 0.90 },
      [LANDMARK.RIGHT_EAR]: { x: 0.58, y: 0.22, visibility: 0.90 },
    })
    const result = detectSidePose({
      landmarks,
      frontalShoulderWidth: FRONTAL_SHOULDER_WIDTH,
    })
    expect(result.shoulderRotation).toBe(true)
    expect(result.visibilityAsymmetry).toBe(true)
    expect(result.noseEarOverlap).toBe(false)
    expect(result.agreeCount).toBe(2)
    expect(result.isSide).toBe(true)
  })
})

// ─── frontalShoulderWidth 기본값 ───

describe('detectSidePose — 기본값 처리', () => {
  it('frontalShoulderWidth null이면 기본값 사용', () => {
    const result = detectSidePose({
      landmarks: makeLandmarks(),
      frontalShoulderWidth: null,
    })
    // 기본 어깨 너비(0.25)에 대해 현재 0.30이므로 ratio > 0.5 → 정면
    expect(result.isSide).toBe(false)
  })

  it('frontalShoulderWidth 미제공이면 기본값 사용', () => {
    const result = detectSidePose({
      landmarks: makeLandmarks(),
    })
    expect(result.isSide).toBe(false)
  })
})

// ─── 귀 랜드마크 미가용 ───

describe('detectSidePose — 귀 랜드마크 미가용', () => {
  it('귀 없으면 noseEarOverlap=false, 나머지 2개로 판정', () => {
    const landmarks = makeLandmarks({
      [LANDMARK.LEFT_SHOULDER]: { x: 0.48, y: 0.35, visibility: 0.95 },
      [LANDMARK.RIGHT_SHOULDER]: { x: 0.52, y: 0.35, visibility: 0.20 },
    })
    const sparseLandmarks = landmarks as Array<(typeof landmarks)[number] | undefined>
    // 귀 제거
    sparseLandmarks[LANDMARK.LEFT_EAR] = undefined
    sparseLandmarks[LANDMARK.RIGHT_EAR] = undefined

    const result = detectSidePose({
      landmarks: sparseLandmarks as unknown as typeof landmarks,
      frontalShoulderWidth: FRONTAL_SHOULDER_WIDTH,
    })
    expect(result.noseEarOverlap).toBe(false)
    expect(result.shoulderRotation).toBe(true)
    expect(result.visibilityAsymmetry).toBe(true)
    expect(result.isSide).toBe(true) // 2/3 without ear signal
  })
})
