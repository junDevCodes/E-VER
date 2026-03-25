'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  CAMERA_FAILURE_CODE,
  CAMERA_SESSION_STATE,
  getCameraFailureMessage,
  requestCameraStream,
  stopCameraStream,
} from '../../../lib/vision/camera'
import type { CameraFailureCode, OnAttemptPayload, ResolutionProvenance } from '../../../lib/vision/camera'
import {
  POSE_LITE_EVENTS,
  POSE_LITE_FRAME_CONTRACT_VERSION,
  POSE_LITE_PHASES,
  POSE_LITE_SEGMENTATION_MASK_POLICY,
  createPoseLiteSession,
} from '../../../lib/vision/pose-lite-session'
import type {
  FilterSummary,
  FrameContract,
  LoopSnapshot,
  PoseLiteSession,
  SegmentationMask,
  WarmupOutputs,
} from '../../../lib/vision/pose-lite-session'
import type { MeasurementResult, MeasurementInputRaw, SideMeasurementData } from '../../../lib/vision/body-measurement/contracts'
import { MEASUREMENT_PROVENANCES, EXTENDED_MEASUREMENT_FIELDS } from '../../../lib/vision/body-measurement/constants'
import type { MeasurementProvenance } from '../../../lib/vision/body-measurement/constants'
import { detectSidePose } from '../../../lib/vision/body-measurement/side-pose-detector'
import type { MeasurementSmoother } from '../../../lib/vision/body-measurement'
import type { QualityGateReducerAction, QualityGateVerdict, QualityGateStateData } from '../../../lib/vision/quality-gate/contracts'
import { createAbortError } from '../../../lib/vision/errors'
import {
  evaluateFrame,
  reduceQualityGateState,
  createQualityGateState,
  QUALITY_GATE_ACTION_TYPES,
  QUALITY_GATE_STATES,
  GATE_LOG_INTERVAL_MS,
  GATE_TICK_INTERVAL_MS,
} from '../../../lib/vision/quality-gate'
import type { QualityGateGrade } from '../../../lib/vision/quality-gate'
import {
  BODY_MEASUREMENT_EVENTS,
  MAX_RUNTIME_EVENTS,
  MEASUREMENT_INTERVAL_MS,
  OVERLAY_STATS_INITIAL,
  PERFORMANCE_TARGETS,
  POSE_SESSION_RESTART_POLICY,
  QUALITY_GATE_EVENTS,
  SESSION_CLEANUP_ORDER,
  SESSION_RECOVERY_EVENTS,
  TRACKING_PROFILE_IDS,
  resolveDefaultTaskLogId,
  resolveTrackingProfile,
} from '../constants'
import type { OverlayStats, TrackingProfile } from '../constants'
import type { OverlayController } from '../components/OverlayRenderer'
import { measureBody, createMeasurementSmoother } from '../../../lib/vision/body-measurement'
import { extractSilhouetteBounds } from '../../../lib/vision/body-measurement/silhouette-width'
import { CORE_FIELDS, LANDMARK, WAIST_Y_INTERPOLATION_RATIO } from '../../../lib/vision/body-measurement/constants'

// ─── Type definitions ───

interface LandmarkCoordinate {
  x: number
  y: number
  z?: number
  visibility?: number
  presence?: number
}

interface LandmarkSampleCoord {
  x: number | null
  y: number | null
  z: number | null
}

interface LandmarkSample {
  raw: LandmarkSampleCoord
  filtered: LandmarkSampleCoord
  delta: LandmarkSampleCoord
}

export type RuntimeEvent = {
  type: string
  event: string
  ts: string
} & Record<string, unknown>

interface CameraFailure {
  code: string
  errorName: string | null
  message: string
}

// FrameContract and LoopSnapshot are imported from pose-lite-session
// QualityGateVerdict is imported from quality-gate/contracts
// QualityGateStateData is imported from quality-gate/contracts
// MeasurementResult is imported from body-measurement/contracts

export interface QualityGateSnapshot {
  gateState: string
  stablePassCount: number
  consecutiveRejectCount: number
  userInputRecommended: boolean
  recommendedAction: string
  lastVerdict: QualityGateVerdict | null
}

export interface QualityGateTransition {
  from: string
  to: string
  ts: string
  action: string
}

// MeasurementResult is imported from body-measurement/contracts

interface MeasurementSmoothResult {
  smoothed: Record<string, number | null>
  stable: boolean
  windowSize: number
  currentSize: number
}

export interface MeasurementSmoothingInfo {
  windowSize: number
  currentSize: number
  stable: boolean
}

export interface MeasurementPathInfo {
  method: string
  grade: string
  reason?: string | null
  confidencePenalty: number
}

interface MeasurementHistoryEntry {
  method: string | null
  grade: string
  confidence: number
  ts: number | null
}

export interface Metrics {
  resolution: string
  frameRate: number
  gradeCap: string
  usingFallback: boolean
  requestedProfile: string
  selectedProfile: string
  cameraRequestDurationMs: number | null
  previewAttachDurationMs: number | null
  poseInitDurationMs: number
  poseInitDelegate: string
  initDurationMs: number
  warmupDurationMs: number
  startupDurationMs: number
  initGoalMs: number
  initGoalMet: boolean
  retryCount: number
  runtimeClass: string
  fpsTargets: { mobile: number; desktop: number }
  processedFrames: number
  successfulFrames: number
  validContractFrames: number
  outputs: WarmupOutputs
  loopContractVersion: string
  landmarkFilter: LoopSnapshot['landmarkFilter']
  segmentationMaskPolicy: string
  trackingProfile: {
    id: string
    label: string
    overlayLandmarkSource: string
    landmarkFilterEnabled: boolean
  }
  cameraProvenance: ResolutionProvenance
  sessionRecoveryPolicy: {
    cleanupOrder: readonly string[]
    restart: typeof POSE_SESSION_RESTART_POLICY
  }
}

export interface PerformanceDiagnostics {
  runtimeClass: string
  trackingProfile: {
    id: string
    label: string
    overlayLandmarkSource: string
    landmarkFilterEnabled: boolean
  }
  averageFps: number | undefined
  activeAverageFps: number | undefined
  activeElapsedMs: number | null
  instantFps: number | undefined
  inferenceFailedFrames: number
  retryCount: number
  startupDurationMs: number | undefined
  initDurationPass: boolean | null
  mobileFpsPass: boolean | null
  desktopFpsPass: boolean | null
  activeFpsTarget: number | null
  activeFpsPass: boolean | null
}

export interface ReadinessItem {
  label: string
  ready: boolean
}

export interface SessionRecovery {
  cleanupOrder: readonly string[]
  restartPolicy: typeof POSE_SESSION_RESTART_POLICY
}

interface OverlayStateChangePayload {
  overlayEnabled?: boolean
  overlayStats?: OverlayStats
}

export interface QualityGateTaskLog {
  state: string
  lastVerdict: {
    passed: boolean
    grade: string
    gradeCap: string
    rejectReasons: string[]
    warnings: string[]
    confidence: number
  } | null
  verdictHistory: {
    total: number
    passCount: number
    failCount: number
    passRate: number | null
    topRejectReasons: Record<string, number>
  }
  gateConfig: {
    staleThresholdMs: number
    stablePassThreshold: number
    consecutiveRejectLimit: number
    tickIntervalMs: number
    logIntervalMs: number
  }
  transitionHistory: QualityGateTransition[]
  userInputRecommendationCount: number
  stablePassCount: number
  consecutiveRejectCount: number
  userInputRecommended: boolean
}

export interface BodyMeasurementTaskLog {
  lastResult: MeasurementResult | null
  smoothed: MeasurementResult | null
  stable: boolean
  smoothingInfo: MeasurementSmoothingInfo | null
  pathInfo: MeasurementPathInfo | null
  userInputRequired: boolean
  /** E3-A02: 현재 provenance (auto / auto_plus_user / user_only) */
  provenance: MeasurementProvenance
  measurementHistory: {
    count: number
    averageConfidence: number | null
    pathDistribution: Record<string, number>
  }
  pathSelectionHistory: RuntimeEvent[]
  userInput: {
    height_cm: number | null
    weight_kg: number | null
  }
  /** I-4: provenance 분포 (auto / auto_plus_user / user_only 각 누적 횟수) */
  provenanceDistribution: Record<string, number>
  /** I-4: user_only fallback 비율 (0~1, null=데이터 없음) */
  userOnlyFallbackRate: number | null
  /** I-4: 마지막 유효 auto result 이후 경과 시간 (ms, null=auto 결과 없었음) */
  lastGoodMeasurementAgeMs: number | null
  /** I-4: core 5필드 프레임간 변동 CV% (필드별, null=이력 부족) */
  coreFieldStability: Record<string, number> | null
  /** I-4: core 5필드 중 현재 non-null 비율 (0~1) */
  coreFieldCompleteness: number | null
}

export interface LatestFrameContractUI {
  contractVersion?: string
  frameIndex: number
  timestamp?: string
  timestampMs?: number
  source?: string
  videoTimeSec?: number | null
  normalizedLandmarkCount?: number
  worldLandmarkCount?: number
  rawNormalizedLandmarkCount?: number
  rawWorldLandmarkCount?: number
  segmentationMaskAvailable?: boolean
  segmentationMaskRetained?: boolean
  segmentationMaskPolicy?: string
  maskTimestampMs?: number | null
  maskDimensions?: { width: number | null; height: number | null }
  segmentationMaskWidth?: number | null
  segmentationMaskHeight?: number | null
  frameAgeMs?: number | null
  filterSummary?: FilterSummary
  sample: {
    normalized: LandmarkSample | null
    world: LandmarkSample | null
  }
  trackingProfileId: string
}

export interface UseVisionHarnessReturn {
  previewFrameRef: React.RefObject<HTMLDivElement | null>
  videoRef: React.RefObject<HTMLVideoElement | null>
  cameraState: string
  posePhase: string
  poseMessage: string
  events: RuntimeEvent[]
  metrics: Metrics | null
  loopSnapshot: LoopSnapshot | null
  latestFrameContract: LatestFrameContractUI | null
  errorMessage: string
  overlayEnabled: boolean
  overlayStats: OverlayStats
  retryCount: number
  isRunning: boolean
  trackingProfileId: string
  trackingProfile: TrackingProfile
  defaultTaskLogId: string
  readinessItems: ReadinessItem[]
  performanceDiagnostics: PerformanceDiagnostics
  qualityGateSnapshot: QualityGateSnapshot | null
  qualityGateTaskLog: QualityGateTaskLog | null
  startHarness: (trigger?: string) => Promise<void>
  stopHarness: () => void
  changeTrackingProfile: (nextProfileId: string) => void
  appendEvent: (entry: RuntimeEvent) => void
  registerOverlayController: (controller: OverlayController | null) => void
  handleOverlayStateChange: (nextState: OverlayStateChangePayload) => void
  sessionRecovery: SessionRecovery
  userHeightCm: number | null
  userWeightKg: number | null
  updateUserHeightCm: (value: string | null) => void
  updateUserWeightKg: (value: string | null) => void
  measurementResult: MeasurementResult | null
  measurementSmoothed: MeasurementResult | null
  measurementStable: boolean
  measurementSmoothingInfo: MeasurementSmoothingInfo | null
  measurementPathInfo: MeasurementPathInfo | null
  measurementUserInputRequired: boolean
  measurementProvenance: MeasurementProvenance
  bodyMeasurementTaskLog: BodyMeasurementTaskLog | null
}

// ─── Helper functions ───

function createLandmarkSample(
  rawLandmarks: LandmarkCoordinate[] | undefined,
  filteredLandmarks: LandmarkCoordinate[] | undefined,
): LandmarkSample | null {
  const raw = Array.isArray(rawLandmarks) ? rawLandmarks[0] : null
  const filtered = Array.isArray(filteredLandmarks) ? filteredLandmarks[0] : null

  if (!raw || !filtered) {
    return null
  }

  const toFixedNumber = (value: number | undefined): number | null =>
    Number.isFinite(value) ? Number((value as number).toFixed(6)) : null

  return {
    raw: {
      x: toFixedNumber(raw.x),
      y: toFixedNumber(raw.y),
      z: toFixedNumber(raw.z),
    },
    filtered: {
      x: toFixedNumber(filtered.x),
      y: toFixedNumber(filtered.y),
      z: toFixedNumber(filtered.z),
    },
    delta: {
      x: Number.isFinite(raw.x) && Number.isFinite(filtered.x) ? toFixedNumber(filtered.x - raw.x) : null,
      y: Number.isFinite(raw.y) && Number.isFinite(filtered.y) ? toFixedNumber(filtered.y - raw.y) : null,
      z:
        Number.isFinite(raw.z ?? NaN) && Number.isFinite(filtered.z ?? NaN)
          ? toFixedNumber((filtered.z ?? 0) - (raw.z ?? 0))
          : null,
    },
  }
}

function resolveRuntimeClass(): string {
  if (typeof navigator === 'undefined') {
    return 'unknown'
  }

  const userAgent = navigator.userAgent || ''
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)
  return isMobile ? 'mobile' : 'desktop'
}

function resolveLoopState(loopSnapshot: LoopSnapshot | null): string {
  if (loopSnapshot?.isPaused) {
    return 'paused'
  }

  if (loopSnapshot?.isRunning) {
    return 'running'
  }

  return 'stopped'
}

function isLoopSnapshot(value: unknown): value is LoopSnapshot {
  return Boolean(value) && typeof value === 'object'
}

function resolveCameraFailure(error: unknown): CameraFailure {
  const rawCode =
    error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
      ? error.code
      : CAMERA_FAILURE_CODE.UNKNOWN
  const code: CameraFailureCode = Object.values(CAMERA_FAILURE_CODE).includes(rawCode as CameraFailureCode)
    ? (rawCode as CameraFailureCode)
    : CAMERA_FAILURE_CODE.UNKNOWN

  return {
    code,
    errorName:
      error && typeof error === 'object'
        ? ('errorName' in error && typeof error.errorName === 'string'
          ? error.errorName
          : 'name' in error && typeof error.name === 'string'
            ? error.name
            : null)
        : null,
    message:
      error instanceof Error && error.message
        ? error.message
        : getCameraFailureMessage(code),
  }
}

/**
 * MediaPipe MPMask -> pixel array extraction.
 */
function resolveMaskPixels(mask: SegmentationMask | null | undefined): Float32Array | Uint8Array | null {
  if (!mask) return null

  if (mask instanceof Uint8Array || mask instanceof Float32Array) return mask

  if (typeof mask.getAsFloat32Array === 'function') {
    try { return mask.getAsFloat32Array() } catch (_) { /* fall through */ }
  }
  if (typeof mask.getAsUint8Array === 'function') {
    try { return mask.getAsUint8Array() } catch (_) { /* fall through */ }
  }

  if (typeof mask.length === 'number' && typeof mask[0] === 'number') {
    return Uint8Array.from(Array.from({ length: mask.length }, (_, index) => mask[index] ?? 0))
  }

  return null
}

interface SilhouetteOverlayPart {
  label: string
  yNorm: number
  xLeftNorm: number
  xRightNorm: number
  widthPx: number
}

function computeSilhouetteOverlayData(
  maskPixels: Float32Array | Uint8Array | null,
  maskWidth: number | undefined,
  maskHeight: number | undefined,
  landmarks: LandmarkCoordinate[] | undefined,
): SilhouetteOverlayPart[] | null {
  if (!landmarks || !maskPixels || !maskWidth || !maskHeight) return null

  const parts: SilhouetteOverlayPart[] = []

  function pushBounds(label: string, yNorm: number): void {
    const bounds = extractSilhouetteBounds(maskPixels, maskWidth!, maskHeight!, yNorm)
    if (bounds) {
      parts.push({
        label,
        yNorm: bounds.yNorm,
        xLeftNorm: bounds.left / maskWidth!,
        xRightNorm: (bounds.right + 1) / maskWidth!,
        widthPx: bounds.width,
      })
    }
  }

  const lShoulder = landmarks[LANDMARK.LEFT_SHOULDER]
  const rShoulder = landmarks[LANDMARK.RIGHT_SHOULDER]
  if (lShoulder && rShoulder && Number.isFinite(lShoulder.y) && Number.isFinite(rShoulder.y)) {
    pushBounds('chest', (lShoulder.y + rShoulder.y) / 2)
  }

  const lHip = landmarks[LANDMARK.LEFT_HIP]
  const rHip = landmarks[LANDMARK.RIGHT_HIP]
  if (lShoulder && rShoulder && lHip && rHip &&
      Number.isFinite(lShoulder.y) && Number.isFinite(rShoulder.y) &&
      Number.isFinite(lHip.y) && Number.isFinite(rHip.y)) {
    const shoulderMidY = (lShoulder.y + rShoulder.y) / 2
    const hipMidY = (lHip.y + rHip.y) / 2
    pushBounds('waist', hipMidY - (hipMidY - shoulderMidY) * WAIST_Y_INTERPOLATION_RATIO)
  }

  if (lHip && rHip && Number.isFinite(lHip.y) && Number.isFinite(rHip.y)) {
    pushBounds('hip', (lHip.y + rHip.y) / 2)
  }

  return parts.length > 0 ? parts : null
}

function scheduleAsync(callback: () => void): void {
  Promise.resolve().then(callback)
}

async function attachStreamToVideo(
  videoElement: HTMLVideoElement | null,
  stream: MediaStream,
  signal: AbortSignal | undefined,
): Promise<void> {
  if (!videoElement) {
    throw new Error('웹캠 프리뷰 엘리먼트를 찾을 수 없습니다.')
  }

  videoElement.srcObject = stream
  videoElement.muted = true
  videoElement.playsInline = true

  if (signal?.aborted) {
    throw createAbortError()
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false

    const cleanup = () => {
      videoElement.removeEventListener('loadedmetadata', handleLoadedMetadata)
      videoElement.removeEventListener('error', handleError)
      signal?.removeEventListener('abort', handleAbort)
    }

    const settleResolve = () => {
      if (settled) {
        return
      }

      settled = true
      cleanup()
      resolve()
    }

    const settleReject = (reason: unknown) => {
      if (settled) {
        return
      }

      settled = true
      cleanup()
      reject(reason)
    }

    const playVideo = () => {
      Promise.resolve()
        .then(() => videoElement.play())
        .then(() => settleResolve())
        .catch((error) => settleReject(error))
    }

    const handleAbort = () => {
      settleReject(createAbortError())
    }

    const handleError = () => {
      settleReject(new Error('웹캠 프리뷰 로드에 실패했습니다.'))
    }

    const handleLoadedMetadata = () => {
      playVideo()
    }

    signal?.addEventListener('abort', handleAbort, { once: true })
    videoElement.addEventListener('loadedmetadata', handleLoadedMetadata, { once: true })
    videoElement.addEventListener('error', handleError, { once: true })

    if (videoElement.readyState >= HTMLMediaElement.HAVE_METADATA) {
      scheduleAsync(() => {
        if (!settled) {
          handleLoadedMetadata()
        }
      })
    }
  })
}

// ─── Main hook ───

export function useVisionHarness(): UseVisionHarnessReturn {
  const previewFrameRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const poseSessionRef = useRef<PoseLiteSession | null>(null)
  const runAbortControllerRef = useRef<AbortController | null>(null)
  const loopUiUpdatedAtRef = useRef<number>(0)
  const retryCountRef = useRef<number>(0)
  const streamMonitorCleanupRef = useRef<(() => void) | null>(null)
  const recoveryInProgressRef = useRef<boolean>(false)
  const overlayControllerRef = useRef<OverlayController | null>(null)
  const overlayEnabledRef = useRef<boolean>(false)
  const qualityGateStateRef = useRef<QualityGateStateData>(createQualityGateState())
  const qualityGateTickRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const qualityGateLogAtRef = useRef<number>(0)
  const qualityGateGradeCapRef = useRef<QualityGateGrade | null>(null)
  const qualityGateVerdictHistoryRef = useRef<Array<{ passed: boolean; grade: string; ts: number }>>([])
  const qualityGateTransitionHistoryRef = useRef<QualityGateTransition[]>([])
  const qualityGateUserInputCountRef = useRef<number>(0)

  // Body measurement refs
  const measurementSmootherRef = useRef<MeasurementSmoother>(createMeasurementSmoother())
  const measurementLastAtRef = useRef<number>(0)
  const measurementLastPathRef = useRef<string | null>(null)
  const measurementHistoryRef = useRef<MeasurementHistoryEntry[]>([])
  const measurementPathHistoryRef = useRef<RuntimeEvent[]>([])
  const userHeightCmRef = useRef<number | null>(null)
  const userWeightKgRef = useRef<number | null>(null)
  const measurementUserInputFiredRef = useRef<boolean>(false)

  // E3-03b: side pose capture refs
  const sideMeasurementDataRef = useRef<SideMeasurementData | null>(null)
  const frontalShoulderWidthRef = useRef<number | null>(null)

  // I-4: 서비스 지표 추적 refs
  const lastGoodMeasurementTsRef = useRef<number | null>(null)
  const provenanceCountsRef = useRef<Record<string, number>>({})
  const coreFieldValuesRef = useRef<Array<Record<string, number>>>([])
  const provenanceTotalRef = useRef<number>(0)

  const [cameraState, setCameraState] = useState<string>(CAMERA_SESSION_STATE.IDLE)
  const [posePhase, setPosePhase] = useState<string>(POSE_LITE_PHASES.idle)
  const [poseMessage, setPoseMessage] = useState<string>('Pose Lite 세션 대기 중')
  const [events, setEvents] = useState<RuntimeEvent[]>([])
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [loopSnapshot, setLoopSnapshot] = useState<LoopSnapshot | null>(null)
  const [latestFrameContract, setLatestFrameContract] = useState<LatestFrameContractUI | null>(null)
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [overlayEnabled, setOverlayEnabled] = useState<boolean>(false)
  const [overlayStats, setOverlayStats] = useState<OverlayStats>(OVERLAY_STATS_INITIAL)
  const [retryCount, setRetryCount] = useState<number>(0)
  const [trackingProfileId, setTrackingProfileId] = useState<string>(TRACKING_PROFILE_IDS.live)
  const [isRunning, setIsRunning] = useState<boolean>(false)
  const [qualityGateSnapshot, setQualityGateSnapshot] = useState<QualityGateSnapshot | null>(null)

  // Body measurement state
  const [userHeightCm, setUserHeightCm] = useState<number | null>(null)
  const [userWeightKg, setUserWeightKg] = useState<number | null>(null)
  const [measurementResult, setMeasurementResult] = useState<MeasurementResult | null>(null)
  const [measurementSmoothed, setMeasurementSmoothed] = useState<MeasurementResult | null>(null)
  const [measurementStable, setMeasurementStable] = useState<boolean>(false)
  const [measurementSmoothingInfo, setMeasurementSmoothingInfo] = useState<MeasurementSmoothingInfo | null>(null)
  const [measurementPathInfo, setMeasurementPathInfo] = useState<MeasurementPathInfo | null>(null)
  const [measurementUserInputRequired, setMeasurementUserInputRequired] = useState<boolean>(false)
  const [measurementProvenance, setMeasurementProvenance] = useState<MeasurementProvenance>(MEASUREMENT_PROVENANCES.user_only)

  const trackingProfile = useMemo(() => resolveTrackingProfile(trackingProfileId), [trackingProfileId])
  const defaultTaskLogId = useMemo(() => resolveDefaultTaskLogId(trackingProfileId), [trackingProfileId])

  const updateUserHeightCm = useCallback((value: string | null) => {
    const parsed = value === null || value === '' ? null : parseFloat(value)
    const validated = parsed !== null && Number.isFinite(parsed) ? parsed : null
    userHeightCmRef.current = validated
    setUserHeightCm(validated)
  }, [])

  const updateUserWeightKg = useCallback((value: string | null) => {
    const parsed = value === null || value === '' ? null : parseFloat(value)
    const validated = parsed !== null && Number.isFinite(parsed) ? parsed : null
    userWeightKgRef.current = validated
    setUserWeightKg(validated)
  }, [])

  const appendEvent = useCallback((entry: RuntimeEvent) => {
    setEvents((previous) => [entry, ...previous].slice(0, MAX_RUNTIME_EVENTS))
  }, [])

  const dispatchQualityGate = useCallback(
    (action: QualityGateReducerAction) => {
      const prevState = qualityGateStateRef.current
      const prevGateState = prevState.gateState
      const nextState = reduceQualityGateState(prevState, action)
      qualityGateStateRef.current = nextState

      // Track state transitions
      if (nextState.gateState !== prevGateState) {
        const transition: QualityGateTransition = {
          from: prevGateState,
          to: nextState.gateState,
          ts: new Date().toISOString(),
          action: action.type,
        }
        qualityGateTransitionHistoryRef.current = [
          transition,
          ...qualityGateTransitionHistoryRef.current,
        ].slice(0, 20)

        appendEvent({
          type: 'event',
          event: QUALITY_GATE_EVENTS.stateChanged,
          ts: transition.ts,
          stateBefore: prevGateState,
          stateAfter: nextState.gateState,
          stablePassCount: nextState.stablePassCount,
          consecutiveRejectCount: nextState.consecutiveRejectCount,
          recommendedAction: nextState.recommendedAction,
        })
      }

      // Track user input recommendation
      if (nextState.userInputRecommended && !prevState.userInputRecommended) {
        qualityGateUserInputCountRef.current += 1
        appendEvent({
          type: 'event',
          event: QUALITY_GATE_EVENTS.userInputRecommended,
          ts: new Date().toISOString(),
          consecutiveRejectCount: nextState.consecutiveRejectCount,
          lastRejectReasons: nextState.lastVerdict?.rejectReasons || [],
        })
      }

      setQualityGateSnapshot({
        gateState: nextState.gateState,
        stablePassCount: nextState.stablePassCount,
        consecutiveRejectCount: nextState.consecutiveRejectCount,
        userInputRecommended: nextState.userInputRecommended,
        recommendedAction: nextState.recommendedAction,
        lastVerdict: nextState.lastVerdict,
      })

      return nextState
    },
    [appendEvent],
  )

  const startQualityGateTick = useCallback(() => {
    if (qualityGateTickRef.current) {
      clearInterval(qualityGateTickRef.current)
    }

    qualityGateTickRef.current = setInterval(() => {
      dispatchQualityGate({
        type: QUALITY_GATE_ACTION_TYPES.TICK,
        timestampMs: performance.now(),
      })
    }, GATE_TICK_INTERVAL_MS)
  }, [dispatchQualityGate])

  const stopQualityGateTick = useCallback(() => {
    if (qualityGateTickRef.current) {
      clearInterval(qualityGateTickRef.current)
      qualityGateTickRef.current = null
    }
  }, [])

  const handleOverlayStateChange = useCallback((nextState: OverlayStateChangePayload) => {
    const nextOverlayEnabled = Boolean(nextState?.overlayEnabled)
    const nextOverlayStats = nextState?.overlayStats
      ? { ...nextState.overlayStats }
      : { ...OVERLAY_STATS_INITIAL }

    overlayEnabledRef.current = nextOverlayEnabled
    setOverlayEnabled(nextOverlayEnabled)
    setOverlayStats(nextOverlayStats)
  }, [])

  const registerOverlayController = useCallback(
    (controller: OverlayController | null) => {
      overlayControllerRef.current = controller || null

      if (!controller?.getState) {
        return
      }

      handleOverlayStateChange(controller.getState())
    },
    [handleOverlayStateChange],
  )

  const detachStreamMonitor = useCallback(() => {
    if (typeof streamMonitorCleanupRef.current === 'function') {
      streamMonitorCleanupRef.current()
      streamMonitorCleanupRef.current = null
    }
  }, [])

  const stopStream = useCallback((): number => {
    detachStreamMonitor()

    const stoppedTrackCount = stopCameraStream(streamRef.current)
    streamRef.current = null

    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.srcObject = null
    }

    return stoppedTrackCount
  }, [detachStreamMonitor])

  const disposePoseSession = useCallback(() => {
    runAbortControllerRef.current?.abort()
    runAbortControllerRef.current = null

    if (poseSessionRef.current) {
      poseSessionRef.current.dispose()
      poseSessionRef.current = null
    }
  }, [])

  interface CleanupSequenceOptions {
    reason?: string
    loopStopReason?: string
    stateBefore?: string
    stateAfter?: string
    emitCleanupEvent?: boolean
    emitTracksStoppedEvent?: boolean
    recordLoopSnapshot?: boolean
    clearOverlayReason?: string
  }

  const runCleanupSequence = useCallback(
    ({
      reason = 'MANUAL_CLEANUP',
      loopStopReason = 'MANUAL_STOP',
      stateBefore = CAMERA_SESSION_STATE.IDLE,
      stateAfter = CAMERA_SESSION_STATE.STOPPED,
      emitCleanupEvent = true,
      emitTracksStoppedEvent = false,
      recordLoopSnapshot = true,
      clearOverlayReason = reason,
    }: CleanupSequenceOptions = {}) => {
      if (emitCleanupEvent) {
        appendEvent({
          type: 'event',
          event: SESSION_RECOVERY_EVENTS.cleanupStarted,
          ts: new Date().toISOString(),
          reason,
          loopStopReason,
          stateBefore,
          stateAfter,
          cleanupOrder: SESSION_CLEANUP_ORDER,
          cleanupStepCount: SESSION_CLEANUP_ORDER.length,
        })
      }

      stopQualityGateTick()

      let stoppedSnapshot: LoopSnapshot | null = null
      if (poseSessionRef.current) {
        stoppedSnapshot = poseSessionRef.current.stopInferenceLoop(loopStopReason)
        if (recordLoopSnapshot) {
          setLoopSnapshot(stoppedSnapshot)
        }
      }

      const activeLoopSnapshot =
        stoppedSnapshot ||
        (poseSessionRef.current?.getLoopSnapshot ? poseSessionRef.current.getLoopSnapshot() : null)

      overlayControllerRef.current?.clearOverlay?.({
        reason: clearOverlayReason,
        loopState: resolveLoopState(activeLoopSnapshot),
      })

      disposePoseSession()
      const stoppedTrackCount = stopStream()

      if (emitTracksStoppedEvent) {
        appendEvent({
          type: 'event',
          event: 'TRACKS_STOPPED',
          ts: new Date().toISOString(),
          stoppedTrackCount,
          stateBefore,
          stateAfter,
        })
      }

      if (emitCleanupEvent) {
        appendEvent({
          type: 'event',
          event: SESSION_RECOVERY_EVENTS.cleanupCompleted,
          ts: new Date().toISOString(),
          reason,
          loopStopReason,
          stateBefore,
          stateAfter,
          stoppedTrackCount,
          cleanupOrder: SESSION_CLEANUP_ORDER,
          poseSessionRestartPolicy: POSE_SESSION_RESTART_POLICY.mode,
        })
      }

      return {
        stoppedSnapshot,
        stoppedTrackCount,
      }
    },
    [appendEvent, disposePoseSession, stopQualityGateTick, stopStream],
  )

  interface RuntimeRecoveryOptions {
    reason?: string
    trigger?: string
    errorCode?: CameraFailureCode
    errorName?: string | null
    message?: string
    stateBefore?: string
    trackId?: string | null
    trackLabel?: string | null
  }

  const handleRuntimeRecovery = useCallback(
    ({
      reason = 'RUNTIME_EXCEPTION',
      trigger = 'RUNTIME_MONITOR',
      errorCode = CAMERA_FAILURE_CODE.UNKNOWN,
      errorName = null,
      message = getCameraFailureMessage(errorCode),
      stateBefore = cameraState,
      trackId = null,
      trackLabel = null,
    }: RuntimeRecoveryOptions = {}) => {
      if (recoveryInProgressRef.current) {
        return
      }

      recoveryInProgressRef.current = true

      appendEvent({
        type: 'event',
        event: SESSION_RECOVERY_EVENTS.recoveryTriggered,
        ts: new Date().toISOString(),
        reason,
        trigger,
        errorCode,
        errorName,
        message,
        stateBefore,
        stateAfter: CAMERA_SESSION_STATE.FAILED,
        trackId,
        trackLabel,
      })

      runCleanupSequence({
        reason,
        loopStopReason: 'EXCEPTION_RECOVERY',
        stateBefore,
        stateAfter: CAMERA_SESSION_STATE.FAILED,
        emitCleanupEvent: true,
        emitTracksStoppedEvent: false,
        clearOverlayReason: 'EXCEPTION_RECOVERY',
      })

      setIsRunning(false)
      setCameraState(CAMERA_SESSION_STATE.FAILED)
      setPosePhase(POSE_LITE_PHASES.failed)
      setPoseMessage(message)
      setErrorMessage(message)
      setOverlayStats({ ...OVERLAY_STATS_INITIAL })

      appendEvent({
        type: 'event',
        event: 'CAMERA_REQUEST_FAILED',
        ts: new Date().toISOString(),
        trigger,
        errorCode,
        errorName,
        stateBefore,
        stateAfter: CAMERA_SESSION_STATE.FAILED,
      })

      recoveryInProgressRef.current = false
    },
    [appendEvent, cameraState, runCleanupSequence],
  )

  const attachStreamMonitor = useCallback(
    (stream: MediaStream) => {
      detachStreamMonitor()

      if (!stream) {
        return
      }

      const cleanupCallbacks: Array<() => void> = []
      let handled = false

      const handleUnexpectedStop = (failure: RuntimeRecoveryOptions) => {
        if (handled) {
          return
        }

        handled = true
        handleRuntimeRecovery(failure)
      }

      const videoTracks = typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : []

      videoTracks.forEach((track, trackIndex) => {
        const trackEndedHandler = () => {
          handleUnexpectedStop({
            reason: 'CAMERA_TRACK_ENDED',
            trigger: 'TRACK_ENDED',
            errorCode: CAMERA_FAILURE_CODE.DEVICE_NOT_FOUND,
            errorName: 'TrackEndedError',
            message: '카메라 트랙이 종료되어 세션을 정리했습니다. 재시도로 다시 시작해 주세요.',
            stateBefore: CAMERA_SESSION_STATE.READY,
            trackId: track?.id || null,
            trackLabel: track?.label || `video-track-${trackIndex + 1}`,
          })
        }

        track?.addEventListener?.('ended', trackEndedHandler)
        cleanupCallbacks.push(() => {
          track?.removeEventListener?.('ended', trackEndedHandler)
        })
      })

      const streamInactiveHandler = () => {
        handleUnexpectedStop({
          reason: 'CAMERA_STREAM_INACTIVE',
          trigger: 'STREAM_INACTIVE',
          errorCode: CAMERA_FAILURE_CODE.ABORTED,
          errorName: 'MediaStreamInactiveError',
          message: '카메라 스트림이 비활성화되어 세션을 정리했습니다. 재시도로 복구해 주세요.',
          stateBefore: CAMERA_SESSION_STATE.READY,
        })
      }

      stream?.addEventListener?.('inactive', streamInactiveHandler)
      cleanupCallbacks.push(() => {
        stream?.removeEventListener?.('inactive', streamInactiveHandler)
      })

      streamMonitorCleanupRef.current = () => {
        cleanupCallbacks.forEach((cleanup) => {
          cleanup()
        })
      }
    },
    [detachStreamMonitor, handleRuntimeRecovery],
  )

  const stopHarness = useCallback(() => {
    const stateBefore = cameraState
    recoveryInProgressRef.current = false

    runCleanupSequence({
      reason: 'USER_STOP',
      loopStopReason: 'USER_STOP',
      stateBefore,
      stateAfter: CAMERA_SESSION_STATE.STOPPED,
      emitCleanupEvent: true,
      emitTracksStoppedEvent: true,
      clearOverlayReason: 'HARNESS_STOP',
    })

    setIsRunning(false)
    setCameraState(CAMERA_SESSION_STATE.STOPPED)
    setPosePhase(POSE_LITE_PHASES.stopped)
    setPoseMessage('Pose Lite 세션이 중지되었습니다.')
    setOverlayStats({ ...OVERLAY_STATS_INITIAL })
  }, [cameraState, runCleanupSequence])

  const startHarness = useCallback(
    async (trigger: string = 'INIT') => {
      if (isRunning || cameraState === CAMERA_SESSION_STATE.REQUESTING) {
        return
      }

      const selectedTrackingProfile = resolveTrackingProfile(trackingProfileId)

      if (trigger === 'RETRY_BUTTON') {
        retryCountRef.current += 1
        setRetryCount(retryCountRef.current)
      } else {
        retryCountRef.current = 0
        setRetryCount(0)
      }

      const harnessStartedAtMs = performance.now()
      let cameraRequestDurationMs: number | null = null
      let previewAttachDurationMs: number | null = null

      setErrorMessage('')
      setMetrics(null)
      setEvents([])
      setLoopSnapshot(null)
      setLatestFrameContract(null)
      setOverlayStats({ ...OVERLAY_STATS_INITIAL })
      setQualityGateSnapshot(null)
      loopUiUpdatedAtRef.current = 0
      recoveryInProgressRef.current = false
      qualityGateStateRef.current = createQualityGateState()
      qualityGateLogAtRef.current = 0
      qualityGateGradeCapRef.current = null
      qualityGateVerdictHistoryRef.current = []
      qualityGateTransitionHistoryRef.current = []
      qualityGateUserInputCountRef.current = 0
      measurementSmootherRef.current = createMeasurementSmoother()
      measurementLastAtRef.current = 0
      measurementLastPathRef.current = null
      measurementHistoryRef.current = []
      measurementPathHistoryRef.current = []
      measurementUserInputFiredRef.current = false
      sideMeasurementDataRef.current = null
      frontalShoulderWidthRef.current = null
      setMeasurementResult(null)
      setMeasurementSmoothed(null)
      setMeasurementStable(false)
      setMeasurementSmoothingInfo(null)
      setMeasurementPathInfo(null)
      setMeasurementUserInputRequired(false)
      stopQualityGateTick()
      overlayControllerRef.current?.resetSessionState?.()

      runCleanupSequence({
        reason: 'RESTART_HARNESS',
        loopStopReason: 'RESTART_HARNESS',
        stateBefore: cameraState,
        stateAfter: CAMERA_SESSION_STATE.REQUESTING,
        emitCleanupEvent: false,
        emitTracksStoppedEvent: false,
        recordLoopSnapshot: false,
        clearOverlayReason: 'RESTART_HARNESS',
      })

      const runAbortController = new AbortController()
      runAbortControllerRef.current = runAbortController

      let loopStarted = false
      let cameraRequestCompleted = false
      const cameraStateBefore = cameraState

      try {
        setIsRunning(true)
        setCameraState(CAMERA_SESSION_STATE.REQUESTING)
        setPosePhase(POSE_LITE_PHASES.idle)
        setPoseMessage(`${selectedTrackingProfile.label} 프로파일로 카메라 세션을 요청하는 중입니다.`)

        if (trigger === 'RETRY_BUTTON') {
          appendEvent({
            type: 'event',
            event: 'RETRY_REQUESTED',
            ts: new Date().toISOString(),
            reason: 'USER_ACTION',
            stateBefore: cameraStateBefore,
            stateAfter: CAMERA_SESSION_STATE.REQUESTING,
          })
        }

        appendEvent({
          type: 'event',
          event: 'CAMERA_REQUEST_STARTED',
          ts: new Date().toISOString(),
          trigger,
          trackingProfileId: selectedTrackingProfile.id,
          trackingProfileLabel: selectedTrackingProfile.label,
          stateBefore: cameraStateBefore,
          stateAfter: CAMERA_SESSION_STATE.REQUESTING,
        })

        appendEvent({
          type: 'event',
          event: 'TRACKING_PROFILE_SELECTED',
          ts: new Date().toISOString(),
          profileId: selectedTrackingProfile.id,
          profileLabel: selectedTrackingProfile.label,
          overlayLandmarkSource: selectedTrackingProfile.overlayLandmarkSource,
          landmarkFilterEnabled: selectedTrackingProfile.landmarkFilter.enabled,
        })

        const cameraRequestStartedAtMs = performance.now()
        const cameraResult = await requestCameraStream({
          onAttempt: ({ stage, attempt, profile, error }: OnAttemptPayload) => {
            if (stage === 'start') {
              appendEvent({
                type: 'event',
                event: 'RESOLUTION_NEGOTIATION_ATTEMPT',
                ts: new Date().toISOString(),
                attempt,
                requested: profile.label,
                frameRate: profile.frameRate,
              })
            }

            if (stage === 'failed') {
              appendEvent({
                type: 'event',
                event: 'RESOLUTION_NEGOTIATION_FALLBACK',
                ts: new Date().toISOString(),
                attempt,
                requested: profile.label,
                errorCode: error?.code || CAMERA_FAILURE_CODE.UNKNOWN,
                errorName: error?.errorName || error?.name || null,
              })
            }
          },
        })
        cameraRequestDurationMs = performance.now() - cameraRequestStartedAtMs

        if (runAbortController.signal.aborted) {
          stopCameraStream(cameraResult.stream)
          throw createAbortError()
        }

        streamRef.current = cameraResult.stream
        attachStreamMonitor(cameraResult.stream)

        const previewAttachStartedAtMs = performance.now()
        await attachStreamToVideo(videoRef.current, cameraResult.stream, runAbortController.signal)
        previewAttachDurationMs = performance.now() - previewAttachStartedAtMs

        const videoElement = videoRef.current!
        const resolution = cameraResult.actual.label
        const provenance = cameraResult.provenance || {}

        overlayControllerRef.current?.syncCanvas?.()

        qualityGateGradeCapRef.current = cameraResult.actual.gradeCap as QualityGateGrade
        setCameraState(CAMERA_SESSION_STATE.READY)
        appendEvent({
          type: 'event',
          event: 'CAMERA_STREAM_READY',
          ts: new Date().toISOString(),
          trigger,
          usingFallback: cameraResult.usingFallback,
          resolution,
          frameRate: cameraResult.actual.frameRate,
          gradeCap: cameraResult.actual.gradeCap,
          requestedProfileId: provenance.requestedProfileId,
          requestedProfileSatisfied: provenance.requestedProfileSatisfied,
          actualProfileId: provenance.actualProfileId,
          stateBefore: CAMERA_SESSION_STATE.REQUESTING,
          stateAfter: CAMERA_SESSION_STATE.READY,
        })
        cameraRequestCompleted = true

        const poseSession = createPoseLiteSession({
          onPhaseChange: ({ phase, detail }: { phase: string; detail?: string }) => {
            setPosePhase(phase)
            setPoseMessage(detail || phase)
          },
          onEvent: (entry: RuntimeEvent) => {
            appendEvent(entry)

            if (isLoopSnapshot(entry.loopSnapshot)) {
              setLoopSnapshot(entry.loopSnapshot)
            }

            if (entry.event === POSE_LITE_EVENTS.loopPaused) {
              dispatchQualityGate({ type: QUALITY_GATE_ACTION_TYPES.PAUSE })
            }

            if (entry.event === POSE_LITE_EVENTS.loopResumed) {
              dispatchQualityGate({ type: QUALITY_GATE_ACTION_TYPES.RESUME })
            }

            if (entry.event === POSE_LITE_EVENTS.loopStopped) {
              stopQualityGateTick()
              overlayControllerRef.current?.clearOverlay?.({
                reason: 'LOOP_STOPPED',
                emitEvent: true,
                renderSkippedWhenOff: !overlayEnabledRef.current,
                overlayEnabledValue: overlayEnabledRef.current,
                loopState: 'stopped',
              })
            }
          },
        })

        poseSessionRef.current = poseSession

        const initResult = await poseSession.initialize({ signal: runAbortController.signal })
        const warmupResult = await poseSession.warmUp(videoElement, {
          signal: runAbortController.signal,
        })

        const initialLoopSnapshot = poseSession.startInferenceLoop(videoElement, {
          signal: runAbortController.signal,
          maxBufferSize: 12,
          pauseWhenHidden: true,
          landmarkFilter: selectedTrackingProfile.landmarkFilter,
          onFrame: (frameContract: FrameContract, snapshot: LoopSnapshot) => {
            const maskWidth = frameContract.segmentationMaskWidth || frameContract.maskDimensions?.width
            const maskHeight = frameContract.segmentationMaskHeight || frameContract.maskDimensions?.height
            const isMeasureProfile = selectedTrackingProfile.id === TRACKING_PROFILE_IDS.measure
            const overlayState = overlayControllerRef.current?.getState?.() ?? {
              overlayEnabled: false,
              silhouetteEnabled: false,
              maskOverlayEnabled: false,
              overlayStats: { ...OVERLAY_STATS_INITIAL },
            }
            const anyOverlayActive = overlayState.overlayEnabled || overlayState.silhouetteEnabled || overlayState.maskOverlayEnabled
            const needsMaskPixels = isMeasureProfile || overlayState.maskOverlayEnabled || overlayState.silhouetteEnabled
            const maskPixels = needsMaskPixels ? resolveMaskPixels(frameContract.segmentationMask) : null

            // Overlay 렌더링: overlay가 하나라도 켜져 있을 때만 데이터 갱신/드로우 수행.
            // overlay 전부 off이면 setMaskPixels, setSilhouetteData, drawFrame 호출을 건너뛰어
            // syncCanvas + clearRect + overlay data 계산 비용을 제거한다.
            if (anyOverlayActive) {
              if (overlayState.maskOverlayEnabled) {
                overlayControllerRef.current?.setMaskPixels?.(maskPixels, maskWidth as number, maskHeight as number)
              } else {
                overlayControllerRef.current?.setMaskPixels?.(null, 0, 0)
              }

              if (overlayState.silhouetteEnabled) {
                const landmarks = frameContract.filteredLandmarks?.normalized
                const silhouetteOverlayData = computeSilhouetteOverlayData(maskPixels, maskWidth as number | undefined, maskHeight as number | undefined, landmarks)
                overlayControllerRef.current?.setSilhouetteData?.(silhouetteOverlayData)
              } else {
                overlayControllerRef.current?.setSilhouetteData?.(null)
              }

              overlayControllerRef.current?.drawFrame?.(frameContract, snapshot, selectedTrackingProfile.overlayLandmarkSource)
            }

            // QualityGate evaluation
            const verdict: QualityGateVerdict = evaluateFrame({
              rawLandmarks: frameContract.rawLandmarks?.normalized,
              filteredLandmarks: frameContract.filteredLandmarks?.normalized,
              segmentationMask: frameContract.segmentationMask,
              maskTimestampMs: frameContract.maskTimestampMs,
              segmentationMaskWidth: maskWidth,
              segmentationMaskHeight: maskHeight,
              videoElement: videoRef.current,
              videoWidth: videoRef.current?.videoWidth,
              videoHeight: videoRef.current?.videoHeight,
              gradeCap: qualityGateGradeCapRef.current ?? undefined,
              frameTimestampMs: frameContract.timestampMs || performance.now(),
              frameAgeMs: frameContract.frameAgeMs,
            })

            dispatchQualityGate({
              type: QUALITY_GATE_ACTION_TYPES.VERDICT,
              verdict,
            })

            // Quality hint border: overlay off이면 표시되지 않으므로 갱신 불필요
            if (anyOverlayActive) {
              overlayControllerRef.current?.setQualityHint?.(verdict)
            }

            // Body measurement (1Hz, LITE_MEASURE mode)
            const measureNow = performance.now()
            const measureThrottled = measureNow - measurementLastAtRef.current >= MEASUREMENT_INTERVAL_MS

            if (isMeasureProfile && !verdict.passed && measureThrottled) {
              const gateState = qualityGateStateRef.current
              if (gateState.userInputRecommended && !measurementUserInputFiredRef.current) {
                measurementUserInputFiredRef.current = true
                setMeasurementUserInputRequired(true)
                setMeasurementProvenance(MEASUREMENT_PROVENANCES.user_only)
                // I-4: user_only fallback provenance 카운트
                provenanceTotalRef.current += 1
                provenanceCountsRef.current[MEASUREMENT_PROVENANCES.user_only] =
                  (provenanceCountsRef.current[MEASUREMENT_PROVENANCES.user_only] || 0) + 1
                // I-3: clear stale auto results on user_only fallback
                setMeasurementResult(null)
                setMeasurementSmoothed(null)
                setMeasurementStable(false)
                setMeasurementSmoothingInfo(null)
                measurementSmootherRef.current = createMeasurementSmoother()
                appendEvent({
                  type: 'event',
                  event: BODY_MEASUREMENT_EVENTS.userInputRequired,
                  ts: new Date().toISOString(),
                  reason: 'quality_gate_reject_user_input_recommended',
                  measurement_provenance: MEASUREMENT_PROVENANCES.user_only,
                  lastAttemptedPath: measurementLastPathRef.current,
                  consecutiveRejectCount: gateState.consecutiveRejectCount,
                })
              }
            }

            if (
              isMeasureProfile &&
              verdict.passed &&
              measureThrottled
            ) {
              measurementLastAtRef.current = measureNow
              measurementUserInputFiredRef.current = false

              // E3-03b: 정면 어깨 너비 갱신 + side pose 감지
              const landmarks = frameContract.filteredLandmarks?.normalized ?? null
              if (landmarks && landmarks.length > 12) {
                const lShoulder = landmarks[11]
                const rShoulder = landmarks[12]
                if (lShoulder && rShoulder) {
                  frontalShoulderWidthRef.current = Math.abs(lShoulder.x - rShoulder.x)
                }
                const sideSignals = detectSidePose({
                  landmarks,
                  frontalShoulderWidth: frontalShoulderWidthRef.current,
                })
                if (sideSignals.isSide && maskPixels && maskWidth && maskHeight) {
                  // 측면 감지 시 depth 추출: 실루엣 너비를 depth로 사용
                  const chestYNorm = landmarks[11] && landmarks[12] ? (landmarks[11].y + landmarks[12].y) / 2 : NaN
                  const hipYNorm = landmarks[23] && landmarks[24] ? (landmarks[23].y + landmarks[24].y) / 2 : NaN
                  const waistYNorm = Number.isFinite(chestYNorm) && Number.isFinite(hipYNorm)
                    ? chestYNorm + (hipYNorm - chestYNorm) * (1 - WAIST_Y_INTERPOLATION_RATIO)
                    : NaN
                  const chestBounds = Number.isFinite(chestYNorm)
                    ? extractSilhouetteBounds(maskPixels, maskWidth, maskHeight, chestYNorm) : null
                  const hipBounds = Number.isFinite(hipYNorm)
                    ? extractSilhouetteBounds(maskPixels, maskWidth, maskHeight, hipYNorm) : null
                  const waistBounds = Number.isFinite(waistYNorm)
                    ? extractSilhouetteBounds(maskPixels, maskWidth, maskHeight, waistYNorm) : null

                  // pixel 너비를 cm으로 변환: height pixel 대비 비율 * userHeightCm
                  const headY = landmarks[0]?.y ?? 0
                  const footY = Math.max(landmarks[27]?.y ?? 0, landmarks[28]?.y ?? 0)
                  const heightPxNorm = footY - headY
                  const heightCm = userHeightCmRef.current || 170
                  const pxToCm = heightPxNorm > 0.01 ? heightCm / heightPxNorm : 0

                  const chestDepth = chestBounds ? (chestBounds.right - chestBounds.left) * pxToCm : null
                  const waistDepth = waistBounds ? (waistBounds.right - waistBounds.left) * pxToCm : null
                  const hipDepth = hipBounds ? (hipBounds.right - hipBounds.left) * pxToCm : null

                  if (chestDepth || waistDepth || hipDepth) {
                    sideMeasurementDataRef.current = {
                      chest_depth_cm: chestDepth,
                      waist_depth_cm: waistDepth,
                      hip_depth_cm: hipDepth,
                      timestamp_ms: performance.now(),
                    }
                  }
                }
              }

              const measureInput: MeasurementInputRaw = {
                filteredLandmarks: landmarks,
                rawLandmarks: frameContract.rawLandmarks?.normalized ?? null,
                segmentationMask: maskPixels,
                maskTimestampMs: frameContract.maskTimestampMs,
                frameTimestampMs: frameContract.timestampMs || performance.now(),
                segmentationMaskWidth: maskWidth,
                segmentationMaskHeight: maskHeight,
                videoWidth: videoRef.current?.videoWidth,
                videoHeight: videoRef.current?.videoHeight,
                userHeightCm: userHeightCmRef.current,
                userWeightKg: userWeightKgRef.current,
                qualityGateVerdict: verdict,
                sideMeasurementData: sideMeasurementDataRef.current,
              }

              const { result, userInputRequired, pathInfo, provenance } = measureBody(measureInput)

              if (pathInfo && pathInfo.method !== measurementLastPathRef.current) {
                measurementLastPathRef.current = pathInfo.method
                const pathEvent: RuntimeEvent = {
                  type: 'event',
                  event: BODY_MEASUREMENT_EVENTS.pathSelected,
                  ts: new Date().toISOString(),
                  method: pathInfo.method,
                  grade: pathInfo.grade,
                  reason: pathInfo.reason || null,
                  confidencePenalty: pathInfo.confidencePenalty,
                }
                appendEvent(pathEvent)
                measurementPathHistoryRef.current = [
                  pathEvent,
                  ...measurementPathHistoryRef.current,
                ].slice(0, 30)
              }

              setMeasurementPathInfo(pathInfo)

              if (userInputRequired) {
                setMeasurementUserInputRequired(true)
                setMeasurementProvenance(provenance)
                // I-4: user_only fallback provenance 카운트
                provenanceTotalRef.current += 1
                provenanceCountsRef.current[provenance] =
                  (provenanceCountsRef.current[provenance] || 0) + 1
                // I-3: clear stale auto results on user_only fallback
                setMeasurementResult(null)
                setMeasurementSmoothed(null)
                setMeasurementStable(false)
                setMeasurementSmoothingInfo(null)
                measurementSmootherRef.current = createMeasurementSmoother()
                appendEvent({
                  type: 'event',
                  event: BODY_MEASUREMENT_EVENTS.userInputRequired,
                  ts: new Date().toISOString(),
                  reason: pathInfo?.reason || 'no_auto_measurement_path',
                  measurement_provenance: provenance,
                  lastAttemptedPath: pathInfo?.method || null,
                })
              } else {
                setMeasurementUserInputRequired(false)
              }

              if (result) {
                setMeasurementResult(result)
                setMeasurementProvenance(provenance)

                // I-4: 서비스 지표 — auto 측정 성공 시점 기록
                lastGoodMeasurementTsRef.current = performance.now()
                provenanceTotalRef.current += 1
                provenanceCountsRef.current[provenance] = (provenanceCountsRef.current[provenance] || 0) + 1
                // I-4: core field 이력 (CV% 계산용, 최대 30개)
                const coreSnapshot: Record<string, number> = {}
                for (const field of CORE_FIELDS) {
                  const v = result[field as keyof MeasurementResult]
                  if (typeof v === 'number' && Number.isFinite(v)) {
                    coreSnapshot[field] = v
                  }
                }
                coreFieldValuesRef.current = [
                  coreSnapshot,
                  ...coreFieldValuesRef.current,
                ].slice(0, 30)

                const smoothResult: MeasurementSmoothResult | null =
                  measurementSmootherRef.current.push(result as unknown as Record<string, unknown>)
                if (smoothResult) {
                  setMeasurementSmoothed(smoothResult.smoothed as unknown as MeasurementResult)
                  setMeasurementStable(smoothResult.stable)
                  setMeasurementSmoothingInfo({
                    windowSize: smoothResult.windowSize,
                    currentSize: smoothResult.currentSize,
                    stable: smoothResult.stable,
                  })
                }

                measurementHistoryRef.current = [
                  {
                    method: result.measurement_method,
                    grade: result.accuracy_grade,
                    confidence: result.confidence_score,
                    ts: result.timestamp_ms,
                  },
                  ...measurementHistoryRef.current,
                ].slice(0, 30)

                // K-6: 확장 7필드 포함
                const extendedFields: Record<string, number | null> = {}
                for (const field of EXTENDED_MEASUREMENT_FIELDS) {
                  extendedFields[field] = result[field as keyof MeasurementResult] as number | null ?? null
                }
                appendEvent({
                  type: 'event',
                  event: BODY_MEASUREMENT_EVENTS.computed,
                  ts: new Date().toISOString(),
                  measurement_method: result.measurement_method,
                  accuracy_grade: result.accuracy_grade,
                  confidence_score: result.confidence_score,
                  shoulder_width_cm: result.shoulder_width_cm,
                  chest_circumference_cm: result.chest_circumference_cm,
                  waist_circumference_cm: result.waist_circumference_cm,
                  hip_circumference_cm: result.hip_circumference_cm,
                  height_cm: result.height_cm,
                  arm_length_left_cm: result.arm_length_left_cm,
                  arm_length_right_cm: result.arm_length_right_cm,
                  inseam_left_cm: result.inseam_left_cm,
                  inseam_right_cm: result.inseam_right_cm,
                  torso_length_cm: result.torso_length_cm,
                  neck_to_hip_cm: result.neck_to_hip_cm,
                  ...extendedFields,
                  measurement_provenance: provenance,
                  stable: smoothResult?.stable ?? false,
                  smoothingWindowSize: smoothResult?.windowSize ?? 0,
                })
              }
            }

            // Throttled verdict log
            const now = performance.now()
            const shouldLogVerdict =
              !verdict.passed ||
              now - qualityGateLogAtRef.current >= GATE_LOG_INTERVAL_MS

            if (shouldLogVerdict) {
              qualityGateLogAtRef.current = now
              appendEvent({
                type: 'event',
                event: QUALITY_GATE_EVENTS.evaluated,
                ts: new Date().toISOString(),
                passed: verdict.passed,
                grade: verdict.grade,
                gradeCap: verdict.gradeCap,
                rejectReasons: verdict.rejectReasons,
                warnings: verdict.warnings,
                confidence: verdict.confidence,
                timestampMs: verdict.timestampMs,
              })
            }

            qualityGateVerdictHistoryRef.current = [
              { passed: verdict.passed, grade: verdict.grade, ts: verdict.timestampMs },
              ...qualityGateVerdictHistoryRef.current,
            ].slice(0, 60)

            if (now - loopUiUpdatedAtRef.current < 120) {
              return
            }

            loopUiUpdatedAtRef.current = now
            setLoopSnapshot(snapshot)

            const normalizedSample = createLandmarkSample(
              frameContract.rawLandmarks?.normalized,
              frameContract.filteredLandmarks?.normalized,
            )
            const worldSample = createLandmarkSample(
              frameContract.rawLandmarks?.world,
              frameContract.filteredLandmarks?.world,
            )

            setLatestFrameContract({
              contractVersion: frameContract.contractVersion,
              frameIndex: frameContract.frameIndex,
              timestamp: frameContract.timestamp,
              timestampMs: frameContract.timestampMs,
              source: frameContract.source,
              videoTimeSec: frameContract.videoTimeSec,
              normalizedLandmarkCount: frameContract.normalizedLandmarkCount,
              worldLandmarkCount: frameContract.worldLandmarkCount,
              rawNormalizedLandmarkCount: frameContract.rawNormalizedLandmarkCount,
              rawWorldLandmarkCount: frameContract.rawWorldLandmarkCount,
              segmentationMaskAvailable: frameContract.segmentationMaskAvailable,
              segmentationMaskRetained: frameContract.segmentationMaskRetained,
              segmentationMaskPolicy: frameContract.segmentationMaskPolicy,
              maskTimestampMs: frameContract.maskTimestampMs,
              maskDimensions: frameContract.maskDimensions,
              segmentationMaskWidth: frameContract.segmentationMaskWidth,
              segmentationMaskHeight: frameContract.segmentationMaskHeight,
              frameAgeMs: frameContract.frameAgeMs,
              filterSummary: frameContract.filterSummary,
              sample: {
                normalized: normalizedSample,
                world: worldSample,
              },
              trackingProfileId: selectedTrackingProfile.id,
            })
          },
          onDuplicateFrame: () => {
            const now = performance.now()
            if (now - loopUiUpdatedAtRef.current < 200) {
              return
            }

            loopUiUpdatedAtRef.current = now
            setLoopSnapshot(poseSession.getLoopSnapshot())
          },
        })

        setLoopSnapshot(initialLoopSnapshot)
        startQualityGateTick()
        loopStarted = true

        const startupDurationMs = performance.now() - harnessStartedAtMs
        const runtimeClass = resolveRuntimeClass()
        const initGoalMet = startupDurationMs < PERFORMANCE_TARGETS.initDurationMs

        setMetrics({
          resolution,
          frameRate: cameraResult.actual.frameRate,
          gradeCap: cameraResult.actual.gradeCap,
          usingFallback: cameraResult.usingFallback,
          requestedProfile: cameraResult.selectedProfile?.label || '-',
          selectedProfile: provenance.actualProfileLabel || cameraResult.selectedProfile?.label || '-',
          cameraRequestDurationMs,
          previewAttachDurationMs,
          poseInitDurationMs: initResult.durationMs,
          poseInitDelegate: initResult.options?.baseOptions?.delegate || 'UNKNOWN',
          initDurationMs: initResult.durationMs,
          warmupDurationMs: warmupResult.durationMs,
          startupDurationMs,
          initGoalMs: PERFORMANCE_TARGETS.initDurationMs,
          initGoalMet,
          retryCount: retryCountRef.current,
          runtimeClass,
          fpsTargets: {
            mobile: PERFORMANCE_TARGETS.mobileFps,
            desktop: PERFORMANCE_TARGETS.desktopFps,
          },
          processedFrames: warmupResult.processedFrames,
          successfulFrames: warmupResult.successfulFrames,
          validContractFrames: warmupResult.validContractFrames,
          outputs: warmupResult.outputs,
          loopContractVersion: POSE_LITE_FRAME_CONTRACT_VERSION,
          landmarkFilter: initialLoopSnapshot.landmarkFilter,
          segmentationMaskPolicy: POSE_LITE_SEGMENTATION_MASK_POLICY,
          trackingProfile: {
            id: selectedTrackingProfile.id,
            label: selectedTrackingProfile.label,
            overlayLandmarkSource: selectedTrackingProfile.overlayLandmarkSource,
            landmarkFilterEnabled: selectedTrackingProfile.landmarkFilter.enabled,
          },
          cameraProvenance: provenance,
          sessionRecoveryPolicy: {
            cleanupOrder: SESSION_CLEANUP_ORDER,
            restart: POSE_SESSION_RESTART_POLICY,
          },
        })
      } catch (error: unknown) {
        const startFailure = !recoveryInProgressRef.current && (!(error instanceof Error) || error.name !== 'AbortError')
        const cameraFailure = startFailure ? resolveCameraFailure(error) : null

        if (startFailure && !cameraRequestCompleted) {
          appendEvent({
            type: 'event',
            event: 'CAMERA_REQUEST_FAILED',
            ts: new Date().toISOString(),
            trigger,
            errorCode: cameraFailure!.code,
            errorName: cameraFailure!.errorName,
            stateBefore: CAMERA_SESSION_STATE.REQUESTING,
            stateAfter: CAMERA_SESSION_STATE.FAILED,
          })
        }

        if (!recoveryInProgressRef.current) {
          const wasAborted = error instanceof Error && error.name === 'AbortError'
          runCleanupSequence({
            reason: wasAborted ? 'START_ABORTED' : 'START_FAILED',
            loopStopReason: wasAborted ? 'START_ABORTED' : 'START_FAILED',
            stateBefore: cameraRequestCompleted
              ? CAMERA_SESSION_STATE.READY
              : CAMERA_SESSION_STATE.REQUESTING,
            stateAfter:
              wasAborted
                ? CAMERA_SESSION_STATE.STOPPED
                : CAMERA_SESSION_STATE.FAILED,
            emitCleanupEvent: !wasAborted,
            emitTracksStoppedEvent: false,
            clearOverlayReason: 'START_FAILED',
          })
        }

        if (startFailure && cameraFailure) {
          setErrorMessage(cameraFailure.message)
          setCameraState(CAMERA_SESSION_STATE.FAILED)
          setPosePhase(POSE_LITE_PHASES.failed)
          setPoseMessage(cameraFailure.message)
        }

        setIsRunning(false)
        setOverlayStats({ ...OVERLAY_STATS_INITIAL })
      } finally {
        if (runAbortControllerRef.current === runAbortController) {
          runAbortControllerRef.current = null
        }

        if (!loopStarted) {
          setIsRunning(false)
        }
      }
    },
    [
      appendEvent,
      attachStreamMonitor,
      cameraState,
      dispatchQualityGate,
      isRunning,
      runCleanupSequence,
      startQualityGateTick,
      stopQualityGateTick,
      trackingProfileId,
    ],
  )

  const changeTrackingProfile = useCallback(
    (nextProfileId: string) => {
      if (isRunning || nextProfileId === trackingProfileId) {
        return
      }

      const nextProfile = resolveTrackingProfile(nextProfileId)

      setTrackingProfileId(nextProfileId)
      appendEvent({
        type: 'event',
        event: 'TRACKING_PROFILE_SELECTED',
        ts: new Date().toISOString(),
        profileId: nextProfile.id,
        profileLabel: nextProfile.label,
        overlayLandmarkSource: nextProfile.overlayLandmarkSource,
        landmarkFilterEnabled: nextProfile.landmarkFilter.enabled,
      })
    },
    [appendEvent, isRunning, trackingProfileId],
  )

  useEffect(() => {
    const handlePageHide = () => {
      const stateBefore = cameraState
      const { stoppedTrackCount } = runCleanupSequence({
        reason: 'PAGE_LEAVE',
        loopStopReason: 'PAGE_LEAVE',
        stateBefore,
        stateAfter: CAMERA_SESSION_STATE.STOPPED,
        emitCleanupEvent: false,
        emitTracksStoppedEvent: false,
        recordLoopSnapshot: false,
        clearOverlayReason: 'PAGE_LEAVE',
      })

      appendEvent({
        type: 'event',
        event: SESSION_RECOVERY_EVENTS.pageLeaveCleanup,
        ts: new Date().toISOString(),
        reason: 'PAGE_LEAVE',
        stoppedTrackCount,
        stateBefore,
        stateAfter: CAMERA_SESSION_STATE.STOPPED,
      })
    }

    window.addEventListener('pagehide', handlePageHide)

    return () => {
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [appendEvent, cameraState, runCleanupSequence])

  useEffect(
    () => () => {
      stopQualityGateTick()
      overlayControllerRef.current?.clearOverlay?.({ reason: 'ROUTE_UNMOUNTED' })
      disposePoseSession()
      stopStream()
    },
    [disposePoseSession, stopQualityGateTick, stopStream],
  )

  const readinessItems = useMemo((): ReadinessItem[] => {
    const outputs: WarmupOutputs = metrics?.outputs ?? {
      normalizedLandmarks: false,
      worldLandmarks: false,
      segmentationMask: false,
    }

    const hasRawNormalized = latestFrameContract
      ? latestFrameContract.rawNormalizedLandmarkCount === 33
      : Boolean(outputs.normalizedLandmarks)
    const hasRawWorld = latestFrameContract
      ? latestFrameContract.rawWorldLandmarkCount === 33
      : Boolean(outputs.worldLandmarks)
    const hasFilteredNormalized = latestFrameContract
      ? latestFrameContract.normalizedLandmarkCount === 33
      : Boolean(outputs.normalizedLandmarks)
    const hasFilteredWorld = latestFrameContract
      ? latestFrameContract.worldLandmarkCount === 33
      : Boolean(outputs.worldLandmarks)
    const hasFilterSummary = Boolean(latestFrameContract?.filterSummary)
    const hasSegmentation = latestFrameContract
      ? Boolean(latestFrameContract.segmentationMaskAvailable)
      : Boolean(outputs.segmentationMask)
    const segmentationPolicyReady = latestFrameContract
      ? latestFrameContract.segmentationMaskPolicy === POSE_LITE_SEGMENTATION_MASK_POLICY
      : false
    const maskFreshnessReady = Number.isFinite(latestFrameContract?.maskTimestampMs)
    const maskDimensionsReady =
      Number.isFinite(latestFrameContract?.segmentationMaskWidth) &&
      Number.isFinite(latestFrameContract?.segmentationMaskHeight)

    return [
      {
        label: 'Raw landmarks(33)',
        ready: hasRawNormalized && hasRawWorld,
      },
      {
        label: 'Filtered landmarks(33)',
        ready: hasFilteredNormalized && hasFilteredWorld && hasFilterSummary,
      },
      {
        label: 'Segmentation mask',
        ready: hasSegmentation,
      },
      {
        label: 'Mask policy(raw passthrough)',
        ready: segmentationPolicyReady,
      },
      {
        label: 'Mask freshness metadata',
        ready: maskFreshnessReady,
      },
      {
        label: 'Mask dimensions metadata',
        ready: maskDimensionsReady,
      },
    ]
  }, [latestFrameContract, metrics])

  const performanceDiagnostics = useMemo((): PerformanceDiagnostics => {
    const averageFps = loopSnapshot?.averageFps
    const activeAverageFps = loopSnapshot?.activeAverageFps
    const instantFps = loopSnapshot?.instantFps
    const startupDurationMs = metrics?.startupDurationMs
    const runtimeClass = metrics?.runtimeClass || 'unknown'
    const selectedTrackingProfile = metrics?.trackingProfile || {
      id: trackingProfile.id,
      label: trackingProfile.label,
      overlayLandmarkSource: trackingProfile.overlayLandmarkSource,
      landmarkFilterEnabled: trackingProfile.landmarkFilter.enabled,
    }
    const mobileFpsPass =
      typeof activeAverageFps === 'number' && !Number.isNaN(activeAverageFps)
        ? activeAverageFps >= PERFORMANCE_TARGETS.mobileFps
        : null
    const desktopFpsPass =
      typeof activeAverageFps === 'number' && !Number.isNaN(activeAverageFps)
        ? activeAverageFps >= PERFORMANCE_TARGETS.desktopFps
        : null
    const initDurationPass =
      typeof startupDurationMs === 'number' && !Number.isNaN(startupDurationMs)
        ? startupDurationMs < PERFORMANCE_TARGETS.initDurationMs
        : null

    return {
      runtimeClass,
      trackingProfile: selectedTrackingProfile,
      averageFps,
      activeAverageFps,
      activeElapsedMs: loopSnapshot?.activeElapsedMs ?? null,
      instantFps,
      inferenceFailedFrames: loopSnapshot?.failedFrames ?? 0,
      retryCount,
      startupDurationMs,
      initDurationPass,
      mobileFpsPass,
      desktopFpsPass,
      activeFpsTarget:
        runtimeClass === 'mobile'
          ? PERFORMANCE_TARGETS.mobileFps
          : runtimeClass === 'desktop'
            ? PERFORMANCE_TARGETS.desktopFps
            : null,
      activeFpsPass:
        runtimeClass === 'mobile'
          ? mobileFpsPass
          : runtimeClass === 'desktop'
            ? desktopFpsPass
            : null,
    }
  }, [loopSnapshot, metrics, retryCount, trackingProfile])

  const qualityGateTaskLog = useMemo((): QualityGateTaskLog | null => {
    if (!qualityGateSnapshot) {
      return null
    }

    const verdictHistory = qualityGateVerdictHistoryRef.current
    const passCount = verdictHistory.filter((v) => v.passed).length
    const failCount = verdictHistory.length - passCount
    const rejectReasonCounts: Record<string, number> = {}
    if (qualityGateSnapshot.lastVerdict?.rejectReasons) {
      for (const reason of qualityGateSnapshot.lastVerdict.rejectReasons) {
        rejectReasonCounts[reason] = (rejectReasonCounts[reason] || 0) + 1
      }
    }

    return {
      state: qualityGateSnapshot.gateState,
      lastVerdict: qualityGateSnapshot.lastVerdict
        ? {
            passed: qualityGateSnapshot.lastVerdict.passed,
            grade: qualityGateSnapshot.lastVerdict.grade,
            gradeCap: qualityGateSnapshot.lastVerdict.gradeCap,
            rejectReasons: qualityGateSnapshot.lastVerdict.rejectReasons,
            warnings: qualityGateSnapshot.lastVerdict.warnings,
            confidence: qualityGateSnapshot.lastVerdict.confidence,
          }
        : null,
      verdictHistory: {
        total: verdictHistory.length,
        passCount,
        failCount,
        passRate: verdictHistory.length > 0 ? Number((passCount / verdictHistory.length).toFixed(3)) : null,
        topRejectReasons: rejectReasonCounts,
      },
      gateConfig: {
        staleThresholdMs: 1000,
        stablePassThreshold: 10,
        consecutiveRejectLimit: 3,
        tickIntervalMs: 1000,
        logIntervalMs: 1000,
      },
      transitionHistory: qualityGateTransitionHistoryRef.current,
      userInputRecommendationCount: qualityGateUserInputCountRef.current,
      stablePassCount: qualityGateSnapshot.stablePassCount,
      consecutiveRejectCount: qualityGateSnapshot.consecutiveRejectCount,
      userInputRecommended: qualityGateSnapshot.userInputRecommended,
    }
  }, [qualityGateSnapshot])

  const bodyMeasurementTaskLog = useMemo((): BodyMeasurementTaskLog | null => {
    if (!measurementResult && !measurementUserInputRequired) {
      return null
    }

    const history = measurementHistoryRef.current
    const avgConfidence = history.length > 0
      ? Number((history.reduce((s, h) => s + (h.confidence || 0), 0) / history.length).toFixed(3))
      : null
    const pathDistribution: Record<string, number> = {}
    for (const h of history) {
      const key = h.method ?? 'unknown'
      pathDistribution[key] = (pathDistribution[key] || 0) + 1
    }

    // I-4: provenance 분포
    const provenanceDistribution = { ...provenanceCountsRef.current }
    const total = provenanceTotalRef.current
    const userOnlyCount = provenanceDistribution[MEASUREMENT_PROVENANCES.user_only] || 0
    const userOnlyFallbackRate = total > 0 ? Number((userOnlyCount / total).toFixed(3)) : null

    // I-4: 마지막 유효 auto 결과 이후 경과 시간
    const lastGoodTs = lastGoodMeasurementTsRef.current
    const lastGoodMeasurementAgeMs = lastGoodTs !== null
      ? Math.round(performance.now() - lastGoodTs)
      : null

    // I-4: core 5필드 CV% (변동계수 = stddev/mean * 100)
    const fieldHistory = coreFieldValuesRef.current
    let coreFieldStability: Record<string, number> | null = null
    if (fieldHistory.length >= 3) {
      coreFieldStability = {}
      for (const field of CORE_FIELDS) {
        const values = fieldHistory
          .map(snap => snap[field])
          .filter((v): v is number => v !== undefined)
        if (values.length >= 3) {
          const mean = values.reduce((s, v) => s + v, 0) / values.length
          if (mean > 0) {
            const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length
            coreFieldStability[field] = Number(((Math.sqrt(variance) / mean) * 100).toFixed(2))
          }
        }
      }
      if (Object.keys(coreFieldStability).length === 0) {
        coreFieldStability = null
      }
    }

    // I-4: core 5필드 completeness (현재 결과 기준)
    let coreFieldCompleteness: number | null = null
    if (measurementResult) {
      let nonNull = 0
      for (const field of CORE_FIELDS) {
        const v = measurementResult[field as keyof MeasurementResult]
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          nonNull++
        }
      }
      coreFieldCompleteness = Number((nonNull / CORE_FIELDS.length).toFixed(2))
    }

    return {
      lastResult: measurementResult,
      smoothed: measurementSmoothed,
      stable: measurementStable,
      smoothingInfo: measurementSmoothingInfo,
      pathInfo: measurementPathInfo,
      userInputRequired: measurementUserInputRequired,
      provenance: measurementProvenance,
      measurementHistory: {
        count: history.length,
        averageConfidence: avgConfidence,
        pathDistribution,
      },
      pathSelectionHistory: measurementPathHistoryRef.current,
      userInput: {
        height_cm: userHeightCm,
        weight_kg: userWeightKg,
      },
      provenanceDistribution,
      userOnlyFallbackRate,
      lastGoodMeasurementAgeMs,
      coreFieldStability,
      coreFieldCompleteness,
    }
  }, [measurementResult, measurementSmoothed, measurementStable, measurementSmoothingInfo, measurementPathInfo, measurementUserInputRequired, measurementProvenance, userHeightCm, userWeightKg])

  return {
    previewFrameRef,
    videoRef,
    cameraState,
    posePhase,
    poseMessage,
    events,
    metrics,
    loopSnapshot,
    latestFrameContract,
    errorMessage,
    overlayEnabled,
    overlayStats,
    retryCount,
    isRunning,
    trackingProfileId,
    trackingProfile,
    defaultTaskLogId,
    readinessItems,
    performanceDiagnostics,
    qualityGateSnapshot,
    qualityGateTaskLog,
    startHarness,
    stopHarness,
    changeTrackingProfile,
    appendEvent,
    registerOverlayController,
    handleOverlayStateChange,
    sessionRecovery: {
      cleanupOrder: SESSION_CLEANUP_ORDER,
      restartPolicy: POSE_SESSION_RESTART_POLICY,
    },
    // Body measurement
    userHeightCm,
    userWeightKg,
    updateUserHeightCm,
    updateUserWeightKg,
    measurementResult,
    measurementSmoothed,
    measurementStable,
    measurementSmoothingInfo,
    measurementPathInfo,
    measurementUserInputRequired,
    measurementProvenance,
    bodyMeasurementTaskLog,
  }
}
