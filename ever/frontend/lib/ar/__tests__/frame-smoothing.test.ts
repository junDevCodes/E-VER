import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  computeFrameRateIndependentBlendFactor,
  resolveSmoothingDeltaSeconds,
} from '../frameSmoothing'
import {
  createTrackedModelTransformScratch,
  updateTrackedModelTransform,
} from '../garment/trackedModelTransform'
import type { GarmentFitProfile } from '../garment/garmentInstance'
import { LANDMARK } from '@/types/pose'

function createFitProfile(): GarmentFitProfile {
  return {
    anchor: new THREE.Vector3(0, 0, 0),
    shoulderCenter: new THREE.Vector3(0, 14, 0),
    hipCenter: new THREE.Vector3(0, -14, 0),
    referenceWidth: 22,
    referenceTorsoHeight: 28,
    trackingHeight: 78,
    boundsCenter: new THREE.Vector3(0, 0, 0),
    boundsSize: new THREE.Vector3(24, 78, 8),
    hasBoneAnchors: true,
  }
}

function createLandmarks({
  centerX = 0.5,
  shiftY = 0,
  shoulderWidth = 0.22,
  hipWidth = 0.16,
  torsoHeight = 0.28,
  bodyHeight = 0.78,
  shoulderCenterOffsetX = 0,
  shoulderZ = 0.02,
  hipZ = 0,
  leftShoulderYOffset = 0,
  rightShoulderYOffset = 0,
}: {
  centerX?: number
  shiftY?: number
  shoulderWidth?: number
  hipWidth?: number
  torsoHeight?: number
  bodyHeight?: number
  shoulderCenterOffsetX?: number
  shoulderZ?: number
  hipZ?: number
  leftShoulderYOffset?: number
  rightShoulderYOffset?: number
} = {}): NormalizedLandmark[] {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: centerX,
    y: 0.5 + shiftY,
    z: 0,
    visibility: 1,
  }))

  const shoulderY = 0.24 + shiftY
  const hipY = shoulderY + torsoHeight
  const bodyTopY = shoulderY - 0.1
  const bodyBottomY = Math.min(0.98, bodyTopY + bodyHeight)

  landmarks[LANDMARK.NOSE] = {
    x: centerX,
    y: bodyTopY,
    z: -0.02,
    visibility: 1,
  }
  landmarks[LANDMARK.LEFT_EAR] = {
    x: centerX - 0.04,
    y: bodyTopY + 0.01,
    z: -0.02,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_EAR] = {
    x: centerX + 0.04,
    y: bodyTopY + 0.01,
    z: -0.02,
    visibility: 1,
  }
  landmarks[LANDMARK.LEFT_SHOULDER] = {
    x: centerX + shoulderCenterOffsetX - shoulderWidth / 2,
    y: shoulderY + leftShoulderYOffset,
    z: shoulderZ,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_SHOULDER] = {
    x: centerX + shoulderCenterOffsetX + shoulderWidth / 2,
    y: shoulderY + rightShoulderYOffset,
    z: shoulderZ,
    visibility: 1,
  }
  landmarks[LANDMARK.LEFT_HIP] = {
    x: centerX - hipWidth / 2,
    y: hipY,
    z: hipZ,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_HIP] = {
    x: centerX + hipWidth / 2,
    y: hipY,
    z: hipZ,
    visibility: 1,
  }
  landmarks[LANDMARK.LEFT_ANKLE] = {
    x: centerX - 0.05,
    y: bodyBottomY,
    z: 0,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_ANKLE] = {
    x: centerX + 0.05,
    y: bodyBottomY,
    z: 0,
    visibility: 1,
  }
  landmarks[LANDMARK.LEFT_HEEL] = {
    x: centerX - 0.04,
    y: bodyBottomY,
    z: 0,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_HEEL] = {
    x: centerX + 0.04,
    y: bodyBottomY,
    z: 0,
    visibility: 1,
  }
  landmarks[LANDMARK.LEFT_FOOT_INDEX] = {
    x: centerX - 0.03,
    y: bodyBottomY,
    z: 0,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_FOOT_INDEX] = {
    x: centerX + 0.03,
    y: bodyBottomY,
    z: 0,
    visibility: 1,
  }

  return landmarks
}

function runTransformSequence(deltaSteps: number[]): {
  position: THREE.Vector3
  scale: THREE.Vector3
  smoothedAnchor: THREE.Vector3
  smoothedGlobalScale: number
} {
  const fitProfile = createFitProfile()
  const initialLandmarks = createLandmarks()
  const nextLandmarks = createLandmarks({
    centerX: 0.62,
    shiftY: 0.03,
    shoulderWidth: 0.26,
    hipWidth: 0.19,
    torsoHeight: 0.31,
    bodyHeight: 0.82,
  })
  const scratch = createTrackedModelTransformScratch()

  updateTrackedModelTransform(
    fitProfile,
    initialLandmarks,
    100,
    100,
    scratch,
    {
      sourceWidth: 100,
      sourceHeight: 100,
      deltaSeconds: 1 / 60,
    },
  )

  deltaSteps.forEach((deltaSeconds) => {
    updateTrackedModelTransform(
      fitProfile,
      nextLandmarks,
      100,
      100,
      scratch,
      {
        sourceWidth: 100,
        sourceHeight: 100,
        deltaSeconds,
      },
    )
  })

  return {
    position: scratch.position.clone(),
    scale: scratch.scale.clone(),
    smoothedAnchor: scratch.smoothedAnchor.clone(),
    smoothedGlobalScale: scratch.smoothedGlobalScale,
  }
}

function computeTransformForLandmarks(
  landmarks: NormalizedLandmark[],
): ReturnType<typeof createTrackedModelTransformScratch> {
  const scratch = createTrackedModelTransformScratch()

  updateTrackedModelTransform(
    createFitProfile(),
    landmarks,
    100,
    100,
    scratch,
    {
      sourceWidth: 100,
      sourceHeight: 100,
      deltaSeconds: 1 / 60,
    },
  )

  return scratch
}

describe('computeFrameRateIndependentBlendFactor', () => {
  it('60fps 기준 계수는 그대로 유지해야 한다', () => {
    expect(computeFrameRateIndependentBlendFactor(0.35, 1 / 60)).toBeCloseTo(0.35, 8)
  })

  it('30fps에서는 같은 실제 시간 응답이 되도록 보정해야 한다', () => {
    expect(computeFrameRateIndependentBlendFactor(0.35, 1 / 30)).toBeCloseTo(
      1 - Math.pow(1 - 0.35, 2),
      8,
    )
  })

  it('비정상 delta는 안전 범위로 고정해야 한다', () => {
    expect(resolveSmoothingDeltaSeconds(undefined)).toBeCloseTo(1 / 60, 8)
    expect(resolveSmoothingDeltaSeconds(1)).toBeCloseTo(1 / 12, 8)
    expect(resolveSmoothingDeltaSeconds(0)).toBeCloseTo(1 / 240, 8)
  })
})

describe('updateTrackedModelTransform', () => {
  it('상체가 기울어지면 루트 pitch와 roll이 계산되어야 한다', () => {
    const scratch = computeTransformForLandmarks(
      createLandmarks({
        shoulderCenterOffsetX: 0.05,
        shoulderZ: -0.08,
        hipZ: 0.04,
      }),
    )

    expect(
      Math.abs(scratch.bodyRoll) + Math.abs(scratch.bodyPitch),
    ).toBeGreaterThan(0.05)
  })

  it('미러 웹캠 기준 좌우 기울임 부호가 화면과 일치해야 한다', () => {
    const leftLeanScratch = computeTransformForLandmarks(
      createLandmarks({
        leftShoulderYOffset: -0.05,
        rightShoulderYOffset: 0.05,
      }),
    )
    const rightLeanScratch = computeTransformForLandmarks(
      createLandmarks({
        leftShoulderYOffset: 0.05,
        rightShoulderYOffset: -0.05,
      }),
    )

    expect(leftLeanScratch.bodyRoll).toBeLessThan(0)
    expect(rightLeanScratch.bodyRoll).toBeGreaterThan(0)
  })

  it('앞으로 숙일 때 pitch 부호가 디스플레이 기준으로 자연스럽게 적용되어야 한다', () => {
    const forwardLeanScratch = computeTransformForLandmarks(
      createLandmarks({
        shoulderZ: -0.08,
        hipZ: 0.04,
      }),
    )
    const backwardLeanScratch = computeTransformForLandmarks(
      createLandmarks({
        shoulderZ: 0.08,
        hipZ: -0.04,
      }),
    )

    expect(forwardLeanScratch.bodyPitch).toBeLessThan(0)
    expect(backwardLeanScratch.bodyPitch).toBeGreaterThan(0)
  })

  it('앞뒤 기울임이 있어도 스케일이 과도하게 줄어들지 않아야 한다', () => {
    const uprightScratch = computeTransformForLandmarks(
      createLandmarks({
        torsoHeight: 0.28,
        bodyHeight: 0.78,
      }),
    )
    const forwardLeanScratch = computeTransformForLandmarks(
      createLandmarks({
        torsoHeight: 0.22,
        bodyHeight: 0.66,
        shoulderZ: -0.08,
        hipZ: 0.04,
      }),
    )

    expect(forwardLeanScratch.scale.y).toBeGreaterThan(uprightScratch.scale.y * 0.94)
    expect(forwardLeanScratch.scale.x).toBeGreaterThan(uprightScratch.scale.x * 0.94)
  })

  it('같은 경과 시간이라면 프레임 수가 달라도 유사한 위치와 스케일을 유지해야 한다', () => {
    const lowFpsResult = runTransformSequence([1 / 30])
    const highFpsResult = runTransformSequence([1 / 60, 1 / 60])

    expect(
      Math.abs(lowFpsResult.position.x - highFpsResult.position.x),
    ).toBeLessThan(0.001)
    expect(
      Math.abs(lowFpsResult.position.y - highFpsResult.position.y),
    ).toBeLessThan(0.001)
    expect(
      Math.abs(lowFpsResult.scale.x - highFpsResult.scale.x),
    ).toBeLessThan(0.001)
    expect(
      Math.abs(lowFpsResult.scale.y - highFpsResult.scale.y),
    ).toBeLessThan(0.001)
    expect(
      Math.abs(lowFpsResult.scale.z - highFpsResult.scale.z),
    ).toBeLessThan(0.001)
    expect(
      Math.abs(lowFpsResult.smoothedAnchor.x - highFpsResult.smoothedAnchor.x),
    ).toBeLessThan(0.001)
    expect(
      Math.abs(
        lowFpsResult.smoothedGlobalScale - highFpsResult.smoothedGlobalScale,
      ),
    ).toBeLessThan(0.001)
  })
})
