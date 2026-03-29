import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import type * as THREE from 'three'

declare module '@ssafy-mhk/e-ver' {
  interface TrackedModelTransformScratch {
    rootQuaternion: THREE.Quaternion
    bodyPitch: number
    bodyRoll: number
    stableTorsoHeightToShoulderRatio: number | null
  }

  interface TrackedModelTransformOptions {
    deltaSeconds?: number
    worldLandmarks?: NormalizedLandmark[] | null
  }
}
