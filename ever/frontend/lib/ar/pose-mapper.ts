/**
 * PoseMapper: MediaPipe 33 landmarks → MHR 126-bone local quaternions.
 *
 * Pipeline: landmarks → mpToThree → direction vectors → setFromUnitVectors → parent inverse → local quat
 * Smoothing: slerp + 45deg clamp + visibility freeze (GA-2-03)
 *
 * Usage:
 *   const mapper = createPoseMapper()
 *   const result = mapper.mapPoseToSkeleton(landmarks, performance.now())
 */
import { Quaternion, Vector3 } from 'three'
import {
  MP_LANDMARK,
  MHR_BONE_MAP,
  CONFIDENCE_LANDMARKS,
  SLERP_ALPHA,
  MAX_ROTATION_DELTA_RAD,
  VISIBILITY_FREEZE_THRESHOLD,
} from './mhr-skeleton'
import type { PoseMapperResult, ControlledBoneName } from './mhr-skeleton'

// ─── Landmark type (matches pose-lite-session.ts) ─────────────────
export interface Landmark {
  x: number
  y: number
  z: number
  visibility?: number
}

// ─── Coordinate transform: MediaPipe normalized → Three.js Y-up ──
// MP:  x right(0→1), y down(0→1), z toward-user(+, smaller=closer)
// Three: x right, y up, z toward-camera(+)
// Transform: center + flip Y + flip Z
export function mpToThree(lm: Landmark, out?: Vector3): Vector3 {
  const v = out ?? new Vector3()
  v.set(
    lm.x - 0.5,
    -(lm.y - 0.5),
    -(lm.z || 0),
  )
  return v
}

// ─── Helpers ──────────────────────────────────────────────────────

// Reusable temp vectors (GC optimization for per-frame hot path)
const _from = new Vector3()
const _to = new Vector3()
const _dir = new Vector3()
const _worldQ = new Quaternion()
const _parentInv = new Quaternion()
const _tempV = new Vector3()

/** Average multiple landmarks → single Three.js position */
function averageLandmarkPositions(
  landmarks: Landmark[],
  indices: readonly number[],
): Vector3 {
  const sum = new Vector3(0, 0, 0)
  let count = 0
  for (const idx of indices) {
    const lm = landmarks[idx]
    if (lm) {
      mpToThree(lm, _tempV)
      sum.add(_tempV)
      count++
    }
  }
  if (count > 0) sum.divideScalar(count)
  return sum
}

/** Min visibility across involved landmarks */
function minVisibility(landmarks: Landmark[], indices: readonly number[]): number {
  let min = 1.0
  for (const idx of indices) {
    const lm = landmarks[idx]
    if (!lm) return 0
    min = Math.min(min, lm.visibility ?? 0)
  }
  return min
}

// ─── Core computations (exported for testing) ─────────────────────

/** Hip midpoint (MP 23+24) → Three.js Y-up position */
export function computeRootPosition(landmarks: Landmark[]): { x: number; y: number; z: number } {
  const pos = averageLandmarkPositions(landmarks, [
    MP_LANDMARK.LEFT_HIP,
    MP_LANDMARK.RIGHT_HIP,
  ])
  return { x: pos.x, y: pos.y, z: pos.z }
}

/**
 * Compute local quaternion for a bone segment.
 *
 * 1. currentDir = normalize(toPos - fromPos)
 * 2. worldQuat = Quaternion.setFromUnitVectors(restDir, currentDir)
 * 3. localQuat = parentWorldQuat^-1 * worldQuat
 */
export function computeBoneRotation(
  fromPos: Vector3,
  toPos: Vector3,
  restDirection: Vector3,
  parentWorldQuat: Quaternion,
): Quaternion {
  _dir.copy(toPos).sub(fromPos)
  const len = _dir.length()
  if (len < 1e-6) return new Quaternion() // zero-length → identity
  _dir.divideScalar(len)

  _worldQ.setFromUnitVectors(restDirection, _dir)
  _parentInv.copy(parentWorldQuat).invert()
  return _parentInv.clone().multiply(_worldQ)
}

/** Average visibility of the 8 core landmarks (shoulders, elbows, hips, knees) */
export function computeConfidence(landmarks: Landmark[]): number {
  let sum = 0
  let count = 0
  for (const idx of CONFIDENCE_LANDMARKS) {
    const lm = landmarks[idx]
    if (lm) {
      sum += lm.visibility ?? 0
      count++
    }
  }
  return count > 0 ? sum / count : 0
}

// ─── Smoothing state (GA-2-03) ───────────────────────────────────

class SmoothingState {
  private prevRotations = new Map<string, Quaternion>()
  private prevRoot = { x: 0, y: 0, z: 0 }
  private hasFrame = false

  /** Slerp + 45-deg clamp smoothing for a bone quaternion */
  smoothRotation(bone: string, raw: Quaternion): Quaternion {
    const prev = this.prevRotations.get(bone)
    if (!prev || !this.hasFrame) {
      this.prevRotations.set(bone, raw.clone())
      return raw
    }

    const angle = prev.angleTo(raw)
    // Use the smaller of alpha and the clamped step
    const t = Math.min(SLERP_ALPHA, angle > 1e-6 ? MAX_ROTATION_DELTA_RAD / angle : 1)
    const smoothed = prev.clone().slerp(raw, t)
    this.prevRotations.set(bone, smoothed.clone())
    return smoothed
  }

  /** Linear interpolation for root position */
  smoothRoot(pos: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    if (!this.hasFrame) {
      this.prevRoot = { ...pos }
      return pos
    }
    const a = SLERP_ALPHA
    const out = {
      x: this.prevRoot.x + (pos.x - this.prevRoot.x) * a,
      y: this.prevRoot.y + (pos.y - this.prevRoot.y) * a,
      z: this.prevRoot.z + (pos.z - this.prevRoot.z) * a,
    }
    this.prevRoot = { ...out }
    return out
  }

  /** Return previous frame's quaternion (frozen bone) */
  freeze(bone: string): Quaternion {
    return this.prevRotations.get(bone)?.clone() ?? new Quaternion()
  }

  markInitialized(): void {
    this.hasFrame = true
  }

  reset(): void {
    this.prevRotations.clear()
    this.hasFrame = false
  }
}

// ─── PoseMapper factory ──────────────────────────────────────────

export interface PoseMapper {
  /** Main entry: landmarks → PoseMapperResult */
  mapPoseToSkeleton(landmarks: Landmark[], timestamp: number): PoseMapperResult
  /** Clear smoothing state (e.g., on stream restart) */
  reset(): void
}

export function createPoseMapper(): PoseMapper {
  const smoothing = new SmoothingState()

  function mapPoseToSkeleton(
    landmarks: Landmark[],
    timestamp: number,
  ): PoseMapperResult {
    const boneRotations = new Map<string, Quaternion>()
    const worldQuats = new Map<string, Quaternion>()

    // 1) Root position (translate only)
    const rawRoot = computeRootPosition(landmarks)
    const rootPosition = smoothing.smoothRoot(rawRoot)

    // 2) Iterate bones in hierarchy order (parent before child)
    for (const entry of MHR_BONE_MAP) {
      const { bone, fromLandmarks, toLandmarks, parent, restDirection } = entry

      // ── Identity shortcut: from == to (e.g., wrist with no finger data)
      if (
        fromLandmarks.length === toLandmarks.length &&
        fromLandmarks.every((v, i) => v === toLandmarks[i])
      ) {
        const identity = new Quaternion()
        boneRotations.set(bone, identity)
        const pw = parent ? (worldQuats.get(parent) ?? new Quaternion()) : new Quaternion()
        worldQuats.set(bone, pw.clone().multiply(identity))
        continue
      }

      // ── Visibility check → freeze
      const allIndices = [...fromLandmarks, ...toLandmarks]
      const vis = minVisibility(landmarks, allIndices)

      if (vis < VISIBILITY_FREEZE_THRESHOLD) {
        const frozen = smoothing.freeze(bone)
        boneRotations.set(bone, frozen)
        const pw = parent ? (worldQuats.get(parent) ?? new Quaternion()) : new Quaternion()
        worldQuats.set(bone, pw.clone().multiply(frozen))
        continue
      }

      // ── Compute direction from landmarks
      const fromPos = averageLandmarkPositions(landmarks, fromLandmarks)
      const toPos = averageLandmarkPositions(landmarks, toLandmarks)

      // ── Parent world quaternion
      const parentWorldQuat = parent
        ? (worldQuats.get(parent) ?? new Quaternion())
        : new Quaternion()

      // ── Compute local rotation
      const rawLocal = computeBoneRotation(fromPos, toPos, restDirection, parentWorldQuat)

      // ── Apply smoothing (slerp + clamp)
      const smoothedLocal = smoothing.smoothRotation(bone, rawLocal)

      boneRotations.set(bone, smoothedLocal)

      // ── Accumulate world quat for children
      worldQuats.set(bone, parentWorldQuat.clone().multiply(smoothedLocal))
    }

    smoothing.markInitialized()

    return {
      rootPosition,
      boneRotations,
      confidence: computeConfidence(landmarks),
      timestamp,
    }
  }

  function reset(): void {
    smoothing.reset()
  }

  return { mapPoseToSkeleton, reset }
}
