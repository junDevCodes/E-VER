import { CAMERA_SESSION_STATE } from '../../lib/vision/camera'
import { POSE_LITE_FILTER_DEFAULTS, POSE_LITE_PHASES } from '../../lib/vision/pose-lite-session'
import type { FilterCoordinate } from '../../lib/vision/pose-lite-session'

export interface LandmarkFilterTarget {
  readonly enabled: boolean
  readonly coordinates: readonly FilterCoordinate[]
}

export interface LandmarkFilterTargets {
  readonly normalized: LandmarkFilterTarget
  readonly world: LandmarkFilterTarget
}

export interface LandmarkFilterConfig {
  readonly enabled: boolean
  readonly minCutoff: number
  readonly beta: number
  readonly dCutoff: number
  readonly targets: LandmarkFilterTargets
}

export interface TrackingProfile {
  readonly id: string
  readonly shortLabel: string
  readonly label: string
  readonly description: string
  readonly overlayLandmarkSource: 'raw' | 'filtered'
  readonly landmarkFilter: LandmarkFilterConfig
  readonly defaultTaskId: string
}

export const CAMERA_LABELS: Readonly<Record<string, string>> = Object.freeze({
  [CAMERA_SESSION_STATE.IDLE]: '대기',
  [CAMERA_SESSION_STATE.REQUESTING]: '권한 요청',
  [CAMERA_SESSION_STATE.READY]: '프리뷰 준비',
  [CAMERA_SESSION_STATE.FAILED]: '실패',
  [CAMERA_SESSION_STATE.STOPPED]: '중지',
})

export const POSE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  [POSE_LITE_PHASES.idle]: '대기',
  [POSE_LITE_PHASES.loadingFileset]: 'WASM 로드',
  [POSE_LITE_PHASES.creatingLandmarker]: 'Pose Lite 생성',
  [POSE_LITE_PHASES.ready]: '준비 완료',
  [POSE_LITE_PHASES.warmingUp]: 'Warm-up',
  [POSE_LITE_PHASES.running]: '연속 추론 중',
  [POSE_LITE_PHASES.failed]: '실패',
  [POSE_LITE_PHASES.stopped]: '중지',
})

export const POSE_OVERLAY_EVENTS = Object.freeze({
  toggled: 'POSE_OVERLAY_TOGGLED',
  frameRendered: 'POSE_OVERLAY_FRAME_RENDERED',
  cleared: 'POSE_OVERLAY_CLEARED',
} as const)

export const POSE_OVERLAY_SEGMENTS: readonly (readonly [number, number])[] = Object.freeze([
  [0, 1],
  [0, 4],
  [1, 2],
  [2, 3],
  [4, 5],
  [5, 6],
  [9, 10],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [27, 29],
  [29, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [30, 32],
])

export const OVERLAY_MIN_VISIBILITY = 0.35
export const OVERLAY_EVENT_THROTTLE_MS = 500

export const PERFORMANCE_TARGETS = Object.freeze({
  initDurationMs: 5000,
  mobileFps: 30,
  desktopFps: 60,
} as const)

export interface OverlayStats {
  frameIndex: number | null
  renderedLandmarkCount: number
  renderedSegmentCount: number
  renderDurationMs: number
}

export const OVERLAY_STATS_INITIAL: Readonly<OverlayStats> = Object.freeze({
  frameIndex: null,
  renderedLandmarkCount: 0,
  renderedSegmentCount: 0,
  renderDurationMs: 0,
})

export const TRACKING_PROFILE_IDS = Object.freeze({
  live: 'LITE_LIVE',
  measure: 'LITE_MEASURE',
} as const)

const LITE_LIVE_LANDMARK_FILTER: LandmarkFilterConfig = Object.freeze({
  enabled: false,
  minCutoff: POSE_LITE_FILTER_DEFAULTS.minCutoff,
  beta: POSE_LITE_FILTER_DEFAULTS.beta,
  dCutoff: POSE_LITE_FILTER_DEFAULTS.dCutoff,
  targets: Object.freeze({
    normalized: Object.freeze({
      enabled: true,
      coordinates: [...POSE_LITE_FILTER_DEFAULTS.targets.normalized.coordinates],
    }),
    world: Object.freeze({
      enabled: true,
      coordinates: [...POSE_LITE_FILTER_DEFAULTS.targets.world.coordinates],
    }),
  }),
})

const LITE_MEASURE_LANDMARK_FILTER: LandmarkFilterConfig = Object.freeze({
  enabled: true,
  minCutoff: POSE_LITE_FILTER_DEFAULTS.minCutoff,
  beta: POSE_LITE_FILTER_DEFAULTS.beta,
  dCutoff: POSE_LITE_FILTER_DEFAULTS.dCutoff,
  targets: Object.freeze({
    normalized: Object.freeze({
      enabled: POSE_LITE_FILTER_DEFAULTS.targets.normalized.enabled,
      coordinates: [...POSE_LITE_FILTER_DEFAULTS.targets.normalized.coordinates],
    }),
    world: Object.freeze({
      enabled: POSE_LITE_FILTER_DEFAULTS.targets.world.enabled,
      coordinates: [...POSE_LITE_FILTER_DEFAULTS.targets.world.coordinates],
    }),
  }),
})

export const TRACKING_PROFILES: Readonly<Record<string, TrackingProfile>> = Object.freeze({
  [TRACKING_PROFILE_IDS.live]: Object.freeze({
    id: TRACKING_PROFILE_IDS.live,
    shortLabel: 'LIVE',
    label: 'Lite Live',
    description: '응답성 우선(raw overlay, filter bypass)',
    overlayLandmarkSource: 'raw' as const,
    landmarkFilter: LITE_LIVE_LANDMARK_FILTER,
    defaultTaskId: 'E2-00-HARNESS-LIVE',
  }),
  [TRACKING_PROFILE_IDS.measure]: Object.freeze({
    id: TRACKING_PROFILE_IDS.measure,
    shortLabel: 'MEASURE',
    label: 'Lite Measure',
    description: '측정 안정성 우선(filtered overlay, 1-Euro on)',
    overlayLandmarkSource: 'filtered' as const,
    landmarkFilter: LITE_MEASURE_LANDMARK_FILTER,
    defaultTaskId: 'E2-00-HARNESS-MEASURE',
  }),
})

export const TRACKING_PROFILE_OPTIONS: readonly TrackingProfile[] = Object.freeze([
  TRACKING_PROFILES[TRACKING_PROFILE_IDS.live],
  TRACKING_PROFILES[TRACKING_PROFILE_IDS.measure],
])

export const QUALITY_GATE_EVENTS = Object.freeze({
  evaluated: 'QUALITY_GATE_EVALUATED',
  stateChanged: 'QUALITY_GATE_STATE_CHANGED',
  userInputRecommended: 'QUALITY_GATE_USER_INPUT_RECOMMENDED',
} as const)

export const SESSION_RECOVERY_EVENTS = Object.freeze({
  recoveryTriggered: 'SESSION_RECOVERY_TRIGGERED',
  cleanupStarted: 'SESSION_CLEANUP_STARTED',
  cleanupCompleted: 'SESSION_CLEANUP_COMPLETED',
  pageLeaveCleanup: 'PAGE_LEAVE_CLEANUP',
} as const)

export const SESSION_CLEANUP_ORDER: readonly string[] = Object.freeze([
  'STOP_INFERENCE_LOOP',
  'CLEAR_OVERLAY',
  'DISPOSE_POSE_SESSION',
  'STOP_CAMERA_STREAM',
])

export const POSE_SESSION_RESTART_POLICY = Object.freeze({
  mode: 'REINITIALIZE_ON_EACH_START',
  reason: 'avoid stale runtime state between retries',
} as const)

export const BODY_MEASUREMENT_EVENTS = Object.freeze({
  computed: 'BODY_MEASUREMENT_COMPUTED',
  pathSelected: 'BODY_MEASUREMENT_PATH_SELECTED',
  userInputRequired: 'BODY_MEASUREMENT_USER_INPUT_REQUIRED',
} as const)

export const MEASUREMENT_INTERVAL_MS = 1000

// E3-A02: 검증 범위를 측정 모듈 계약(USER_INPUT_RANGES)에서 참조한다.
export { USER_INPUT_RANGES as USER_INPUT_VALIDATION } from '../../lib/vision/body-measurement/constants'

export const MAX_RUNTIME_EVENTS = 500

export function resolveTrackingProfile(profileId: string): TrackingProfile {
  return TRACKING_PROFILES[profileId] || TRACKING_PROFILES[TRACKING_PROFILE_IDS.live]
}

export function resolveDefaultTaskLogId(profileId: string): string {
  return resolveTrackingProfile(profileId).defaultTaskId
}
