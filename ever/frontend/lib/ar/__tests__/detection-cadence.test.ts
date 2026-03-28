import { describe, expect, it } from 'vitest'
import {
  POSE_DETECTION_INTERVAL_FALLBACK,
  createPoseDetectionCadenceState,
  shouldRunPoseDetection,
  updatePoseDetectionCadence,
} from '../pose/detectionCadence'

describe('pose detection cadence', () => {
  it('첫 감지는 즉시 수행하고 interval에 맞춰 다음 감지를 예약해야 한다', () => {
    const state = createPoseDetectionCadenceState(POSE_DETECTION_INTERVAL_FALLBACK)

    expect(shouldRunPoseDetection(state, false)).toBe(true)
    expect(shouldRunPoseDetection(state, true)).toBe(false)
    expect(shouldRunPoseDetection(state, true)).toBe(true)
  })

  it('감지 시간이 길어지면 fallback interval로 낮춰야 한다', () => {
    const state = createPoseDetectionCadenceState(1)

    updatePoseDetectionCadence(state, 32, 1)

    expect(state.interval).toBe(POSE_DETECTION_INTERVAL_FALLBACK)
  })

  it('감지 시간이 다시 짧아지면 기본 interval로 복귀해야 한다', () => {
    const state = createPoseDetectionCadenceState(1)

    updatePoseDetectionCadence(state, 32, 1)
    expect(state.interval).toBe(POSE_DETECTION_INTERVAL_FALLBACK)

    for (let index = 0; index < 6; index += 1) {
      updatePoseDetectionCadence(state, 8, 1)
    }

    expect(state.interval).toBe(1)
  })
})
