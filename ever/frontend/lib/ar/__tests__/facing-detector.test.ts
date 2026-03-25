import { describe, it, expect, beforeEach } from 'vitest'
import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import {
  extractFacingSignals,
  isRawFrontFacing,
  FacingDetector,
} from '../pose/facing-detector'

// ---------------------------------------------------------------------------
// Helper: 33-landmark 배열 생성
// ---------------------------------------------------------------------------

function makeFrontLandmarks(overrides?: Partial<Record<number, Partial<NormalizedLandmark>>>): NormalizedLandmark[] {
  const lms: NormalizedLandmark[] = Array.from({ length: 33 }, (_, i) => ({
    x: i * 0.03,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }))

  lms[11] = { x: 0.3, y: 0.4, z: 0, visibility: 0.95 }  // LEFT_SHOULDER
  lms[12] = { x: 0.7, y: 0.4, z: 0, visibility: 0.95 }  // RIGHT_SHOULDER
  lms[0] = { x: 0.5, y: 0.3, z: 0, visibility: 0.95 }   // NOSE
  lms[7] = { x: 0.25, y: 0.3, z: 0, visibility: 0.85 }   // LEFT_EAR
  lms[8] = { x: 0.75, y: 0.3, z: 0, visibility: 0.85 }   // RIGHT_EAR

  if (overrides) {
    for (const [idx, patch] of Object.entries(overrides)) {
      lms[Number(idx)] = { ...lms[Number(idx)], ...patch }
    }
  }
  return lms
}

function makeBackLandmarks(): NormalizedLandmark[] {
  return makeFrontLandmarks({
    11: { x: 0.7, y: 0.4, z: 0, visibility: 0.9 },
    12: { x: 0.3, y: 0.4, z: 0, visibility: 0.9 },
    0: { x: 0.5, y: 0.3, z: 0, visibility: 0.1 },
    7: { x: 0.25, y: 0.3, z: 0, visibility: 0.05 },
    8: { x: 0.75, y: 0.3, z: 0, visibility: 0.05 },
  })
}

function makeSideLandmarks(): NormalizedLandmark[] {
  return makeFrontLandmarks({
    11: { x: 0.3, y: 0.4, z: 0, visibility: 0.9 },
    12: { x: 0.7, y: 0.4, z: 0, visibility: 0.9 },
    0: { x: 0.5, y: 0.3, z: 0, visibility: 0.8 },
    7: { x: 0.25, y: 0.3, z: 0, visibility: 0.85 },
    8: { x: 0.75, y: 0.3, z: 0, visibility: 0.1 },
  })
}

const deg = (d: number) => (d * Math.PI) / 180

// ---------------------------------------------------------------------------
// extractFacingSignals (2D fallback 신호)
// ---------------------------------------------------------------------------

describe('extractFacingSignals', () => {
  it('정면 → 3신호 모두 true', () => {
    const signals = extractFacingSignals(makeFrontLandmarks())
    expect(signals.shoulderOrder).toBe(true)
    expect(signals.noseVisible).toBe(true)
    expect(signals.earSymmetry).toBe(true)
  })

  it('후면 → 3신호 모두 false', () => {
    const signals = extractFacingSignals(makeBackLandmarks())
    expect(signals.shoulderOrder).toBe(false)
    expect(signals.noseVisible).toBe(false)
    expect(signals.earSymmetry).toBe(false)
  })

  it('null landmarks → 3신호 모두 false', () => {
    const signals = extractFacingSignals(null)
    expect(signals.shoulderOrder).toBe(false)
    expect(signals.noseVisible).toBe(false)
    expect(signals.earSymmetry).toBe(false)
  })

  it('빈 배열 → 3신호 모두 false', () => {
    const signals = extractFacingSignals([])
    expect(signals.shoulderOrder).toBe(false)
    expect(signals.noseVisible).toBe(false)
    expect(signals.earSymmetry).toBe(false)
  })

  it('완전 후방 (두 귀 invisible) → earSymmetry false', () => {
    const lms = makeFrontLandmarks({
      7: { x: 0.25, y: 0.3, z: 0, visibility: 0.05 },
      8: { x: 0.75, y: 0.3, z: 0, visibility: 0.05 },
    })
    const signals = extractFacingSignals(lms)
    expect(signals.earSymmetry).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// isRawFrontFacing
// ---------------------------------------------------------------------------

describe('isRawFrontFacing', () => {
  it('3/3 동의 → true', () => {
    expect(isRawFrontFacing({ shoulderOrder: true, noseVisible: true, earSymmetry: true })).toBe(true)
  })

  it('2/3 동의 → true', () => {
    expect(isRawFrontFacing({ shoulderOrder: true, noseVisible: true, earSymmetry: false })).toBe(true)
    expect(isRawFrontFacing({ shoulderOrder: true, noseVisible: false, earSymmetry: true })).toBe(true)
    expect(isRawFrontFacing({ shoulderOrder: false, noseVisible: true, earSymmetry: true })).toBe(true)
  })

  it('1/3 동의 → false', () => {
    expect(isRawFrontFacing({ shoulderOrder: true, noseVisible: false, earSymmetry: false })).toBe(false)
    expect(isRawFrontFacing({ shoulderOrder: false, noseVisible: true, earSymmetry: false })).toBe(false)
    expect(isRawFrontFacing({ shoulderOrder: false, noseVisible: false, earSymmetry: true })).toBe(false)
  })

  it('0/3 동의 → false', () => {
    expect(isRawFrontFacing({ shoulderOrder: false, noseVisible: false, earSymmetry: false })).toBe(false)
  })

  it('옆모습 (어깨+코 OK, 귀 비대칭) → 2/3 정면', () => {
    const signals = extractFacingSignals(makeSideLandmarks())
    expect(isRawFrontFacing(signals)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// FacingDetector: 3상태 yaw-only 판정
// ---------------------------------------------------------------------------

describe('FacingDetector (yaw-only)', () => {
  let detector: FacingDetector
  const front = makeFrontLandmarks()

  beforeEach(() => {
    detector = new FacingDetector()
  })

  it('초기 상태: front', () => {
    expect(detector.zone).toBe('front')
    expect(detector.isFrontFacing).toBe(true)
  })

  it('yaw 60° → front 유지', () => {
    for (let i = 0; i < 20; i++) {
      const state = detector.update(front, deg(60))
      expect(state.zone).toBe('front')
    }
  })

  it('yaw 75° → front 유지 (80° 미만)', () => {
    for (let i = 0; i < 20; i++) {
      const state = detector.update(front, deg(75))
      expect(state.zone).toBe('front')
    }
  })

  it('yaw 85° → side 전환 (8프레임 후)', () => {
    // 7프레임: 아직 front (히스테리시스)
    for (let i = 0; i < 7; i++) {
      const state = detector.update(front, deg(85))
      expect(state.zone).toBe('front')
    }
    // 8프레임째: side 전환
    const state8 = detector.update(front, deg(85))
    expect(state8.zone).toBe('side')
  })

  it('yaw 105° → back(freeze) 전환', () => {
    // front→back 직접 전환: 히스테리시스 8프레임
    for (let i = 0; i < 7; i++) {
      detector.update(front, deg(105))
    }
    expect(detector.zone).toBe('front')

    // 8프레임째: back 전환 (100° 초과)
    const state8 = detector.update(front, deg(105))
    expect(state8.zone).toBe('back')
  })

  it('yaw 85° → 40° 복귀 → front (side→front 5프레임 후)', () => {
    // 먼저 side로 전환
    for (let i = 0; i < 8; i++) {
      detector.update(front, deg(85))
    }
    expect(detector.zone).toBe('side')

    // front으로 복귀: 4프레임은 side 유지
    for (let i = 0; i < 4; i++) {
      const state = detector.update(front, deg(40))
      expect(state.zone).toBe('side')
    }
    // 5프레임째: front 복귀
    const state5 = detector.update(front, deg(40))
    expect(state5.zone).toBe('front')
  })

  it('pitch 30° → pitchClamped=true, zone은 front 유지', () => {
    const state = detector.update(front, deg(10), deg(30))
    expect(state.zone).toBe('front')
    expect(state.pitchClamped).toBe(true)
  })

  it('pitch 20° → pitchClamped=false', () => {
    const state = detector.update(front, deg(10), deg(20))
    expect(state.pitchClamped).toBe(false)
  })

  it('pitch 30° + yaw 85° → pitchClamped=true, 8프레임 후 zone=side', () => {
    for (let i = 0; i < 8; i++) {
      detector.update(front, deg(85), deg(30))
    }
    const state = detector.update(front, deg(85), deg(30))
    expect(state.zone).toBe('side')
    expect(state.pitchClamped).toBe(true)
  })

  it('yaw collapse: side 진입 후 yaw 0°로 붕괴 + 2D 후면 → back 유지', () => {
    // side로 진입 (85° × 8프레임)
    for (let i = 0; i < 8; i++) {
      detector.update(front, deg(85))
    }
    expect(detector.zone).toBe('side')

    // yaw가 0°로 붕괴 (2D landmark 한계), 후면 landmark 전달
    const back = makeBackLandmarks()
    for (let i = 0; i < 5; i++) {
      detector.update(back, deg(5))  // yaw ≈ 0° but 2D says back
    }
    // 2D 신호가 back을 확인 → front로 복귀하지 않고 back 전환
    expect(detector.zone).toBe('back')
  })

  it('yaw collapse: side 진입 후 yaw 0°로 붕괴 + 2D 정면 → front 복귀', () => {
    // side로 진입
    for (let i = 0; i < 8; i++) {
      detector.update(front, deg(85))
    }
    expect(detector.zone).toBe('side')

    // yaw가 0°로 붕괴하지만 2D 신호가 정면 → 실제로 정면 복귀
    for (let i = 0; i < 5; i++) {
      detector.update(front, deg(5))  // yaw low + 2D says front
    }
    expect(detector.zone).toBe('front')
  })

  it('bodyYaw 반환: 전달한 값 그대로', () => {
    const state = detector.update(front, 1.23, 0.45)
    expect(state.bodyYaw).toBeCloseTo(1.23)
    expect(state.bodyPitch).toBeCloseTo(0.45)
  })

  it('side 상태에서는 bodyYaw 부호가 반전돼도 기존 방향을 유지해야 한다', () => {
    let state = detector.update(front, deg(88))
    for (let i = 0; i < 7; i++) {
      state = detector.update(front, deg(88))
    }

    expect(state.zone).toBe('side')
    expect(state.yawDirection).toBe('positive')
    expect(state.committedYawDirection).toBe('positive')

    for (let i = 0; i < 5; i++) {
      state = detector.update(front, deg(-92))
    }

    expect(state.zone).toBe('side')
    expect(state.rawZone).toBe('side')
    expect(state.yawDirection).toBe('positive')
    expect(state.committedYawDirection).toBe('positive')
    expect(state.bodyYaw).toBeGreaterThan(0)
  })

  it('back을 거친 뒤 side로 복귀하면 반대 부호를 다시 학습해야 한다', () => {
    let state = detector.update(front, deg(105))
    for (let i = 0; i < 7; i++) {
      state = detector.update(front, deg(105))
    }

    expect(state.zone).toBe('back')
    expect(state.yawDirection).toBe('unknown')

    for (let i = 0; i < 7; i++) {
      state = detector.update(front, deg(-85))
    }

    expect(state.zone).toBe('side')
    expect(state.yawDirection).toBe('negative')
    expect(state.committedYawDirection).toBe('negative')
    expect(state.bodyYaw).toBeLessThan(0)
  })
})

// ---------------------------------------------------------------------------
// FacingDetector: 2D fallback (bodyYaw 미제공)
// ---------------------------------------------------------------------------

describe('FacingDetector (2D fallback)', () => {
  let detector: FacingDetector

  beforeEach(() => {
    detector = new FacingDetector()
  })

  it('bodyYaw 미제공 → 기존 2D 동작: 정면 유지', () => {
    const front = makeFrontLandmarks()
    for (let i = 0; i < 10; i++) {
      const state = detector.update(front)
      expect(state.zone).toBe('front')
    }
  })

  it('bodyYaw 미제공 → 후면 5프레임 → back', () => {
    const back = makeBackLandmarks()
    for (let i = 0; i < 4; i++) {
      const state = detector.update(back)
      expect(state.zone).toBe('front')
    }
    // 2D fallback은 내부 히스테리시스가 먼저 back을 결정하고,
    // 그 결과를 zone 히스테리시스에 다시 넣는다.
    // 5프레임 연속 back → 2D fallback 내부가 back 반환 시작.
    // 그 후 zone 히스테리시스(front→back = 8프레임)가 적용됨.
    // 따라서 2D 경로에서는 총 5 + 추가 프레임이 필요할 수 있다.
    for (let i = 0; i < 10; i++) {
      detector.update(back)
    }
    expect(detector.zone).toBe('back')
  })

  it('옆모습 → 정면 유지 (보수적 분류)', () => {
    const side = makeSideLandmarks()
    for (let i = 0; i < 20; i++) {
      const state = detector.update(side)
      expect(state.zone).toBe('front')
    }
  })

  it('null landmarks 연속 → back 전환', () => {
    for (let i = 0; i < 15; i++) {
      detector.update(null)
    }
    expect(detector.zone).toBe('back')
  })

  it('reset() → 초기 상태 복원', () => {
    const back = makeBackLandmarks()
    for (let i = 0; i < 15; i++) detector.update(back)
    expect(detector.zone).toBe('back')

    detector.reset()
    expect(detector.zone).toBe('front')
    expect(detector.isFrontFacing).toBe(true)
  })
})
