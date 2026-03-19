/**
 * MHR 126-bone skeleton constants for PoseMapper.
 *
 * Rest directions extracted from rigged_avatar.glb (SAM3DBody MHR)
 * bind-pose analysis. The GLB uses an A-pose (arms ~48 deg below horizontal).
 *
 * Coordinate system: Three.js Y-up (matches GLB world space).
 */
import { Quaternion, Vector3 } from 'three'

// ─── MediaPipe Pose 33-landmark indices ───────────────────────────
// Re-exported from body-measurement/constants for AR module independence.
export const MP_LANDMARK = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const

// Confidence 산출용 핵심 8 랜드마크
export const CONFIDENCE_LANDMARKS = [
  MP_LANDMARK.LEFT_SHOULDER,
  MP_LANDMARK.RIGHT_SHOULDER,
  MP_LANDMARK.LEFT_ELBOW,
  MP_LANDMARK.RIGHT_ELBOW,
  MP_LANDMARK.LEFT_HIP,
  MP_LANDMARK.RIGHT_HIP,
  MP_LANDMARK.LEFT_KNEE,
  MP_LANDMARK.RIGHT_KNEE,
] as const

// ─── Controlled bone names (18) ──────────────────────────────────
export const CONTROLLED_BONES = [
  'root',
  'c_spine0',
  'c_neck',
  'c_head',
  'l_uparm',
  'l_lowarm',
  'l_wrist',
  'r_uparm',
  'r_lowarm',
  'r_wrist',
  'l_upleg',
  'l_lowleg',
  'l_foot',
  'r_upleg',
  'r_lowleg',
  'r_foot',
] as const

export type ControlledBoneName = (typeof CONTROLLED_BONES)[number]

// ─── Bone hierarchy (parent relationships) ────────────────────────
// Identity 처리 본: l/r_clavicle, l/r_wrist_twist, spine1~3, foot 하위
export const BONE_PARENT: Record<ControlledBoneName, ControlledBoneName | null> = {
  root: null,
  c_spine0: 'root',
  c_neck: 'c_spine0',    // spine1~3은 spine0 회전 계층 전파
  c_head: 'c_neck',
  l_uparm: 'c_spine0',   // l_clavicle은 GA에서 identity
  l_lowarm: 'l_uparm',
  l_wrist: 'l_lowarm',   // l_wrist_twist는 GA에서 identity
  r_uparm: 'c_spine0',   // r_clavicle은 GA에서 identity
  r_lowarm: 'r_uparm',
  r_wrist: 'r_lowarm',   // r_wrist_twist는 GA에서 identity
  l_upleg: 'root',
  l_lowleg: 'l_upleg',
  l_foot: 'l_lowleg',
  r_upleg: 'root',
  r_lowleg: 'r_upleg',
  r_foot: 'r_lowleg',
}

// ─── Bone traversal order (parent before child) ──────────────────
// root는 translate 전용이므로 rotation 순회에서 제외.
export const BONE_TRAVERSAL_ORDER: readonly ControlledBoneName[] = [
  'c_spine0',
  'c_neck',
  'c_head',
  'l_uparm',
  'l_lowarm',
  'l_wrist',
  'r_uparm',
  'r_lowarm',
  'r_wrist',
  'l_upleg',
  'l_lowleg',
  'l_foot',
  'r_upleg',
  'r_lowleg',
  'r_foot',
] as const

// ─── Rest direction vectors (bind-pose, world space) ─────────────
// rigged_avatar.glb T-pose/A-pose bone analysis results.
// Each vector: normalized direction from bone origin to child bone origin.
//
// GLB world positions (bind pose, cm units):
//   root:      [  0.00,  92.40,   0.00]
//   c_spine3:  [  0.00, 134.83,  -3.71]
//   l_uparm:   [ 17.59, 141.94,  -3.22]
//   l_lowarm:  [ 34.79, 122.92,  -1.85]
//   l_wrist:   [ 53.99, 111.33,  13.18]
//   l_upleg:   [  8.20,  90.56,   0.53]
//   l_lowleg:  [ 13.21,  48.95,  -1.89]
//   l_foot:    [ 18.00,   7.39,  -6.19]
//   c_neck:    [  0.00, 144.19,   0.68]
//   c_head:    [  0.00, 153.70,   3.54]

/** Direction from bone to child in GLB bind pose (world space, normalized). */
export const MHR_REST_DIRECTIONS: Readonly<Record<ControlledBoneName, Vector3>> = {
  // root: translate only, direction unused for rotation
  root: new Vector3(0, 1, 0),

  // spine: root → shoulder midpoint (l/r_uparm midpoint = [0, 141.94, -3.22])
  // direction: [0, 49.54, -3.22] → normalized
  c_spine0: new Vector3(0, 0.998, -0.065).normalize(),

  // neck: c_neck → c_head = [0, 9.51, 2.86]
  c_neck: new Vector3(0, 0.957, 0.288).normalize(),

  // head: forward-looking direction (bind pose facing -Z in GLB convention)
  // 실제 head→jaw 방향 = [0, -1, 0] 이지만, landmark 기반 head 방향은
  // nose+ears에서 산출하므로 forward direction 사용
  c_head: new Vector3(0, 0, -1),

  // left arm (A-pose, ~48 deg below horizontal)
  // l_uparm → l_lowarm: [17.20, -19.02, 1.37]
  l_uparm: new Vector3(0.670, -0.741, 0.053).normalize(),
  // l_lowarm → l_wrist: [19.20, -11.59, 15.03]
  l_lowarm: new Vector3(0.711, -0.429, 0.557).normalize(),
  // l_wrist: same direction as lowarm (GA에서 단순화)
  l_wrist: new Vector3(0.711, -0.429, 0.557).normalize(),

  // right arm (mirror of left)
  // r_uparm → r_lowarm: [-17.20, -19.02, 1.37]
  r_uparm: new Vector3(-0.670, -0.741, 0.053).normalize(),
  // r_lowarm → r_wrist: [-19.20, -11.59, 15.03]
  r_lowarm: new Vector3(-0.711, -0.429, 0.557).normalize(),
  r_wrist: new Vector3(-0.711, -0.429, 0.557).normalize(),

  // left leg (nearly vertical, slight outward lean)
  // l_upleg → l_lowleg: [5.01, -41.61, -2.42]
  l_upleg: new Vector3(0.119, -0.991, -0.058).normalize(),
  // l_lowleg → l_foot: [4.79, -41.56, -4.30]
  l_lowleg: new Vector3(0.114, -0.988, -0.102).normalize(),
  // l_foot: ankle → foot_index (forward-down direction)
  l_foot: new Vector3(0, -0.259, -0.966).normalize(),

  // right leg (mirror of left)
  r_upleg: new Vector3(-0.119, -0.991, -0.058).normalize(),
  r_lowleg: new Vector3(-0.114, -0.988, -0.102).normalize(),
  r_foot: new Vector3(0, -0.259, -0.966).normalize(),
}

// ─── Bone mapping: MediaPipe landmarks → MHR bone ────────────────

export interface MhrBoneEntry {
  /** MHR bone name in GLB */
  bone: ControlledBoneName
  /** Landmark index for segment start (averaged if array length > 1) */
  fromLandmarks: readonly number[]
  /** Landmark index for segment end (averaged if array length > 1) */
  toLandmarks: readonly number[]
  /** Parent bone for local rotation computation */
  parent: ControlledBoneName | null
  /** Bind-pose direction vector (world space) */
  restDirection: Vector3
}

/**
 * Ordered bone mapping table. Traversal order guarantees parent before child.
 * root is handled separately (position only).
 */
export const MHR_BONE_MAP: readonly MhrBoneEntry[] = [
  // ── Spine chain ──
  {
    bone: 'c_spine0',
    fromLandmarks: [MP_LANDMARK.LEFT_HIP, MP_LANDMARK.RIGHT_HIP],
    toLandmarks: [MP_LANDMARK.LEFT_SHOULDER, MP_LANDMARK.RIGHT_SHOULDER],
    parent: null,  // root is position-only
    restDirection: MHR_REST_DIRECTIONS.c_spine0,
  },
  {
    bone: 'c_neck',
    fromLandmarks: [MP_LANDMARK.LEFT_SHOULDER, MP_LANDMARK.RIGHT_SHOULDER],
    toLandmarks: [MP_LANDMARK.NOSE],
    parent: 'c_spine0',
    restDirection: MHR_REST_DIRECTIONS.c_neck,
  },
  {
    bone: 'c_head',
    fromLandmarks: [MP_LANDMARK.NOSE],
    toLandmarks: [MP_LANDMARK.LEFT_EAR, MP_LANDMARK.RIGHT_EAR],
    parent: 'c_neck',
    restDirection: MHR_REST_DIRECTIONS.c_head,
  },

  // ── Left arm ──
  {
    bone: 'l_uparm',
    fromLandmarks: [MP_LANDMARK.LEFT_SHOULDER],
    toLandmarks: [MP_LANDMARK.LEFT_ELBOW],
    parent: 'c_spine0',
    restDirection: MHR_REST_DIRECTIONS.l_uparm,
  },
  {
    bone: 'l_lowarm',
    fromLandmarks: [MP_LANDMARK.LEFT_ELBOW],
    toLandmarks: [MP_LANDMARK.LEFT_WRIST],
    parent: 'l_uparm',
    restDirection: MHR_REST_DIRECTIONS.l_lowarm,
  },
  {
    bone: 'l_wrist',
    fromLandmarks: [MP_LANDMARK.LEFT_WRIST],
    toLandmarks: [MP_LANDMARK.LEFT_WRIST],  // no finger data, identity in GA
    parent: 'l_lowarm',
    restDirection: MHR_REST_DIRECTIONS.l_wrist,
  },

  // ── Right arm ──
  {
    bone: 'r_uparm',
    fromLandmarks: [MP_LANDMARK.RIGHT_SHOULDER],
    toLandmarks: [MP_LANDMARK.RIGHT_ELBOW],
    parent: 'c_spine0',
    restDirection: MHR_REST_DIRECTIONS.r_uparm,
  },
  {
    bone: 'r_lowarm',
    fromLandmarks: [MP_LANDMARK.RIGHT_ELBOW],
    toLandmarks: [MP_LANDMARK.RIGHT_WRIST],
    parent: 'r_uparm',
    restDirection: MHR_REST_DIRECTIONS.r_lowarm,
  },
  {
    bone: 'r_wrist',
    fromLandmarks: [MP_LANDMARK.RIGHT_WRIST],
    toLandmarks: [MP_LANDMARK.RIGHT_WRIST],  // identity in GA
    parent: 'r_lowarm',
    restDirection: MHR_REST_DIRECTIONS.r_wrist,
  },

  // ── Left leg ──
  {
    bone: 'l_upleg',
    fromLandmarks: [MP_LANDMARK.LEFT_HIP],
    toLandmarks: [MP_LANDMARK.LEFT_KNEE],
    parent: null,  // root is position-only
    restDirection: MHR_REST_DIRECTIONS.l_upleg,
  },
  {
    bone: 'l_lowleg',
    fromLandmarks: [MP_LANDMARK.LEFT_KNEE],
    toLandmarks: [MP_LANDMARK.LEFT_ANKLE],
    parent: 'l_upleg',
    restDirection: MHR_REST_DIRECTIONS.l_lowleg,
  },
  {
    bone: 'l_foot',
    fromLandmarks: [MP_LANDMARK.LEFT_ANKLE],
    toLandmarks: [MP_LANDMARK.LEFT_FOOT_INDEX],
    parent: 'l_lowleg',
    restDirection: MHR_REST_DIRECTIONS.l_foot,
  },

  // ── Right leg ──
  {
    bone: 'r_upleg',
    fromLandmarks: [MP_LANDMARK.RIGHT_HIP],
    toLandmarks: [MP_LANDMARK.RIGHT_KNEE],
    parent: null,  // root is position-only
    restDirection: MHR_REST_DIRECTIONS.r_upleg,
  },
  {
    bone: 'r_lowleg',
    fromLandmarks: [MP_LANDMARK.RIGHT_KNEE],
    toLandmarks: [MP_LANDMARK.RIGHT_ANKLE],
    parent: 'r_upleg',
    restDirection: MHR_REST_DIRECTIONS.r_lowleg,
  },
  {
    bone: 'r_foot',
    fromLandmarks: [MP_LANDMARK.RIGHT_ANKLE],
    toLandmarks: [MP_LANDMARK.RIGHT_FOOT_INDEX],
    parent: 'r_lowleg',
    restDirection: MHR_REST_DIRECTIONS.r_foot,
  },
]

// ─── GLB actual bone names (for Bone lookup in loaded GLTF) ──────
// wrist_twist와 clavicle은 GA에서 identity이지만, GA-3 Bone 맵 생성 시 필요
export const MHR_GLB_BONE_NAMES = {
  root: 'root',
  c_spine0: 'c_spine0',
  c_spine1: 'c_spine1',
  c_spine2: 'c_spine2',
  c_spine3: 'c_spine3',
  c_neck: 'c_neck',
  c_head: 'c_head',
  l_clavicle: 'l_clavicle',
  l_uparm: 'l_uparm',
  l_lowarm: 'l_lowarm',
  l_wrist_twist: 'l_wrist_twist',
  l_wrist: 'l_wrist',
  r_clavicle: 'r_clavicle',
  r_uparm: 'r_uparm',
  r_lowarm: 'r_lowarm',
  r_wrist_twist: 'r_wrist_twist',
  r_wrist: 'r_wrist',
  l_upleg: 'l_upleg',
  l_lowleg: 'l_lowleg',
  l_foot: 'l_foot',
  r_upleg: 'r_upleg',
  r_lowleg: 'r_lowleg',
  r_foot: 'r_foot',
} as const

// ─── PoseMapper output types ─────────────────────────────────────

export interface PoseMapperResult {
  /** Hip midpoint in Three.js Y-up coordinates */
  rootPosition: { x: number; y: number; z: number }
  /** MHR bone name → local quaternion */
  boneRotations: Map<string, Quaternion>
  /** 0~1, average visibility of CONFIDENCE_LANDMARKS */
  confidence: number
  /** performance.now() timestamp */
  timestamp: number
}

// ─── Smoothing constants ─────────────────────────────────────────

/** Slerp interpolation factor (0=keep previous, 1=use new) */
export const SLERP_ALPHA = 0.3

/** Max rotation change per frame (radians). ~45 degrees */
export const MAX_ROTATION_DELTA_RAD = Math.PI / 4

/** Landmark visibility threshold — below this, freeze bone */
export const VISIBILITY_FREEZE_THRESHOLD = 0.5
