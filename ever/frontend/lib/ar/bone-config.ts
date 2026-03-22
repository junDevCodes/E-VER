/**
 * MHR bone axis mapping + human ROM constraints.
 *
 * Verified by browser testing (2026-03-23, l_uparm screenshots):
 *   l_uparm X = 내외회전 (Internal/External Rotation)
 *   l_uparm Y = 위아래 (Abduction/Adduction — sideways lift)
 *   l_uparm Z = 앞뒤 (Flexion/Extension — forward lift)
 *
 * Mirrored bones (R side): X sign and Y sign flipped relative to L side.
 *
 * ROM values from standard anatomical references (degrees).
 * Each axis is [min, max] applied as Euler delta on top of the bind pose.
 */

export interface AxisConfig {
  /** Display label for this axis */
  label: string
  /** [min, max] in degrees — human ROM limits (enforced when ROM_ENABLED=true) */
  range: [number, number]
}

/** ROM 제한 ON/OFF — 포즈 캘리브레이션 완료 후 true로 전환 */
export const ROM_ENABLED = false

export interface BoneConfig {
  /** Human-readable name */
  label: string
  x: AxisConfig
  y: AxisConfig
  z: AxisConfig
}

// ─── Per-bone configs ────────────────────────────────────────────────

export const BONE_CONFIGS: Record<string, BoneConfig> = {
  // ── Spine ──────────────────────────────────────────────────────
  // Spine local: X=rotation(twist axis), Y=up(twist), Z=side bend
  c_spine0: {
    label: 'Spine 0 (Pelvis)',
    x: { label: 'Twist', range: [-15, 15] },
    y: { label: 'Side bend', range: [-10, 10] },
    z: { label: 'Bend fwd/back', range: [-15, 15] },
  },
  c_spine1: {
    label: 'Spine 1 (Lower)',
    x: { label: 'Twist', range: [-15, 15] },
    y: { label: 'Side bend', range: [-10, 10] },
    z: { label: 'Bend fwd/back', range: [-15, 15] },
  },
  c_spine2: {
    label: 'Spine 2 (Mid)',
    x: { label: 'Twist', range: [-20, 20] },
    y: { label: 'Side bend', range: [-15, 15] },
    z: { label: 'Bend fwd/back', range: [-20, 20] },
  },
  c_spine3: {
    label: 'Spine 3 (Upper)',
    x: { label: 'Twist', range: [-15, 15] },
    y: { label: 'Side bend', range: [-10, 10] },
    z: { label: 'Bend fwd/back', range: [-15, 15] },
  },

  // ── Neck / Head ────────────────────────────────────────────────
  c_neck: {
    label: 'Neck',
    x: { label: 'Twist L/R', range: [-60, 60] },
    y: { label: 'Tilt L/R', range: [-30, 30] },
    z: { label: 'Nod fwd/back', range: [-40, 40] },
  },
  c_head: {
    label: 'Head',
    x: { label: 'Twist L/R', range: [-30, 30] },
    y: { label: 'Tilt L/R', range: [-15, 15] },
    z: { label: 'Nod fwd/back', range: [-20, 20] },
  },

  // ── L Arm ──────────────────────────────────────────────────────
  l_clavicle: {
    label: 'L Shoulder (Clavicle)',
    x: { label: 'Rotate', range: [-5, 5] },
    y: { label: 'Shrug up/down', range: [-10, 15] },
    z: { label: 'Protract/Retract', range: [-15, 15] },
  },
  // l_uparm: X=내외회전, Y=위아래(외전), Z=앞뒤(굴곡)
  l_uparm: {
    label: 'L Upper Arm',
    x: { label: 'Rotate in/out', range: [-90, 90] },
    y: { label: 'Abduct/Adduct', range: [-30, 170] },
    z: { label: 'Flex/Extend', range: [-60, 170] },
  },
  l_lowarm: {
    label: 'L Forearm',
    x: { label: 'Pronation/Supination', range: [-90, 90] },
    y: { label: 'Twist', range: [-10, 10] },
    z: { label: 'Bend elbow', range: [-10, 145] },
  },
  l_wrist_twist: {
    label: 'L Wrist Twist',
    x: { label: 'Rotate', range: [-30, 30] },
    y: { label: 'Rotate', range: [-30, 30] },
    z: { label: 'Rotate', range: [-30, 30] },
  },
  l_wrist: {
    label: 'L Wrist',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Radial/Ulnar', range: [-25, 40] },
    z: { label: 'Flex/Extend', range: [-70, 70] },
  },

  // ── R Arm (mirrored: X and Y sign flipped vs L) ───────────────
  r_clavicle: {
    label: 'R Shoulder (Clavicle)',
    x: { label: 'Rotate', range: [-5, 5] },
    y: { label: 'Shrug up/down', range: [-15, 10] },
    z: { label: 'Protract/Retract', range: [-15, 15] },
  },
  // r_uparm: mirrored — Y flipped, Z flipped
  r_uparm: {
    label: 'R Upper Arm',
    x: { label: 'Rotate in/out', range: [-90, 90] },
    y: { label: 'Abduct/Adduct', range: [-170, 30] },
    z: { label: 'Flex/Extend', range: [-170, 60] },
  },
  r_lowarm: {
    label: 'R Forearm',
    x: { label: 'Pronation/Supination', range: [-90, 90] },
    y: { label: 'Twist', range: [-10, 10] },
    z: { label: 'Bend elbow', range: [-145, 10] },
  },
  r_wrist_twist: {
    label: 'R Wrist Twist',
    x: { label: 'Rotate', range: [-30, 30] },
    y: { label: 'Rotate', range: [-30, 30] },
    z: { label: 'Rotate', range: [-30, 30] },
  },
  r_wrist: {
    label: 'R Wrist',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Radial/Ulnar', range: [-40, 25] },
    z: { label: 'Flex/Extend', range: [-70, 70] },
  },

  // ── L Leg ──────────────────────────────────────────────────────
  // l_upleg: same pattern — X=rotate, Y=abduct, Z=flex
  l_upleg: {
    label: 'L Thigh',
    x: { label: 'Rotate in/out', range: [-45, 45] },
    y: { label: 'Abduct/Adduct', range: [-45, 45] },
    z: { label: 'Flex/Extend', range: [-30, 125] },
  },
  l_lowleg: {
    label: 'L Shin',
    x: { label: 'Rotate', range: [-5, 5] },
    y: { label: 'Twist', range: [-5, 5] },
    z: { label: 'Bend knee', range: [-145, 5] },
  },
  l_foot: {
    label: 'L Foot',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Inversion/Eversion', range: [-30, 20] },
    z: { label: 'Dorsiflex/Plantarflex', range: [-50, 30] },
  },

  // ── R Leg (mirrored) ──────────────────────────────────────────
  r_upleg: {
    label: 'R Thigh',
    x: { label: 'Rotate in/out', range: [-45, 45] },
    y: { label: 'Abduct/Adduct', range: [-45, 45] },
    z: { label: 'Flex/Extend', range: [-125, 30] },
  },
  r_lowleg: {
    label: 'R Shin',
    x: { label: 'Rotate', range: [-5, 5] },
    y: { label: 'Twist', range: [-5, 5] },
    z: { label: 'Bend knee', range: [-5, 145] },
  },
  r_foot: {
    label: 'R Foot',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Inversion/Eversion', range: [-20, 30] },
    z: { label: 'Dorsiflex/Plantarflex', range: [-30, 50] },
  },
}

// ─── Preset poses (delta from bind pose, degrees) ────────────────────

export interface PosePreset {
  label: string
  /** boneName → { x?, y?, z? } in degrees */
  values: Record<string, Partial<Record<'x' | 'y' | 'z', number>>>
}

/**
 * Anchor poses (verified by browser testing):
 *
 * 차렷 (arms tight): clavicle(-15,-5,5) uparm(50,-30,-20) lowarm(-30)
 * T-Pose (arms horizontal): uparm(0,45,0)
 *
 * Y axis range: 차렷 Y=-30 → T-Pose Y=45 = 75° total abduction
 * All other presets are interpolated/derived from these two anchors.
 */
export const POSE_PRESETS: PosePreset[] = [
  {
    label: '차렷',
    values: {
      l_clavicle: { x: -15, y: -5, z: 5 },
      r_clavicle: { x: -15, y: -5, z: 5 },
      l_uparm: { x: 50, y: -30, z: -20 },
      r_uparm: { x: 50, y: -30, z: -20 },
      l_lowarm: { x: -30 },
      r_lowarm: { x: -30 },
    },
  },
  {
    label: 'T-Pose',
    values: {
      l_uparm: { y: 45 },
      r_uparm: { y: 45 },
    },
  },
  {
    // A-Pose: 차렷~T-Pose 40% 지점 (팔 ~30° 벌림)
    // 차렷에서 clavicle/rotation 부분 완화, Y를 0 근처로
    label: 'A-Pose',
    values: {
      l_clavicle: { x: -5, y: -2, z: 2 },
      r_clavicle: { x: -5, y: -2, z: 2 },
      l_uparm: { x: 20, y: 0, z: -8 },
      r_uparm: { x: 20, y: 0, z: -8 },
      l_lowarm: { x: -10 },
      r_lowarm: { x: -10 },
    },
  },
  {
    // 양팔 앞으로: 차렷 기반 + 팔만 정면 수평으로 (좀비)
    // 차렷 Y=-30(밀착)에서 약간 벌림(-15) + Z로 전방 올림
    label: '양팔 앞으로',
    values: {
      l_clavicle: { x: -10, y: -3, z: 3 },
      r_clavicle: { x: -10, y: -3, z: 3 },
      l_uparm: { x: 30, y: -15, z: 45 },
      r_uparm: { x: 30, y: -15, z: 45 },
      l_lowarm: { x: -15 },
      r_lowarm: { x: -15 },
    },
  },
  {
    label: '비틀기',
    values: {
      c_spine2: { x: 30 },
      c_spine3: { x: 15 },
    },
  },
  {
    // 다리 앞으로: 차렷 기반 + 왼다리 전방 킥
    label: '다리 앞으로',
    values: {
      l_clavicle: { x: -15, y: -5, z: 5 },
      r_clavicle: { x: -15, y: -5, z: 5 },
      l_uparm: { x: 50, y: -30, z: -20 },
      r_uparm: { x: 50, y: -30, z: -20 },
      l_lowarm: { x: -30 },
      r_lowarm: { x: -30 },
      l_upleg: { z: -60 },
      l_lowleg: { z: 45 },
    },
  },
  {
    // 보통 인사: 차렷 기반 + 허리 ~45° 숙임
    label: '보통 인사',
    values: {
      l_clavicle: { x: -15, y: -5, z: 5 },
      r_clavicle: { x: -15, y: -5, z: 5 },
      l_uparm: { x: 50, y: -30, z: -20 },
      r_uparm: { x: 50, y: -30, z: -20 },
      l_lowarm: { x: -30 },
      r_lowarm: { x: -30 },
      c_spine0: { z: 10 },
      c_spine1: { z: 12 },
      c_spine2: { z: 12 },
      c_spine3: { z: 8 },
      c_neck: { z: 3 },
    },
  },
  {
    // 정중한 인사: 차렷 기반 + 허리 ~60° 숙임
    label: '정중 인사',
    values: {
      l_clavicle: { x: -15, y: -5, z: 5 },
      r_clavicle: { x: -15, y: -5, z: 5 },
      l_uparm: { x: 50, y: -30, z: -20 },
      r_uparm: { x: 50, y: -30, z: -20 },
      l_lowarm: { x: -30 },
      r_lowarm: { x: -30 },
      c_spine0: { z: 14 },
      c_spine1: { z: 16 },
      c_spine2: { z: 16 },
      c_spine3: { z: 10 },
      c_neck: { z: 4 },
    },
  },
  {
    // 깊은 인사: 차렷 기반 + 허리 ~90° 숙임
    label: '깊은 인사',
    values: {
      l_clavicle: { x: -15, y: -5, z: 5 },
      r_clavicle: { x: -15, y: -5, z: 5 },
      l_uparm: { x: 50, y: -30, z: -20 },
      r_uparm: { x: 50, y: -30, z: -20 },
      l_lowarm: { x: -30 },
      r_lowarm: { x: -30 },
      c_spine0: { z: 20 },
      c_spine1: { z: 22 },
      c_spine2: { z: 22 },
      c_spine3: { z: 16 },
      c_neck: { z: 10 },
    },
  },
]
