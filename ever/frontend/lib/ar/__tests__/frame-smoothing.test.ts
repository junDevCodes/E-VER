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
}: {
  centerX?: number
  shiftY?: number
  shoulderWidth?: number
  hipWidth?: number
  torsoHeight?: number
  bodyHeight?: number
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
    x: centerX - shoulderWidth / 2,
    y: shoulderY,
    z: 0.02,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_SHOULDER] = {
    x: centerX + shoulderWidth / 2,
    y: shoulderY,
    z: 0.02,
    visibility: 1,
  }
  landmarks[LANDMARK.LEFT_HIP] = {
    x: centerX - hipWidth / 2,
    y: hipY,
    z: 0,
    visibility: 1,
  }
  landmarks[LANDMARK.RIGHT_HIP] = {
    x: centerX + hipWidth / 2,
    y: hipY,
    z: 0,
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
