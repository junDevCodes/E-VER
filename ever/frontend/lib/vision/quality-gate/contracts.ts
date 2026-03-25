import {
  BACKLIGHT_STALE_THRESHOLD_MS,
  CONSECUTIVE_REJECT_LIMIT,
  GATE_TICK_INTERVAL_MS,
  HARD_REJECT_CONFIDENCE_SCORE,
  LUMA_RATIO_NORMAL,
  LUMA_RATIO_SEVERE,
  QUALITY_GATE_ACTION_TYPES,
  QUALITY_GATE_CHECK_PRIORITY,
  QUALITY_GATE_GRADE_ORDER,
  QUALITY_GATE_GRADES,
  QUALITY_GATE_HARD_REJECT_CODES,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  QUALITY_GATE_STATES,
  STABLE_PASS_THRESHOLD,
  STALE_VERDICT_THRESHOLD_MS,
  VISIBILITY_NORMAL_THRESHOLD,
  VISIBILITY_SEVERE_THRESHOLD,
  VERTICAL_COVERAGE_MAX_PASS,
  VERTICAL_COVERAGE_MAX_REJECT,
  VERTICAL_COVERAGE_MIN_PASS,
  VERTICAL_COVERAGE_MIN_REJECT,
  HORIZONTAL_CENTER_MAX_REJECT,
  HORIZONTAL_CENTER_MAX_WARN,
  HORIZONTAL_CENTER_MIN_REJECT,
  HORIZONTAL_CENTER_MIN_WARN,
} from './constants'

import type {
  QualityGateGrade,
  QualityGateState,
  QualityGateRecommendedAction,
  QualityGateActionType,
} from './constants'

// ─── Shared landmark type ───────────────────────────────────────────

export interface Landmark {
  x: number
  y: number
  z?: number
  visibility?: number
  presence?: number
}

export interface SegmentationMaskDataLike {
  data?: Uint8Array | Float32Array | number[] | null
  width?: number
  height?: number
}

export type SegmentationMaskLike =
  | SegmentationMaskDataLike
  | Uint8Array
  | Float32Array
  | number[]

// ─── Check result interfaces ────────────────────────────────────────

export interface ResolutionCheckResult {
  evaluated: boolean
  passed: boolean
  grade: QualityGateGrade
  gradeCap: QualityGateGrade
  reason: string
  recommendedAction: QualityGateRecommendedAction
}

export interface OcclusionCheckResult {
  evaluated: boolean
  passed: boolean
  severity: 'none' | 'partial' | 'severe'
  visibleCoreCount: number
  requiredCoreCount: number
  coreVisibilities?: number[]
  recommendedGrade: QualityGateGrade
  reason?: string
  recommendedAction?: QualityGateRecommendedAction
}

export interface BacklightCheckResult {
  evaluated: boolean
  passed: boolean
  severity: 'none' | 'weak' | 'strong'
  lumaRatio: number
  foregroundLuma?: number
  backgroundLuma?: number
  maskFresh: boolean
  dataSource: 'segmentation' | 'landmark_fallback'
  recommendedGrade: QualityGateGrade
}

export interface FramingCheckResult {
  evaluated: boolean
  passed: boolean
  reason: string
  verticalCoverage?: number
  horizontalCenter?: number
  boundingBox: { minX: number; maxX: number; minY: number; maxY: number } | null
  outOfBoundsCount?: number
  recommendedGrade: QualityGateGrade
  recommendedAction?: QualityGateRecommendedAction
}

export interface MultiPersonCheckResult {
  evaluated: boolean
  passed: boolean
  detectedCount: number
  method: string
  pauseSuggested: boolean
  recommendedGrade?: QualityGateGrade
  reason?: string | null
  recommendedAction?: QualityGateRecommendedAction
}

export interface QualityGateChecks {
  resolution: ResolutionCheckResult
  occlusion: OcclusionCheckResult
  backlight: BacklightCheckResult
  framing: FramingCheckResult
  multiPerson: MultiPersonCheckResult
}

// ─── Input / Verdict / State interfaces ─────────────────────────────

export interface QualityGateInput {
  rawLandmarks: Landmark[] | null
  filteredLandmarks: Landmark[] | null
  segmentationMask: SegmentationMaskLike | null
  maskTimestampMs: number | null
  segmentationMaskWidth: number | null
  segmentationMaskHeight: number | null
  videoElement: HTMLVideoElement | object | null
  videoWidth: number | null
  videoHeight: number | null
  gradeCap: QualityGateGrade
  frameTimestampMs: number
  frameAgeMs: number | null
}

export interface QualityGateInputInit
  extends Partial<Omit<QualityGateInput, 'gradeCap'>> {
  gradeCap?: QualityGateGrade | string | null
}

export interface QualityGateVerdict {
  passed: boolean
  grade: QualityGateGrade
  gradeCap: QualityGateGrade
  gateState: QualityGateState
  rejectReasons: string[]
  warnings: string[]
  recommendedAction: QualityGateRecommendedAction
  checks: QualityGateChecks
  confidence: number
  stablePassCount: number
  consecutiveRejectCount: number
  userInputRecommended: boolean
  timestampMs: number
}

export interface QualityGateStateData {
  gateState: QualityGateState
  stablePassCount: number
  consecutiveRejectCount: number
  userInputRecommended: boolean
  recommendedAction: QualityGateRecommendedAction
  lastVerdictMs: number | null
  lastTickMs: number | null
  lastVerdict: QualityGateVerdict | null
}

export type PartialQualityGateChecks = {
  [K in keyof QualityGateChecks]?: Partial<QualityGateChecks[K]> | null
}

export interface QualityGateVerdictInput
  extends Partial<Omit<QualityGateVerdict, 'checks'>> {
  checks?: PartialQualityGateChecks | null
}

export interface QualityGateStateInput
  extends Partial<Omit<QualityGateStateData, 'lastVerdict'>> {
  lastVerdict?: QualityGateVerdictInput | null
}

export interface QualityGateReducerActionInput {
  type?: QualityGateReducerAction['type']
  verdict?: QualityGateVerdictInput | null
  timestampMs?: number | null
}

export type QualityGateReducerAction =
  | { type: typeof QUALITY_GATE_ACTION_TYPES.VERDICT; verdict: QualityGateVerdict }
  | { type: typeof QUALITY_GATE_ACTION_TYPES.TICK; timestampMs: number }
  | { type: typeof QUALITY_GATE_ACTION_TYPES.PAUSE }
  | { type: typeof QUALITY_GATE_ACTION_TYPES.RESUME }

// ─── Internal constants ─────────────────────────────────────────────

const REQUIRED_CORE_LANDMARK_COUNT = 8

const VALID_GRADE_SET = new Set<string>(Object.values(QUALITY_GATE_GRADES))
const VALID_STATE_SET = new Set<string>(Object.values(QUALITY_GATE_STATES))
const VALID_RECOMMENDED_ACTION_SET = new Set<string>(Object.values(QUALITY_GATE_RECOMMENDED_ACTIONS))

// ─── Normalize helpers ──────────────────────────────────────────────

function normalizeArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function normalizeStringArray(value: unknown): string[] {
  const entries = normalizeArray(value).filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
  return [...new Set(entries)]
}

function normalizeNumber(value: unknown, fallback: number | null = null): number | null {
  return Number.isFinite(value) ? (value as number) : fallback
}

function normalizeNonNegativeNumber(value: unknown, fallback: number | null = null): number | null {
  const parsed = normalizeNumber(value, fallback)
  return Number.isFinite(parsed) && (parsed as number) >= 0 ? parsed : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number = 0): number {
  const parsed = normalizeNumber(value, fallback)
  if (!Number.isFinite(parsed) || (parsed as number) < 0) {
    return fallback
  }

  return Math.floor(parsed as number)
}

function clampConfidence(value: unknown, fallback: number): number {
  const parsed = normalizeNumber(value, fallback)
  if (!Number.isFinite(parsed)) {
    return fallback
  }

  return Math.min(1, Math.max(0, parsed as number))
}

function normalizeRecommendedAction(
  value: unknown,
  fallback: QualityGateRecommendedAction = QUALITY_GATE_RECOMMENDED_ACTIONS.none,
): QualityGateRecommendedAction {
  return VALID_RECOMMENDED_ACTION_SET.has(value as string) ? (value as QualityGateRecommendedAction) : fallback
}

export function normalizeQualityGateGrade(
  value: unknown,
  fallback: QualityGateGrade = QUALITY_GATE_GRADES.reject,
): QualityGateGrade {
  return VALID_GRADE_SET.has(value as string) ? (value as QualityGateGrade) : fallback
}

export function normalizeQualityGateState(
  value: unknown,
  fallback: QualityGateState = QUALITY_GATE_STATES.pending,
): QualityGateState {
  return VALID_STATE_SET.has(value as string) ? (value as QualityGateState) : fallback
}

export function pickLowerQualityGrade(left: unknown, right: unknown): QualityGateGrade {
  const normalizedLeft = normalizeQualityGateGrade(left)
  const normalizedRight = normalizeQualityGateGrade(right)

  return QUALITY_GATE_GRADE_ORDER[normalizedLeft] <= QUALITY_GATE_GRADE_ORDER[normalizedRight]
    ? normalizedLeft
    : normalizedRight
}

// ─── Contract metadata ──────────────────────────────────────────────

export const QUALITY_GATE_INPUT_FIELDS = [
  'rawLandmarks',
  'filteredLandmarks',
  'segmentationMask',
  'maskTimestampMs',
  'segmentationMaskWidth',
  'segmentationMaskHeight',
  'videoElement',
  'videoWidth',
  'videoHeight',
  'gradeCap',
  'frameTimestampMs',
  'frameAgeMs',
] as const

export const QUALITY_GATE_INPUT_USAGE_RULES = {
  occlusionSource: 'use rawLandmarks visibility/presence as source of truth',
  geometrySource: 'use filteredLandmarks for framing and geometric checks',
  maskFallback: 'if segmentation mask is stale or missing, check must fallback or return not_evaluated',
} as const

export const QUALITY_GATE_CHECK_EVALUATED_RULES = {
  resolution: 'always_true',
  occlusion: 'always_true',
  backlight: 'always_true_with_landmark_fallback',
  framing: 'always_true',
  multiPerson: 'false_when_mask_missing_or_stale',
} as const

export const QUALITY_GATE_VERDICT_RULES = {
  checkPriority: QUALITY_GATE_CHECK_PRIORITY,
  gradeLattice: 'standard > estimate > reject',
  warningFloorGrade: QUALITY_GATE_GRADES.estimate,
  hardRejectGrade: QUALITY_GATE_GRADES.reject,
} as const

export const QUALITY_GATE_COUNTER_RULES = {
  stablePassCount: {
    threshold: STABLE_PASS_THRESHOLD,
    resetWhenRejectVerdict: true,
    resetWhenStateBecomesStale: true,
    resetWhenStateBecomesPaused: true,
    keepWhenPassedWithWarnings: true,
  },
  consecutiveRejectCount: {
    tickIntervalMs: GATE_TICK_INTERVAL_MS,
    increaseOnTickWhenRejectMajority: true,
    resetOnTickWhenPassMajority: true,
    resetWhenStateBecomesStale: true,
    resetWhenStateBecomesPaused: true,
    recommendationLimit: CONSECUTIVE_REJECT_LIMIT,
  },
  staleVerdict: {
    thresholdMs: STALE_VERDICT_THRESHOLD_MS,
    sourceField: 'lastVerdictMs',
  },
} as const

export interface StateTransitionEntry {
  action: string
  from: string
  to: string
  condition: string
}

export const QUALITY_GATE_STATE_TRANSITION_TABLE: readonly StateTransitionEntry[] = [
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.pending,
    to: QUALITY_GATE_STATES.pass,
    condition: `stablePassCount >= ${STABLE_PASS_THRESHOLD} && verdict.passed=true && warnings.length=0`,
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.pending,
    to: QUALITY_GATE_STATES.warn,
    condition: `stablePassCount >= ${STABLE_PASS_THRESHOLD} && verdict.passed=true && warnings.length>0`,
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.pending,
    to: QUALITY_GATE_STATES.reject,
    condition: 'verdict.passed=false',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.pass,
    to: QUALITY_GATE_STATES.warn,
    condition: 'verdict.passed=true && warnings.length>0',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.pass,
    to: QUALITY_GATE_STATES.reject,
    condition: 'verdict.passed=false',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.warn,
    to: QUALITY_GATE_STATES.pass,
    condition: `stablePassCount >= ${STABLE_PASS_THRESHOLD} && warnings resolved`,
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.warn,
    to: QUALITY_GATE_STATES.reject,
    condition: 'verdict.passed=false',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.reject,
    to: QUALITY_GATE_STATES.reject,
    condition: 'verdict.passed=false (state unchanged)',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.reject,
    to: QUALITY_GATE_STATES.pending,
    condition: 'verdict.passed=true (stable pass count restarts)',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.VERDICT,
    from: QUALITY_GATE_STATES.stale,
    to: QUALITY_GATE_STATES.pending,
    condition: 'new verdict received',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.TICK,
    from: `${QUALITY_GATE_STATES.pass}|${QUALITY_GATE_STATES.warn}|${QUALITY_GATE_STATES.reject}`,
    to: QUALITY_GATE_STATES.stale,
    condition: `timestampMs - lastVerdictMs > ${STALE_VERDICT_THRESHOLD_MS}`,
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.TICK,
    from: QUALITY_GATE_STATES.reject,
    to: QUALITY_GATE_STATES.reject,
    condition: 'not stale && previous 1s reject majority',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.TICK,
    from: `${QUALITY_GATE_STATES.pass}|${QUALITY_GATE_STATES.warn}|${QUALITY_GATE_STATES.pending}`,
    to: 'unchanged',
    condition: 'not stale && reject count reset to 0',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.PAUSE,
    from: 'any',
    to: QUALITY_GATE_STATES.paused,
    condition: 'loop paused',
  },
  {
    action: QUALITY_GATE_ACTION_TYPES.RESUME,
    from: QUALITY_GATE_STATES.paused,
    to: QUALITY_GATE_STATES.pending,
    condition: 'loop resumed',
  },
] as const

export const QUALITY_GATE_BOUNDARY_FIXTURE_MATRIX = {
  visibility: [VISIBILITY_SEVERE_THRESHOLD, VISIBILITY_NORMAL_THRESHOLD],
  lumaRatio: [LUMA_RATIO_SEVERE, LUMA_RATIO_NORMAL],
  verticalCoverage: [
    VERTICAL_COVERAGE_MIN_REJECT,
    VERTICAL_COVERAGE_MIN_PASS,
    VERTICAL_COVERAGE_MAX_PASS,
    VERTICAL_COVERAGE_MAX_REJECT,
  ],
  horizontalCenter: [
    HORIZONTAL_CENTER_MIN_REJECT,
    HORIZONTAL_CENTER_MIN_WARN,
    HORIZONTAL_CENTER_MAX_WARN,
    HORIZONTAL_CENTER_MAX_REJECT,
  ],
  maskStaleThresholdMs: BACKLIGHT_STALE_THRESHOLD_MS,
} as const

// ─── Factory functions ──────────────────────────────────────────────

export function createQualityGateInput(input: QualityGateInputInit = {}): QualityGateInput {
  return {
    rawLandmarks: input.rawLandmarks ?? null,
    filteredLandmarks: input.filteredLandmarks ?? null,
    segmentationMask: input.segmentationMask ?? null,
    maskTimestampMs: normalizeNonNegativeNumber(input.maskTimestampMs),
    segmentationMaskWidth: normalizeNonNegativeNumber(input.segmentationMaskWidth),
    segmentationMaskHeight: normalizeNonNegativeNumber(input.segmentationMaskHeight),
    videoElement: input.videoElement ?? null,
    videoWidth: normalizeNonNegativeNumber(input.videoWidth),
    videoHeight: normalizeNonNegativeNumber(input.videoHeight),
    gradeCap: normalizeQualityGateGrade(input.gradeCap),
    frameTimestampMs: normalizeNonNegativeNumber(input.frameTimestampMs, Date.now()) as number,
    frameAgeMs: normalizeNonNegativeNumber(input.frameAgeMs),
  }
}

export function createDefaultQualityGateChecks(
  options: { gradeCap?: unknown } = {},
): QualityGateChecks {
  const gradeCap = normalizeQualityGateGrade(options.gradeCap)

  return {
    resolution: {
      evaluated: true,
      passed: gradeCap !== QUALITY_GATE_GRADES.reject,
      grade: gradeCap,
      gradeCap,
      reason: 'ok',
      recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    },
    occlusion: {
      evaluated: true,
      passed: true,
      severity: 'none',
      visibleCoreCount: REQUIRED_CORE_LANDMARK_COUNT,
      requiredCoreCount: REQUIRED_CORE_LANDMARK_COUNT,
      recommendedGrade: gradeCap,
    },
    backlight: {
      evaluated: true,
      passed: true,
      severity: 'none',
      lumaRatio: LUMA_RATIO_NORMAL,
      maskFresh: false,
      dataSource: 'landmark_fallback',
      recommendedGrade: gradeCap,
    },
    framing: {
      evaluated: true,
      passed: true,
      reason: 'ok',
      boundingBox: null,
      recommendedGrade: gradeCap,
    },
    multiPerson: {
      evaluated: false,
      passed: true,
      detectedCount: 0,
      method: 'skipped_no_mask',
      pauseSuggested: false,
    },
  }
}

function mergeQualityGateChecks(defaultChecks: QualityGateChecks, partialChecks?: PartialQualityGateChecks | null): QualityGateChecks {
  if (!partialChecks) {
    return defaultChecks
  }

  return {
    resolution: {
      ...defaultChecks.resolution,
      ...(partialChecks.resolution || {}),
    },
    occlusion: {
      ...defaultChecks.occlusion,
      ...(partialChecks.occlusion || {}),
    },
    backlight: {
      ...defaultChecks.backlight,
      ...(partialChecks.backlight || {}),
    },
    framing: {
      ...defaultChecks.framing,
      ...(partialChecks.framing || {}),
    },
    multiPerson: {
      ...defaultChecks.multiPerson,
      ...(partialChecks.multiPerson || {}),
    },
  }
}

export function createQualityGateVerdict(partial: QualityGateVerdictInput = {}): QualityGateVerdict {
  const gradeCap = normalizeQualityGateGrade(partial.gradeCap)
  const rejectReasons = normalizeStringArray(partial.rejectReasons)
  const warnings = normalizeStringArray(partial.warnings)
  const hasHardReject = rejectReasons.some((reason) => QUALITY_GATE_HARD_REJECT_CODES.includes(reason))

  const stablePassCount = normalizeNonNegativeInteger(partial.stablePassCount, 0)
  const consecutiveRejectCount = normalizeNonNegativeInteger(partial.consecutiveRejectCount, 0)

  const userInputRecommended =
    typeof partial.userInputRecommended === 'boolean'
      ? partial.userInputRecommended
      : consecutiveRejectCount >= CONSECUTIVE_REJECT_LIMIT

  const defaultAction = userInputRecommended
    ? QUALITY_GATE_RECOMMENDED_ACTIONS.promptUserInput
    : QUALITY_GATE_RECOMMENDED_ACTIONS.none

  const passed = typeof partial.passed === 'boolean' ? partial.passed : rejectReasons.length === 0
  const fallbackGrade = passed ? gradeCap : QUALITY_GATE_GRADES.reject

  return {
    passed,
    grade: normalizeQualityGateGrade(partial.grade, fallbackGrade),
    gradeCap,
    gateState: normalizeQualityGateState(partial.gateState),
    rejectReasons,
    warnings,
    recommendedAction: normalizeRecommendedAction(partial.recommendedAction, defaultAction),
    checks: mergeQualityGateChecks(
      createDefaultQualityGateChecks({ gradeCap }),
      partial.checks,
    ),
    confidence: clampConfidence(
      partial.confidence,
      hasHardReject ? HARD_REJECT_CONFIDENCE_SCORE : 1,
    ),
    stablePassCount,
    consecutiveRejectCount,
    userInputRecommended,
    timestampMs: normalizeNonNegativeNumber(partial.timestampMs, Date.now()) as number,
  }
}

export function createQualityGateState(partial: QualityGateStateInput = {}): QualityGateStateData {
  const stablePassCount = normalizeNonNegativeInteger(partial.stablePassCount, 0)
  const consecutiveRejectCount = normalizeNonNegativeInteger(partial.consecutiveRejectCount, 0)
  const userInputRecommended =
    typeof partial.userInputRecommended === 'boolean'
      ? partial.userInputRecommended
      : consecutiveRejectCount >= CONSECUTIVE_REJECT_LIMIT

  return {
    gateState: normalizeQualityGateState(partial.gateState),
    stablePassCount,
    consecutiveRejectCount,
    userInputRecommended,
    recommendedAction: normalizeRecommendedAction(
      partial.recommendedAction,
      userInputRecommended
        ? QUALITY_GATE_RECOMMENDED_ACTIONS.promptUserInput
        : QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    ),
    lastVerdictMs: normalizeNonNegativeNumber(partial.lastVerdictMs),
    lastTickMs: normalizeNonNegativeNumber(partial.lastTickMs),
    lastVerdict: partial.lastVerdict ? createQualityGateVerdict(partial.lastVerdict) : null,
  }
}

export function createQualityGateReducerAction(
  action: QualityGateReducerActionInput = {},
): QualityGateReducerAction {
  const type = action?.type

  switch (type) {
    case QUALITY_GATE_ACTION_TYPES.VERDICT:
      return {
        type,
        verdict: createQualityGateVerdict(action.verdict || {}),
      }
    case QUALITY_GATE_ACTION_TYPES.TICK:
      return {
        type,
        timestampMs: normalizeNonNegativeNumber(action.timestampMs, Date.now()) as number,
      }
    case QUALITY_GATE_ACTION_TYPES.PAUSE:
    case QUALITY_GATE_ACTION_TYPES.RESUME:
      return { type }
    default:
      throw new Error(`Unsupported QualityGate action type: ${String(type)}`)
  }
}
