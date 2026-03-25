import { beforeEach, describe, expect, it } from 'vitest'
import {
  YawDirectionStabilizer,
} from '../pose/yaw-direction-stabilizer'

const deg = (d: number) => (d * Math.PI) / 180

describe('YawDirectionStabilizer', () => {
  let stabilizer: YawDirectionStabilizer

  beforeEach(() => {
    stabilizer = new YawDirectionStabilizer()
  })

  it('같은 부호가 3프레임 연속이면 yaw 방향을 확정해야 한다', () => {
    let state = stabilizer.update('side', deg(82))
    expect(state.yawDirection).toBe('positive')
    expect(state.committedYawDirection).toBe('unknown')

    state = stabilizer.update('side', deg(84))
    expect(state.committedYawDirection).toBe('unknown')

    state = stabilizer.update('side', deg(86))
    expect(state.yawDirection).toBe('positive')
    expect(state.committedYawDirection).toBe('positive')
    expect(state.stableYaw).toBeGreaterThan(0)
  })

  it('방향이 확정된 뒤에는 90도 부근 raw 부호가 반전돼도 기존 방향을 유지해야 한다', () => {
    for (let i = 0; i < 3; i++) {
      stabilizer.update('side', deg(88))
    }

    const state = stabilizer.update('side', deg(-92))

    expect(state.rawYawDirection).toBe('negative')
    expect(state.yawDirection).toBe('positive')
    expect(state.committedYawDirection).toBe('positive')
    expect(state.stableYaw).toBeGreaterThan(0)
  })

  it('front 30도 미만으로 복귀하면 방향 잠금을 해제해야 한다', () => {
    for (let i = 0; i < 3; i++) {
      stabilizer.update('side', deg(88))
    }

    const resetState = stabilizer.update('front', deg(15))

    expect(resetState.yawDirection).toBe('unknown')
    expect(resetState.committedYawDirection).toBe('unknown')

    let nextState = resetState
    for (let i = 0; i < 3; i++) {
      nextState = stabilizer.update('side', deg(-86))
    }

    expect(nextState.yawDirection).toBe('negative')
    expect(nextState.committedYawDirection).toBe('negative')
    expect(nextState.stableYaw).toBeLessThan(0)
  })

  it('back 진입 시 기존 방향을 버리고 side 복귀에서 다시 학습해야 한다', () => {
    for (let i = 0; i < 3; i++) {
      stabilizer.update('side', deg(90))
    }

    const backState = stabilizer.update('back', deg(110))
    expect(backState.yawDirection).toBe('unknown')
    expect(backState.committedYawDirection).toBe('unknown')

    let sideState = backState
    for (let i = 0; i < 3; i++) {
      sideState = stabilizer.update('side', deg(-90))
    }

    expect(sideState.yawDirection).toBe('negative')
    expect(sideState.committedYawDirection).toBe('negative')
    expect(sideState.stableYaw).toBeLessThan(0)
  })
})
