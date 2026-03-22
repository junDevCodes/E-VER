/**
 * MHR bone axis mapping + human ROM constraints.
 *
 * ── 축 매핑 (uparm 기준 브라우저 검증 완료, 2026-03-23) ──
 *   X = 내외회전 (Internal/External Rotation)
 *   Y = 위아래   (Abduction/Adduction)
 *   Z = 앞뒤    (Flexion/Extension)
 *
 * ── 좌우 부호 규칙 ──
 *   팔 계열(uparm/lowarm/clavicle): L/R 동일 부호 동일 동작 확인됨
 *   다리 계열(upleg/lowleg): Z축 부호 반전 확인, X/Y축 L/R 통일 여부 미확인
 *
 * ── ROM 값 기준 ──
 *   모든 ROM 값은 해부학적 절대각이 아니라
 *   bind/rest pose 기준 상대 회전 제한값(local Euler delta)이다.
 *   AAOS 등 일반적 관절가동범위를 참고한 초기값이며,
 *   pose test 결과를 기준으로 보정한다.
 *
 * ── 한계 ──
 *   현재 1차 구현은 축별 독립 clamp(box limit) 방식이며,
 *   shoulder/hip는 향후 swing-twist 또는 cone limit으로 확장 가능하다.
 */

export interface AxisConfig {
  /** Display label for this axis */
  label: string
  /** [min, max] in degrees — bind pose 기준 상대 회전 제한값 */
  range: [number, number]
}

export interface BoneConfig {
  /** Human-readable name */
  label: string
  x: AxisConfig
  y: AxisConfig
  z: AxisConfig
}

// ─── Per-bone configs ────────────────────────────────────────────────

export const BONE_CONFIGS: Record<string, BoneConfig> = {

  // ── Spine (4분절, 차등 제한: 하부 작게 → 상부 크게) ──────────
  c_spine0: {
    label: 'Spine 0 (Pelvis)',
    x: { label: 'Twist', range: [-10, 10] },
    y: { label: 'Side bend', range: [-8, 8] },
    z: { label: 'Bend fwd/back', range: [-10, 10] },
  },
  c_spine1: {
    label: 'Spine 1 (Lower)',
    x: { label: 'Twist', range: [-12, 12] },
    y: { label: 'Side bend', range: [-10, 10] },
    z: { label: 'Bend fwd/back', range: [-15, 15] },
  },
  c_spine2: {
    label: 'Spine 2 (Mid)',
    x: { label: 'Twist', range: [-20, 20] },
    y: { label: 'Side bend', range: [-15, 15] },
    z: { label: 'Bend fwd/back', range: [-25, 25] },
  },
  c_spine3: {
    label: 'Spine 3 (Upper)',
    x: { label: 'Twist', range: [-18, 18] },
    y: { label: 'Side bend', range: [-12, 12] },
    z: { label: 'Bend fwd/back', range: [-20, 20] },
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

  // ── L Arm (검증 완료: L/R 동일 부호 동일 동작) ──────────────
  l_clavicle: {
    label: 'L Shoulder (Clavicle)',
    x: { label: 'Rotate', range: [-20, 20] },
    y: { label: 'Shrug up/down', range: [-10, 15] },
    z: { label: 'Protract/Retract', range: [-15, 15] },
  },
  // uparm: X=내외회전, Y=외전/내전, Z=굴곡/신전 (검증 완료)
  l_uparm: {
    label: 'L Upper Arm',
    x: { label: 'Rotate in/out', range: [-90, 90] },
    y: { label: 'Abduct/Adduct', range: [-30, 160] },
    z: { label: 'Flex/Extend', range: [-60, 170] },
  },
  // lowarm: Z=팔꿈치 굴곡(힌지), X=회내/회외. 부호 방향 검증 예정.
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

  // ── R Arm (L과 동일 범위 — 검증 완료) ─────────────────────────
  r_clavicle: {
    label: 'R Shoulder (Clavicle)',
    x: { label: 'Rotate', range: [-20, 20] },
    y: { label: 'Shrug up/down', range: [-10, 15] },
    z: { label: 'Protract/Retract', range: [-15, 15] },
  },
  r_uparm: {
    label: 'R Upper Arm',
    x: { label: 'Rotate in/out', range: [-90, 90] },
    y: { label: 'Abduct/Adduct', range: [-30, 160] },
    z: { label: 'Flex/Extend', range: [-60, 170] },
  },
  r_lowarm: {
    label: 'R Forearm',
    x: { label: 'Pronation/Supination', range: [-90, 90] },
    y: { label: 'Twist', range: [-10, 10] },
    z: { label: 'Bend elbow', range: [-10, 145] },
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
    y: { label: 'Radial/Ulnar', range: [-25, 40] },
    z: { label: 'Flex/Extend', range: [-70, 70] },
  },

  // ── L Leg (Z축 부호 반전 확인, X/Y L/R 통일 여부 미확인 — 초기값) ──
  l_upleg: {
    label: 'L Thigh',
    x: { label: 'Rotate in/out', range: [-45, 45] },
    y: { label: 'Abduct/Adduct', range: [-45, 45] },
    z: { label: 'Flex/Extend', range: [-125, 30] },
  },
  l_lowleg: {
    label: 'L Shin',
    x: { label: 'Rotate', range: [-5, 5] },
    y: { label: 'Twist', range: [-5, 5] },
    z: { label: 'Bend knee', range: [0, 145] },
  },
  l_foot: {
    label: 'L Foot',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Inversion/Eversion', range: [-30, 20] },
    z: { label: 'Dorsiflex/Plantarflex', range: [-50, 30] },
  },

  // ── R Leg (L/R 부호 통일 여부 미확인 — L과 동일 초기값, 추가 검증 필요) ──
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
    z: { label: 'Bend knee', range: [0, 145] },
  },
  r_foot: {
    label: 'R Foot',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Inversion/Eversion', range: [-30, 20] },
    z: { label: 'Dorsiflex/Plantarflex', range: [-50, 30] },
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
    // A-Pose: 차렷~T-Pose 40% 보간 (팔 ~30° 벌림)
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
