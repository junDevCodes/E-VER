import { describe, it, expect, beforeEach } from 'vitest'
import { Quaternion, Vector3, MathUtils } from 'three'
import {
  createPoseMapper,
  computeRootPosition,
  computeBoneRotation,
  computeConfidence,
  mpToThree,
} from '../pose-mapper'
import type { Landmark } from '../pose-mapper'
import {
  MP_LANDMARK,
  MHR_REST_DIRECTIONS,
  SLERP_ALPHA,
  VISIBILITY_FREEZE_THRESHOLD,
} from '../mhr-skeleton'

// ─── Test helpers ────────────────────────────────────────────────

/** Create a 33-landmark array with default values */
function makeLandmarks(overrides?: Partial<Record<number, Partial<Landmark>>>): Landmark[] {
  const lms: Landmark[] = []
  for (let i = 0; i < 33; i++) {
    lms[i] = { x: 0.5, y: 0.5, z: 0, visibility: 1.0 }
  }
  if (overrides) {
    for (const [idx, patch] of Object.entries(overrides)) {
      Object.assign(lms[Number(idx)], patch)
    }
  }
  return lms
}

/**
 * Build an A-pose landmark set that matches the GLB bind pose.
 * The rest directions in mhr-skeleton.ts were extracted from the GLB.
 * When landmarks match rest directions, all bone rotations should be near-identity.
 */
function makeAposeLandmarks(): Landmark[] {
  // Approximate MediaPipe coordinates for a person in the GLB's A-pose.
  // GLB world positions (cm): root [0,92.4,0], spine3 [0,134.83,-3.71],
  // l_uparm [17.59,141.94,-3.22], l_lowarm [34.79,122.92,-1.85], etc.
  //
  // Convert GLB cm to MP normalized (inverse of mpToThree):
  // mpX = glbX/scale + 0.5, mpY = 0.5 - glbY/scale, mpZ = -glbZ/scale
  // Using scale = 200 (full body ~200cm in 0-1 range)
  const S = 200

  function glbToMp(gx: number, gy: number, gz: number): Landmark {
    return {
      x: gx / S + 0.5,
      y: 0.5 - gy / S,
      z: -gz / S,
      visibility: 1.0,
    }
  }

  const lms = makeLandmarks()

  // Nose (approximate: head position + forward offset)
  lms[MP_LANDMARK.NOSE] = glbToMp(0, 153.70, 3.54)
  // Ears (approximate: slightly behind and to sides of head)
  lms[MP_LANDMARK.LEFT_EAR] = glbToMp(7, 153, -2)
  lms[MP_LANDMARK.RIGHT_EAR] = glbToMp(-7, 153, -2)
  // Shoulders
  lms[MP_LANDMARK.LEFT_SHOULDER] = glbToMp(17.59, 141.94, -3.22)
  lms[MP_LANDMARK.RIGHT_SHOULDER] = glbToMp(-17.59, 141.94, -3.22)
  // Elbows
  lms[MP_LANDMARK.LEFT_ELBOW] = glbToMp(34.79, 122.92, -1.85)
  lms[MP_LANDMARK.RIGHT_ELBOW] = glbToMp(-34.79, 122.92, -1.85)
  // Wrists
  lms[MP_LANDMARK.LEFT_WRIST] = glbToMp(53.99, 111.33, 13.18)
  lms[MP_LANDMARK.RIGHT_WRIST] = glbToMp(-53.99, 111.33, 13.18)
  // Hips
  lms[MP_LANDMARK.LEFT_HIP] = glbToMp(8.20, 90.56, 0.53)
  lms[MP_LANDMARK.RIGHT_HIP] = glbToMp(-8.20, 90.56, 0.53)
  // Knees
  lms[MP_LANDMARK.LEFT_KNEE] = glbToMp(13.21, 48.95, -1.89)
  lms[MP_LANDMARK.RIGHT_KNEE] = glbToMp(-13.21, 48.95, -1.89)
  // Ankles
  lms[MP_LANDMARK.LEFT_ANKLE] = glbToMp(18.00, 7.39, -6.19)
  lms[MP_LANDMARK.RIGHT_ANKLE] = glbToMp(-18.00, 7.39, -6.19)
  // Feet
  lms[MP_LANDMARK.LEFT_FOOT_INDEX] = glbToMp(18, 2, -15)
  lms[MP_LANDMARK.RIGHT_FOOT_INDEX] = glbToMp(-18, 2, -15)

  return lms
}

/** Check quaternion is near-identity (w ≈ 1) */
function expectNearIdentity(q: Quaternion, tolerance = 0.15): void {
  // Quaternion identity: (0, 0, 0, 1). Also accept (0, 0, 0, -1) = same rotation.
  const w = Math.abs(q.w)
  const angle = 2 * Math.acos(Math.min(1, w))
  expect(angle).toBeLessThan(tolerance)
}

/** Get angle in degrees between quaternion and identity */
function angleDeg(q: Quaternion): number {
  const w = Math.min(1, Math.abs(q.w))
  return MathUtils.radToDeg(2 * Math.acos(w))
}

// ─── Tests ───────────────────────────────────────────────────────

describe('mpToThree coordinate transform', () => {
  it('converts center (0.5, 0.5, 0) → origin (0, 0, 0)', () => {
    const v = mpToThree({ x: 0.5, y: 0.5, z: 0 })
    expect(v.x).toBeCloseTo(0, 5)
    expect(v.y).toBeCloseTo(0, 5)
    expect(v.z).toBeCloseTo(0, 5)
  })

  it('flips Y: MP y=0 (top) → Three y=+0.5 (up)', () => {
    const v = mpToThree({ x: 0.5, y: 0, z: 0 })
    expect(v.y).toBeCloseTo(0.5, 5)
  })

  it('flips Z: MP z=+1 (far) → Three z=-1', () => {
    const v = mpToThree({ x: 0.5, y: 0.5, z: 1 })
    expect(v.z).toBeCloseTo(-1, 5)
  })

  it('shifts X: MP x=1 (right) → Three x=+0.5', () => {
    const v = mpToThree({ x: 1, y: 0.5, z: 0 })
    expect(v.x).toBeCloseTo(0.5, 5)
  })
})

describe('computeRootPosition', () => {
  it('computes hip midpoint correctly', () => {
    const lms = makeLandmarks({
      [MP_LANDMARK.LEFT_HIP]: { x: 0.6, y: 0.7, z: 0.1 },
      [MP_LANDMARK.RIGHT_HIP]: { x: 0.4, y: 0.7, z: 0.1 },
    })
    const pos = computeRootPosition(lms)
    // midpoint MP: (0.5, 0.7, 0.1) → Three: (0, -0.2, -0.1)
    expect(pos.x).toBeCloseTo(0, 3)
    expect(pos.y).toBeCloseTo(-0.2, 3)
    expect(pos.z).toBeCloseTo(-0.1, 3)
  })
})

describe('computeConfidence', () => {
  it('returns 1.0 when all 8 landmarks fully visible', () => {
    const lms = makeLandmarks() // all visibility=1.0
    expect(computeConfidence(lms)).toBeCloseTo(1.0, 5)
  })

  it('returns ~0.5 when half invisible', () => {
    const lms = makeLandmarks({
      [MP_LANDMARK.LEFT_SHOULDER]: { visibility: 0 },
      [MP_LANDMARK.RIGHT_SHOULDER]: { visibility: 0 },
      [MP_LANDMARK.LEFT_ELBOW]: { visibility: 0 },
      [MP_LANDMARK.RIGHT_ELBOW]: { visibility: 0 },
    })
    expect(computeConfidence(lms)).toBeCloseTo(0.5, 2)
  })

  it('returns 0 when all invisible', () => {
    const lms = makeLandmarks()
    for (const idx of [11, 12, 13, 14, 23, 24, 25, 26]) {
      lms[idx].visibility = 0
    }
    expect(computeConfidence(lms)).toBeCloseTo(0, 5)
  })
})

describe('computeBoneRotation', () => {
  it('returns identity when current matches rest direction', () => {
    const rest = new Vector3(1, 0, 0)
    const from = new Vector3(0, 0, 0)
    const to = new Vector3(1, 0, 0) // same direction as rest
    const parentWorld = new Quaternion()

    const q = computeBoneRotation(from, to, rest, parentWorld)
    expectNearIdentity(q, 0.01)
  })

  it('returns 90-deg rotation when directions are perpendicular', () => {
    const rest = new Vector3(1, 0, 0) // rest points right
    const from = new Vector3(0, 0, 0)
    const to = new Vector3(0, 1, 0) // current points up → 90 deg
    const parentWorld = new Quaternion()

    const q = computeBoneRotation(from, to, rest, parentWorld)
    expect(angleDeg(q)).toBeCloseTo(90, 0)
  })

  it('returns identity for zero-length direction', () => {
    const rest = new Vector3(1, 0, 0)
    const from = new Vector3(1, 2, 3)
    const to = new Vector3(1, 2, 3) // same point
    const parentWorld = new Quaternion()

    const q = computeBoneRotation(from, to, rest, parentWorld)
    expectNearIdentity(q, 0.01)
  })

  it('accounts for parent world rotation', () => {
    const rest = new Vector3(1, 0, 0)
    const from = new Vector3(0, 0, 0)
    const to = new Vector3(0, 1, 0) // current points up

    // Parent rotated 90deg around Z (so +X became +Y in parent world)
    const parentWorld = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)

    const q = computeBoneRotation(from, to, rest, parentWorld)
    // World rotation: rest(1,0,0) → current(0,1,0) = 90deg around Z
    // Local = parent^-1 * world = (-90Z) * (90Z) ≈ identity
    expectNearIdentity(q, 0.05)
  })
})

describe('createPoseMapper — A-pose identity', () => {
  it('produces near-identity rotations for A-pose landmarks', () => {
    const mapper = createPoseMapper()
    const lms = makeAposeLandmarks()
    const result = mapper.mapPoseToSkeleton(lms, 0)

    // Check key bones — should be near identity since landmarks match rest directions
    const bonesToCheck = ['c_spine0', 'l_uparm', 'r_uparm', 'l_upleg', 'r_upleg']
    for (const bone of bonesToCheck) {
      const q = result.boneRotations.get(bone)
      expect(q).toBeDefined()
      if (q) {
        const deg = angleDeg(q)
        // Allow up to 15deg tolerance (A-pose coordinates are approximate)
        expect(deg).toBeLessThan(15)
      }
    }
  })

  it('returns correct bone count', () => {
    const mapper = createPoseMapper()
    const lms = makeAposeLandmarks()
    const result = mapper.mapPoseToSkeleton(lms, 0)
    // 15 bones in BONE_TRAVERSAL_ORDER
    expect(result.boneRotations.size).toBe(15)
  })
})

describe('createPoseMapper — arm raise', () => {
  it('left arm 90deg raise → l_uparm shows significant rotation', () => {
    const mapper = createPoseMapper()
    const lms = makeAposeLandmarks()

    // Move left elbow straight up from shoulder (horizontal arm)
    const shoulderX = lms[MP_LANDMARK.LEFT_SHOULDER].x
    const shoulderY = lms[MP_LANDMARK.LEFT_SHOULDER].y
    lms[MP_LANDMARK.LEFT_ELBOW] = {
      x: shoulderX + 0.1, // further right
      y: shoulderY,       // same height = horizontal arm
      z: 0,
      visibility: 1.0,
    }

    const result = mapper.mapPoseToSkeleton(lms, 0)
    const lUparm = result.boneRotations.get('l_uparm')
    expect(lUparm).toBeDefined()
    // A-pose rest is ~48deg below horizontal; horizontal = ~48deg rotation
    if (lUparm) {
      expect(angleDeg(lUparm)).toBeGreaterThan(10)
    }
  })

  it('right arm raise is symmetric with left', () => {
    const mapper = createPoseMapper()
    const lmsL = makeAposeLandmarks()
    const lmsR = makeAposeLandmarks()

    // Left arm horizontal
    lmsL[MP_LANDMARK.LEFT_ELBOW] = {
      x: lmsL[MP_LANDMARK.LEFT_SHOULDER].x + 0.1,
      y: lmsL[MP_LANDMARK.LEFT_SHOULDER].y,
      z: 0,
      visibility: 1.0,
    }

    // Right arm horizontal (mirror)
    lmsR[MP_LANDMARK.RIGHT_ELBOW] = {
      x: lmsR[MP_LANDMARK.RIGHT_SHOULDER].x - 0.1,
      y: lmsR[MP_LANDMARK.RIGHT_SHOULDER].y,
      z: 0,
      visibility: 1.0,
    }

    const mapperL = createPoseMapper()
    const mapperR = createPoseMapper()
    const resultL = mapperL.mapPoseToSkeleton(lmsL, 0)
    const resultR = mapperR.mapPoseToSkeleton(lmsR, 0)

    const lAngle = angleDeg(resultL.boneRotations.get('l_uparm')!)
    const rAngle = angleDeg(resultR.boneRotations.get('r_uparm')!)

    // Symmetric within 5 degrees
    expect(Math.abs(lAngle - rAngle)).toBeLessThan(5)
  })
})

describe('createPoseMapper — visibility freeze', () => {
  let mapper: ReturnType<typeof createPoseMapper>

  beforeEach(() => {
    mapper = createPoseMapper()
  })

  it('freezes bone when visibility drops below threshold', () => {
    // Frame 1: normal A-pose
    const lms1 = makeAposeLandmarks()
    const r1 = mapper.mapPoseToSkeleton(lms1, 0)
    const q1 = r1.boneRotations.get('l_uparm')!.clone()

    // Frame 2: left shoulder+elbow invisible
    const lms2 = makeAposeLandmarks()
    lms2[MP_LANDMARK.LEFT_SHOULDER].visibility = 0.1 // below threshold
    lms2[MP_LANDMARK.LEFT_ELBOW].visibility = 0.1

    // Also change position to verify freeze ignores it
    lms2[MP_LANDMARK.LEFT_ELBOW].y = 0.2

    const r2 = mapper.mapPoseToSkeleton(lms2, 16)
    const q2 = r2.boneRotations.get('l_uparm')!

    // Should be frozen (same as frame 1's smoothed value)
    expect(q2.angleTo(q1)).toBeLessThan(0.01)
  })
})

describe('createPoseMapper — slerp smoothing', () => {
  it('smooths abrupt changes over frames', () => {
    const mapper = createPoseMapper()

    // Frame 1: A-pose
    const lms1 = makeAposeLandmarks()
    const r1 = mapper.mapPoseToSkeleton(lms1, 0)

    // Frame 2: drastically different arm position
    const lms2 = makeAposeLandmarks()
    lms2[MP_LANDMARK.LEFT_ELBOW] = {
      x: lms2[MP_LANDMARK.LEFT_SHOULDER].x,
      y: lms2[MP_LANDMARK.LEFT_SHOULDER].y - 0.3, // arm straight up
      z: 0,
      visibility: 1.0,
    }
    const r2 = mapper.mapPoseToSkeleton(lms2, 16)

    // Frame 3: same drastically different position
    const r3 = mapper.mapPoseToSkeleton(lms2, 32)

    const q2 = r2.boneRotations.get('l_uparm')!
    const q3 = r3.boneRotations.get('l_uparm')!

    // Frame 3 should be closer to the "target" than frame 2
    // (smoothing converges over time)
    // We can't easily compute the raw target, but q3 should differ from q2
    const angleBetween = q2.angleTo(q3)
    expect(angleBetween).toBeGreaterThan(0.001) // not stuck
  })
})

describe('createPoseMapper — reset', () => {
  it('clears smoothing state on reset', () => {
    const mapper = createPoseMapper()
    const lms = makeAposeLandmarks()

    // Process some frames to build smoothing state
    mapper.mapPoseToSkeleton(lms, 0)
    mapper.mapPoseToSkeleton(lms, 16)

    // Reset
    mapper.reset()

    // Next frame should behave like first frame (no smoothing applied)
    const result = mapper.mapPoseToSkeleton(lms, 32)
    expect(result.boneRotations.size).toBe(15)
    expect(result.confidence).toBeCloseTo(1.0, 2)
  })
})

describe('createPoseMapper — result structure', () => {
  it('returns complete PoseMapperResult', () => {
    const mapper = createPoseMapper()
    const lms = makeAposeLandmarks()
    const ts = 12345

    const result = mapper.mapPoseToSkeleton(lms, ts)

    expect(result.timestamp).toBe(ts)
    expect(result.confidence).toBeGreaterThan(0)
    expect(result.confidence).toBeLessThanOrEqual(1)
    expect(result.rootPosition).toHaveProperty('x')
    expect(result.rootPosition).toHaveProperty('y')
    expect(result.rootPosition).toHaveProperty('z')
    expect(result.boneRotations).toBeInstanceOf(Map)

    // All quaternions should be normalized
    for (const [, q] of result.boneRotations) {
      expect(q.length()).toBeCloseTo(1, 3)
    }
  })

  it('wrist bones get identity (no finger data)', () => {
    const mapper = createPoseMapper()
    const lms = makeAposeLandmarks()
    const result = mapper.mapPoseToSkeleton(lms, 0)

    const lWrist = result.boneRotations.get('l_wrist')!
    const rWrist = result.boneRotations.get('r_wrist')!
    expectNearIdentity(lWrist, 0.01)
    expectNearIdentity(rWrist, 0.01)
  })
})
