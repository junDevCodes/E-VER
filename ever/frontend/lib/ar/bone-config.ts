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
 * ── ROM 산출 방식 ──
 *   1. 검증된 프리셋(차렷/T-Pose/인사 등)에서 실제 사용값 수집
 *   2. 50% 마진 추가 → "당연히 되는 동작"이 절대 막히지 않음
 *   3. 힌지 관절(팔꿈치/무릎)은 역꺾임 방지
 *   4. 모든 값은 bind pose 기준 상대 회전값 (해부학적 절대각 아님)
 *
 * ── 한계 ──
 *   현재 축별 독립 clamp(box limit). 복합 관절 동작(어깨 올림 시
 *   clavicle+uparm 연동)은 프리셋 단위로 처리.
 *   향후 swing-twist / cone limit 확장 가능.
 */

export interface AxisConfig {
  label: string
  /** [min, max] in degrees — bind pose 기준 상대 회전 제한값 */
  range: [number, number]
}

export interface BoneConfig {
  label: string
  x: AxisConfig
  y: AxisConfig
  z: AxisConfig
}

// ─── Per-bone configs ────────────────────────────────────────────────
// ROM 근거: 프리셋 실측값 + 50% 마진 + 역꺾임 방지
// 프리셋 미사용 축: 정상 동작 허용 범위로 설정

export const BONE_CONFIGS: Record<string, BoneConfig> = {

  // ── Spine (차등: 하부 작게 → 상부 크게) ──────────────────────
  // 비틀기 max X=30(spine2), 인사 max Z=22(spine2)
  c_spine0: {
    label: 'Spine 0 (Pelvis)',
    x: { label: 'Twist', range: [-25, 25] },
    y: { label: 'Side bend', range: [-20, 20] },
    z: { label: 'Bend fwd/back', range: [-15, 35] },
  },
  c_spine1: {
    label: 'Spine 1 (Lower)',
    x: { label: 'Twist', range: [-30, 30] },
    y: { label: 'Side bend', range: [-20, 20] },
    z: { label: 'Bend fwd/back', range: [-15, 37] },
  },
  c_spine2: {
    label: 'Spine 2 (Mid)',
    x: { label: 'Twist', range: [-45, 45] },
    y: { label: 'Side bend', range: [-25, 25] },
    z: { label: 'Bend fwd/back', range: [-15, 37] },
  },
  c_spine3: {
    label: 'Spine 3 (Upper)',
    x: { label: 'Twist', range: [-30, 30] },
    y: { label: 'Side bend', range: [-20, 20] },
    z: { label: 'Bend fwd/back', range: [-15, 31] },
  },

  // ── Neck / Head ────────────────────────────────────────────────
  // 프리셋 max: neck Z=10, 하지만 고개 돌리기/끄덕이기 여유 필요
  c_neck: {
    label: 'Neck',
    x: { label: 'Twist L/R', range: [-70, 70] },
    y: { label: 'Tilt L/R', range: [-35, 35] },
    z: { label: 'Nod fwd/back', range: [-40, 40] },
  },
  c_head: {
    label: 'Head',
    x: { label: 'Twist L/R', range: [-40, 40] },
    y: { label: 'Tilt L/R', range: [-25, 25] },
    z: { label: 'Nod fwd/back', range: [-30, 30] },
  },

  // ── L Arm (검증 완료: L/R 동일 부호) ──────────────────────────
  // clavicle: 차렷 max (-15,-5,5)
  l_clavicle: {
    label: 'L Shoulder (Clavicle)',
    x: { label: 'Rotate', range: [-30, 20] },
    y: { label: 'Shrug up/down', range: [-20, 20] },
    z: { label: 'Protract/Retract', range: [-15, 20] },
  },
  // uparm: 차렷(50,-30,-20) ~ T-Pose(0,45,0) ~ 양팔앞으로(30,-15,45)
  l_uparm: {
    label: 'L Upper Arm',
    x: { label: 'Rotate in/out', range: [-90, 90] },
    y: { label: 'Abduct/Adduct', range: [-45, 160] },
    z: { label: 'Flex/Extend', range: [-60, 170] },
  },
  // lowarm: 차렷(X=-30), 팔꿈치 굽힘(Z) 프리셋 미사용이나 당연히 필요
  // 힌지: Z 역꺾임 방지 (min=-10), 굽힘 최대 150°
  l_lowarm: {
    label: 'L Forearm',
    x: { label: 'Pronation/Supination', range: [-90, 90] },
    y: { label: 'Twist', range: [-15, 15] },
    z: { label: 'Bend elbow', range: [-10, 150] },
  },
  l_wrist_twist: {
    label: 'L Wrist Twist',
    x: { label: 'Rotate', range: [-45, 45] },
    y: { label: 'Rotate', range: [-45, 45] },
    z: { label: 'Rotate', range: [-45, 45] },
  },
  l_wrist: {
    label: 'L Wrist',
    x: { label: 'Rotate', range: [-15, 15] },
    y: { label: 'Radial/Ulnar', range: [-30, 45] },
    z: { label: 'Flex/Extend', range: [-80, 80] },
  },

  // ── R Arm (L과 동일 — 검증 완료) ──────────────────────────────
  r_clavicle: {
    label: 'R Shoulder (Clavicle)',
    x: { label: 'Rotate', range: [-30, 20] },
    y: { label: 'Shrug up/down', range: [-20, 20] },
    z: { label: 'Protract/Retract', range: [-15, 20] },
  },
  r_uparm: {
    label: 'R Upper Arm',
    x: { label: 'Rotate in/out', range: [-90, 90] },
    y: { label: 'Abduct/Adduct', range: [-45, 160] },
    z: { label: 'Flex/Extend', range: [-60, 170] },
  },
  r_lowarm: {
    label: 'R Forearm',
    x: { label: 'Pronation/Supination', range: [-90, 90] },
    y: { label: 'Twist', range: [-15, 15] },
    z: { label: 'Bend elbow', range: [-10, 150] },
  },
  r_wrist_twist: {
    label: 'R Wrist Twist',
    x: { label: 'Rotate', range: [-45, 45] },
    y: { label: 'Rotate', range: [-45, 45] },
    z: { label: 'Rotate', range: [-45, 45] },
  },
  r_wrist: {
    label: 'R Wrist',
    x: { label: 'Rotate', range: [-15, 15] },
    y: { label: 'Radial/Ulnar', range: [-30, 45] },
    z: { label: 'Flex/Extend', range: [-80, 80] },
  },

  // ── L Leg (Z부호 반전 확인, X/Y L/R 통일 미확인 — 초기값) ────
  // 다리앞으로: upleg Z=-60, lowleg Z=45
  l_upleg: {
    label: 'L Thigh',
    x: { label: 'Rotate in/out', range: [-60, 60] },
    y: { label: 'Abduct/Adduct', range: [-60, 60] },
    z: { label: 'Flex/Extend', range: [-150, 45] },
  },
  // 힌지: 역꺾임 방지 (min=-10)
  l_lowleg: {
    label: 'L Shin',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Twist', range: [-10, 10] },
    z: { label: 'Bend knee', range: [-10, 150] },
  },
  l_foot: {
    label: 'L Foot',
    x: { label: 'Rotate', range: [-15, 15] },
    y: { label: 'Inversion/Eversion', range: [-35, 30] },
    z: { label: 'Dorsiflex/Plantarflex', range: [-60, 45] },
  },

  // ── R Leg (L과 동일 초기값 — 추가 검증 필요) ─────────────────
  r_upleg: {
    label: 'R Thigh',
    x: { label: 'Rotate in/out', range: [-60, 60] },
    y: { label: 'Abduct/Adduct', range: [-60, 60] },
    z: { label: 'Flex/Extend', range: [-150, 45] },
  },
  r_lowleg: {
    label: 'R Shin',
    x: { label: 'Rotate', range: [-10, 10] },
    y: { label: 'Twist', range: [-10, 10] },
    z: { label: 'Bend knee', range: [-10, 150] },
  },
  r_foot: {
    label: 'R Foot',
    x: { label: 'Rotate', range: [-15, 15] },
    y: { label: 'Inversion/Eversion', range: [-35, 30] },
    z: { label: 'Dorsiflex/Plantarflex', range: [-60, 45] },
  },
}

// ─── Preset poses ────────────────────────────────────────────────────

export interface PosePreset {
  label: string
  values: Record<string, Partial<Record<'x' | 'y' | 'z', number>>>
}

/**
 * Anchor poses (verified by browser testing):
 *   차렷: clavicle(-15,-5,5) uparm(50,-30,-20) lowarm(-30)
 *   T-Pose: uparm(0,45,0)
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
