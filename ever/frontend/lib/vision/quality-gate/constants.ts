export const QUALITY_GATE_GRADES = {
  premium: 'premium',
  standard: 'standard',
  estimate: 'estimate',
  reject: 'reject',
} as const

export type QualityGateGrade = (typeof QUALITY_GATE_GRADES)[keyof typeof QUALITY_GATE_GRADES]

export const QUALITY_GATE_GRADE_ORDER = {
  [QUALITY_GATE_GRADES.premium]: 3,
  [QUALITY_GATE_GRADES.standard]: 2,
  [QUALITY_GATE_GRADES.estimate]: 1,
  [QUALITY_GATE_GRADES.reject]: 0,
} as const

export const QUALITY_GATE_GRADE_LATTICE = [
  QUALITY_GATE_GRADES.premium,
  QUALITY_GATE_GRADES.standard,
  QUALITY_GATE_GRADES.estimate,
  QUALITY_GATE_GRADES.reject,
] as const

export const QUALITY_GATE_STATES = {
  pending: 'pending',
  pass: 'pass',
  warn: 'warn',
  reject: 'reject',
  stale: 'stale',
  paused: 'paused',
} as const

export type QualityGateState = (typeof QUALITY_GATE_STATES)[keyof typeof QUALITY_GATE_STATES]

export const QUALITY_GATE_STATE_PRIORITY = {
  [QUALITY_GATE_STATES.paused]: 6,
  [QUALITY_GATE_STATES.reject]: 5,
  [QUALITY_GATE_STATES.stale]: 4,
  [QUALITY_GATE_STATES.warn]: 3,
  [QUALITY_GATE_STATES.pass]: 2,
  [QUALITY_GATE_STATES.pending]: 1,
} as const

export const QUALITY_GATE_RECOMMENDED_ACTIONS = {
  none: 'none',
  adjustLighting: 'adjust_lighting',
  recenterBody: 'recenter_body',
  singlePersonOnly: 'single_person_only',
  promptUserInput: 'prompt_user_input',
  pauseMeasurement: 'pause_measurement',
} as const

export type QualityGateRecommendedAction =
  (typeof QUALITY_GATE_RECOMMENDED_ACTIONS)[keyof typeof QUALITY_GATE_RECOMMENDED_ACTIONS]

export const QUALITY_GATE_ACTION_TYPES = {
  VERDICT: 'VERDICT',
  TICK: 'TICK',
  PAUSE: 'PAUSE',
  RESUME: 'RESUME',
} as const

export type QualityGateActionType =
  (typeof QUALITY_GATE_ACTION_TYPES)[keyof typeof QUALITY_GATE_ACTION_TYPES]

export const RESOLUTION_REJECT = 'RESOLUTION_REJECT'
export const SEVERE_OCCLUSION = 'SEVERE_OCCLUSION'
export const STRONG_BACKLIGHT = 'STRONG_BACKLIGHT'
export const OUT_OF_FRAME = 'OUT_OF_FRAME'
export const MULTI_PERSON_DETECTED = 'MULTI_PERSON_DETECTED'

export const PARTIAL_OCCLUSION = 'PARTIAL_OCCLUSION'
export const WEAK_BACKLIGHT = 'WEAK_BACKLIGHT'
export const FRAMING_SUBOPTIMAL = 'FRAMING_SUBOPTIMAL'

export const QUALITY_GATE_REJECT_CODES = {
  RESOLUTION_REJECT,
  SEVERE_OCCLUSION,
  STRONG_BACKLIGHT,
  OUT_OF_FRAME,
  MULTI_PERSON_DETECTED,
} as const

export const QUALITY_GATE_WARNING_CODES = {
  PARTIAL_OCCLUSION,
  WEAK_BACKLIGHT,
  FRAMING_SUBOPTIMAL,
} as const

export const QUALITY_GATE_HARD_REJECT_CODES: readonly string[] = [
  RESOLUTION_REJECT,
  SEVERE_OCCLUSION,
  STRONG_BACKLIGHT,
  OUT_OF_FRAME,
  MULTI_PERSON_DETECTED,
] as const

export const QUALITY_GATE_WARNING_LIST = [
  PARTIAL_OCCLUSION,
  WEAK_BACKLIGHT,
  FRAMING_SUBOPTIMAL,
] as const

export const CONFIDENCE_PENALTY_PARTIAL_OCCLUSION = 0.15
export const CONFIDENCE_PENALTY_WEAK_BACKLIGHT = 0.1
export const CONFIDENCE_PENALTY_FRAMING_SUBOPTIMAL = 0.1
export const HARD_REJECT_CONFIDENCE_SCORE = 0

export const QUALITY_GATE_CONFIDENCE_PENALTY_TABLE: Readonly<Record<string, number>> = {
  [PARTIAL_OCCLUSION]: CONFIDENCE_PENALTY_PARTIAL_OCCLUSION,
  [WEAK_BACKLIGHT]: CONFIDENCE_PENALTY_WEAK_BACKLIGHT,
  [FRAMING_SUBOPTIMAL]: CONFIDENCE_PENALTY_FRAMING_SUBOPTIMAL,
} as const

export const BACKLIGHT_STALE_THRESHOLD_MS = 500
export const MULTI_PERSON_MIN_AREA_RATIO = 0.05
export const STABLE_PASS_THRESHOLD = 10
export const CONSECUTIVE_REJECT_LIMIT = 3

export const EXPENSIVE_CHECK_INTERVAL_MS = 1000
export const GATE_LOG_INTERVAL_MS = 1000
export const GATE_TICK_INTERVAL_MS = 1000
export const STALE_VERDICT_THRESHOLD_MS = 1000

export const VISIBILITY_NORMAL_THRESHOLD = 0.5
export const VISIBILITY_SEVERE_THRESHOLD = 0.3
export const SEVERE_OCCLUSION_MIN_COUNT = 4

export const LUMA_RATIO_NORMAL = 0.6
export const LUMA_RATIO_SEVERE = 0.4

export const VERTICAL_COVERAGE_MIN_REJECT = 0.4
export const VERTICAL_COVERAGE_MIN_PASS = 0.6
export const VERTICAL_COVERAGE_MAX_PASS = 0.95
export const VERTICAL_COVERAGE_MAX_REJECT = 0.98

export const HORIZONTAL_CENTER_MIN_REJECT = 0.2
export const HORIZONTAL_CENTER_MIN_WARN = 0.3
export const HORIZONTAL_CENTER_MAX_WARN = 0.7
export const HORIZONTAL_CENTER_MAX_REJECT = 0.8

export const QUALITY_GATE_CHECK_PRIORITY = [
  'resolution',
  'occlusion',
  'backlight',
  'framing',
  'multiPerson',
] as const

export type QualityGateCheckName = (typeof QUALITY_GATE_CHECK_PRIORITY)[number]

export const QUALITY_GATE_WARNING_DOWNGRADE_TABLE: Readonly<Record<string, QualityGateGrade>> = {
  [PARTIAL_OCCLUSION]: QUALITY_GATE_GRADES.estimate,
  [WEAK_BACKLIGHT]: QUALITY_GATE_GRADES.estimate,
  [FRAMING_SUBOPTIMAL]: QUALITY_GATE_GRADES.estimate,
} as const

export const QUALITY_GATE_HARD_REJECT_GRADE: QualityGateGrade = QUALITY_GATE_GRADES.reject
export const QUALITY_GATE_WARNING_FLOOR_GRADE: QualityGateGrade = QUALITY_GATE_GRADES.estimate
