import { beforeEach, describe, expect, it } from 'vitest'
import { YawFreezeController } from '../pose/yaw-freeze-controller'

const deg = (d: number) => (d * Math.PI) / 180

describe('YawFreezeController', () => {
  let controller: YawFreezeController

  beforeEach(() => {
    controller = new YawFreezeController()
  })

  it('90도 이상 side yaw에 진입하면 정확히 90도로 freeze해야 한다', () => {
    const state = controller.update('side', deg(96), deg(95))

    expect(state.isFrozen).toBe(true)
    expect(state.frozenYaw).toBeCloseTo(deg(90))
  })

  it('freeze 후에는 yaw 부호가 반전돼도 기존 회전을 유지해야 한다', () => {
    controller.update('side', deg(97), deg(95))

    const state = controller.update('side', deg(-110), deg(-100))

    expect(state.isFrozen).toBe(true)
    expect(state.frozenYaw).toBeCloseTo(deg(90))
  })

  it('반대 방향에서도 정확히 -90도로 freeze해야 한다', () => {
    const state = controller.update('side', deg(-92), deg(-91))

    expect(state.isFrozen).toBe(true)
    expect(state.frozenYaw).toBeCloseTo(deg(-90))
  })

  it('90도 미만으로 복귀하면 freeze를 해제해야 한다', () => {
    controller.update('side', deg(98), deg(96))

    const state = controller.update('side', deg(89), deg(89))

    expect(state.isFrozen).toBe(false)
    expect(state.frozenYaw).toBeNull()
  })

  it('back 상태에서는 90도 이하가 되기 전까지 freeze를 유지해야 한다', () => {
    controller.update('side', deg(99), deg(96))

    const backState = controller.update('back', deg(40), deg(40))
    expect(backState.isFrozen).toBe(true)
    expect(backState.frozenYaw).toBeCloseTo(deg(90))

    const releaseState = controller.update('side', deg(85), deg(85))
    expect(releaseState.isFrozen).toBe(false)
    expect(releaseState.frozenYaw).toBeNull()
  })
})
