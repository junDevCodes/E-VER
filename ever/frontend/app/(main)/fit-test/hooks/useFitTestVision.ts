'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  CAMERA_FAILURE_CODE,
  CAMERA_SESSION_STATE,
  getCameraFailureMessage,
  requestCameraStream,
  stopCameraStream,
} from '@/lib/vision/camera'
import type { CameraFailureCode, OnAttemptPayload } from '@/lib/vision/camera'
import {
  POSE_LITE_EVENTS,
  POSE_LITE_PHASES,
  createPoseLiteSession,
} from '@/lib/vision/pose-lite-session'
import type {
  FrameContract,
  LoopSnapshot,
  PoseLiteSession,
  SegmentationMask,
} from '@/lib/vision/pose-lite-session'
import type {
  MeasurementResult,
  MeasurementInputRaw,
} from '@/lib/vision/body-measurement/contracts'
import { MEASUREMENT_PROVENANCES } from '@/lib/vision/body-measurement/constants'
import type { MeasurementProvenance } from '@/lib/vision/body-measurement/constants'
import type { MeasurementSmoother, SmootherOutput } from '@/lib/vision/body-measurement'
import type { QualityGateReducerAction, QualityGateVerdict } from '@/lib/vision/quality-gate/contracts'
import { createAbortError } from '@/lib/vision/errors'
import {
  evaluateFrame,
  reduceQualityGateState,
  createQualityGateState,
  QUALITY_GATE_ACTION_TYPES,
  GATE_TICK_INTERVAL_MS,
} from '@/lib/vision/quality-gate'
import type { QualityGateGrade } from '@/lib/vision/quality-gate'
import {
  BODY_MEASUREMENT_EVENTS,
  MAX_RUNTIME_EVENTS,
  MEASUREMENT_INTERVAL_MS,
  OVERLAY_STATS_INITIAL,
  PERFORMANCE_TARGETS,
  QUALITY_GATE_EVENTS,
  TRACKING_PROFILE_IDS,
  resolveDefaultTaskLogId,
  resolveTrackingProfile,
} from '@/app/vision-harness/constants'
import type { OverlayStats, TrackingProfile } from '@/app/vision-harness/constants'
import { measureBody, createMeasurementSmoother } from '@/lib/vision/body-measurement'
import { extractSilhouetteBounds } from '@/lib/vision/body-measurement/silhouette-width'
import { LANDMARK, WAIST_Y_INTERPOLATION_RATIO } from '@/lib/vision/body-measurement/constants'
import { useSideCapture } from './useSideCapture'
import type { SideCaptureState } from './useSideCapture'
import type { OverlayController } from '../components/VisionOverlay'
import type {
  MeasurementPathInfo,
  MeasurementSmoothingInfo,
  QualityGateSnapshot,
  ReadinessItem,
  RuntimeEvent,
} from '@/app/vision-harness/hooks/useVisionHarness'

// ─── Types ───

export interface FitTestMetrics {
  resolution: string
  frameRate: number
  gradeCap: string
  usingFallback: boolean
  startupDurationMs: number
  cameraRequestDurationMs: number
  poseInitDurationMs: number
  warmupDurationMs: number
  retryCount: number
  runtimeClass: string
}

export interface FitTestLatestFrameContract {
  contractVersion: string
  frameIndex: number
  normalizedLandmarkCount: number
  worldLandmarkCount: number
  segmentationMaskAvailable: boolean
  trackingProfileId: string
}

export interface FitTestPerformanceDiagnostics {
  runtimeClass: string
  averageFps: number | undefined
  activeAverageFps: number | undefined
  instantFps: number | undefined
  inferenceFailedFrames: number
  retryCount: number
  startupDurationMs: number | undefined
  initDurationPass: boolean | null
  mobileFpsPass: boolean | null
  desktopFpsPass: boolean | null
  trackingProfile: {
    id: string
    label: string
    overlayLandmarkSource: string
    landmarkFilterEnabled: boolean
  }
}

export interface FitTestQualityGateTaskLog {
  state: string
  lastVerdict: {
    passed: boolean
    grade: string
    gradeCap: string
    rejectReasons: string[]
    warnings: string[]
    confidence: number
  } | null
  stablePassCount: number
  consecutiveRejectCount: number
  userInputRecommended: boolean
}

export interface FitTestBodyMeasurementTaskLog {
  lastResult: MeasurementResult | null
  smoothed: MeasurementResult | null
  stable: boolean
  smoothingInfo: MeasurementSmoothingInfo | null
  pathInfo: MeasurementPathInfo | null
  userInputRequired: boolean
  provenance: MeasurementProvenance | null
  userInput: {
    height_cm: number | null
    weight_kg: number | null
  }
}

export interface FitTestSessionRecovery {
  cleanupOrder: readonly string[]
  restartPolicy: {
    mode: string
  }
}

export interface UseFitTestVisionReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>
  cameraState: string
  posePhase: string
  poseMessage: string
  isRunning: boolean
  errorMessage: string
  retryCount: number

  events: RuntimeEvent[]
  appendEvent: (entry: RuntimeEvent) => void
  metrics: FitTestMetrics | null
  loopSnapshot: LoopSnapshot | null
  latestFrameContract: FitTestLatestFrameContract | null
  performanceDiagnostics: FitTestPerformanceDiagnostics
  readinessItems: ReadinessItem[]

  trackingProfileId: string
  trackingProfile: TrackingProfile
  defaultTaskLogId: string
  changeTrackingProfile: (id: string) => void

  overlayEnabled: boolean
  overlayStats: OverlayStats

  qualityGateSnapshot: QualityGateSnapshot | null
  qualityGateTaskLog: FitTestQualityGateTaskLog | null

  userHeightCm: number | null
  userWeightKg: number | null
  updateUserHeightCm: (value: string) => void
  updateUserWeightKg: (value: string) => void
  measurementResult: MeasurementResult | null
  measurementSmoothed: MeasurementResult | null
  measurementStable: boolean
  measurementSmoothingInfo: MeasurementSmoothingInfo | null
  measurementPathInfo: MeasurementPathInfo | null
  measurementUserInputRequired: boolean
  measurementProvenance: MeasurementProvenance | null
  bodyMeasurementTaskLog: FitTestBodyMeasurementTaskLog

  sessionRecovery: FitTestSessionRecovery
  startHarness: (trigger?: string) => Promise<void>
  stopHarness: () => void

  // Side capture (MP-1)
  sideCaptureState: SideCaptureState
  resetSideCapture: () => void

  registerOverlayController: (controller: OverlayController | null) => void
  handleOverlayStateChange: (state: { overlayEnabled: boolean; overlayStats: OverlayStats }) => void
}

// ─── Helpers ───

interface LandmarkCoordinate {
  x: number
  y: number
  z?: number
  visibility?: number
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
    const bounds = extractSilhouetteBounds(maskPixels!, maskWidth!, maskHeight!, yNorm)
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

function resolveRuntimeClass(): string {
  if (typeof navigator === 'undefined') return 'unknown'
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ? 'mobile' : 'desktop'
}

function isLoopSnapshot(value: unknown): value is LoopSnapshot {
  return Boolean(value) && typeof value === 'object'
}

function resolveMaskPixels(mask: SegmentationMask | null | undefined): Float32Array | Uint8Array | null {
  if (!mask) return null
  if (mask instanceof Uint8Array || mask instanceof Float32Array) return mask
  if (typeof mask.getAsFloat32Array === 'function') {
    try { return mask.getAsFloat32Array() } catch { /* fall through */ }
  }
  if (typeof mask.getAsUint8Array === 'function') {
    try { return mask.getAsUint8Array() } catch { /* fall through */ }
  }
  if (typeof mask.length === 'number' && typeof mask[0] === 'number') {
    return Uint8Array.from(Array.from({ length: mask.length }, (_, index) => mask[index] ?? 0))
  }
  return null
}

async function attachStreamToVideo(
  videoElement: HTMLVideoElement | null,
  stream: MediaStream,
  signal?: AbortSignal,
): Promise<void> {
  if (!videoElement) throw new Error('video element missing')
  videoElement.srcObject = stream
  videoElement.muted = true
  videoElement.playsInline = true

  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }

    const onAbort = () => {
      videoElement.removeEventListener('loadeddata', onLoaded)
      reject(createAbortError())
    }

    const onLoaded = () => {
      signal?.removeEventListener('abort', onAbort)
      videoElement.play().then(resolve).catch(resolve)
    }

    videoElement.addEventListener('loadeddata', onLoaded, { once: true })
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

// ─── Hook ───

export function useFitTestVision(): UseFitTestVisionReturn {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const poseSessionRef = useRef<PoseLiteSession | null>(null)
  const runAbortControllerRef = useRef<AbortController | null>(null)

  // Side capture (MP-1)
  const sideCapture = useSideCapture()
  const processSideFrame = sideCapture.processSideFrame
  const getSideMeasurementData = sideCapture.getSideMeasurementData
  const resetSideCapture = sideCapture.reset
  const frontalShoulderWidthRef = useRef<number | null>(null)

  // Camera
  const [cameraState, setCameraState] = useState<string>(CAMERA_SESSION_STATE.IDLE)
  const [posePhase, setPosePhase] = useState<string>(POSE_LITE_PHASES.idle)
  const [poseMessage, setPoseMessage] = useState<string>('')
  const [isRunning, setIsRunning] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const retryCountRef = useRef(0)

  // Tracking profile
  const [trackingProfileId, setTrackingProfileId] = useState<string>(TRACKING_PROFILE_IDS.measure)
  const trackingProfile = useMemo(() => resolveTrackingProfile(trackingProfileId), [trackingProfileId])
  const defaultTaskLogId = useMemo(() => resolveDefaultTaskLogId(trackingProfileId), [trackingProfileId])

  // Events
  const [events, setEvents] = useState<RuntimeEvent[]>([])
  const appendEvent = useCallback((entry: RuntimeEvent) => {
    setEvents((prev) => [entry, ...prev].slice(0, MAX_RUNTIME_EVENTS))
  }, [])

  // Metrics
  const [metrics, setMetrics] = useState<FitTestMetrics | null>(null)
  const [loopSnapshot, setLoopSnapshot] = useState<LoopSnapshot | null>(null)
  const [latestFrameContract, setLatestFrameContract] = useState<FitTestLatestFrameContract | null>(null)
  const loopUiUpdatedAtRef = useRef(0)

  // Overlay
  const overlayControllerRef = useRef<OverlayController | null>(null)
  const [overlayEnabled, setOverlayEnabled] = useState(false)
  const [overlayStats, setOverlayStats] = useState<OverlayStats>({ ...OVERLAY_STATS_INITIAL })

  const registerOverlayController = useCallback((controller: OverlayController | null) => {
    overlayControllerRef.current = controller || null
  }, [])

  const handleOverlayStateChange = useCallback((state: { overlayEnabled: boolean; overlayStats: OverlayStats }) => {
    setOverlayEnabled(state.overlayEnabled)
    setOverlayStats(state.overlayStats)
  }, [])

  // QualityGate
  const qualityGateStateRef = useRef(createQualityGateState())
  const qualityGateGradeCapRef = useRef<QualityGateGrade | null>(null)
  const qualityGateLogAtRef = useRef(0)
  const qualityGateTickRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [qualityGateSnapshot, setQualityGateSnapshot] = useState<QualityGateSnapshot | null>(null)

  const dispatchQualityGate = useCallback((action: QualityGateReducerAction) => {
    const nextState = reduceQualityGateState(qualityGateStateRef.current, action)
    qualityGateStateRef.current = nextState

    setQualityGateSnapshot({
      gateState: nextState.gateState,
      lastVerdict: nextState.lastVerdict ?? null,
      stablePassCount: nextState.stablePassCount,
      consecutiveRejectCount: nextState.consecutiveRejectCount,
      userInputRecommended: nextState.userInputRecommended,
      recommendedAction: nextState.recommendedAction ?? 'none',
    })
  }, [])

  const startQualityGateTick = useCallback(() => {
    if (qualityGateTickRef.current) return
    qualityGateTickRef.current = setInterval(() => {
      dispatchQualityGate({ type: QUALITY_GATE_ACTION_TYPES.TICK, timestampMs: performance.now() })
    }, GATE_TICK_INTERVAL_MS)
  }, [dispatchQualityGate])

  const stopQualityGateTick = useCallback(() => {
    if (qualityGateTickRef.current) {
      clearInterval(qualityGateTickRef.current)
      qualityGateTickRef.current = null
    }
  }, [])

  // Body measurement
  const [userHeightCm, setUserHeightCm] = useState<number | null>(null)
  const [userWeightKg, setUserWeightKg] = useState<number | null>(null)
  const userHeightCmRef = useRef<number | null>(null)
  const userWeightKgRef = useRef<number | null>(null)
  const [measurementResult, setMeasurementResult] = useState<MeasurementResult | null>(null)
  const [measurementSmoothed, setMeasurementSmoothed] = useState<MeasurementResult | null>(null)
  const [measurementStable, setMeasurementStable] = useState(false)
  const [measurementSmoothingInfo, setMeasurementSmoothingInfo] = useState<MeasurementSmoothingInfo | null>(null)
  const [measurementPathInfo, setMeasurementPathInfo] = useState<MeasurementPathInfo | null>(null)
  const [measurementUserInputRequired, setMeasurementUserInputRequired] = useState(false)
  const [measurementProvenance, setMeasurementProvenance] = useState<MeasurementProvenance | null>(null)
  const measurementSmootherRef = useRef<MeasurementSmoother>(createMeasurementSmoother())
  const measurementLastAtRef = useRef(0)
  const measurementLastPathRef = useRef<string | null>(null)
  const measurementUserInputFiredRef = useRef(false)

  const updateUserHeightCm = useCallback((value: string) => {
    const parsed = value === '' ? null : parseFloat(value)
    const valid = parsed !== null && Number.isFinite(parsed) && parsed >= 100 && parsed <= 250 ? parsed : null
    setUserHeightCm(value === '' ? null : parsed)
    userHeightCmRef.current = valid
  }, [])

  const updateUserWeightKg = useCallback((value: string) => {
    const parsed = value === '' ? null : parseFloat(value)
    const valid = parsed !== null && Number.isFinite(parsed) && parsed >= 20 && parsed <= 300 ? parsed : null
    setUserWeightKg(value === '' ? null : parsed)
    userWeightKgRef.current = valid
  }, [])

  // Cleanup helpers
  const stopStream = useCallback(() => {
    stopCameraStream(streamRef.current)
    streamRef.current = null
  }, [])

  const disposePoseSession = useCallback(() => {
    if (poseSessionRef.current) {
      poseSessionRef.current.dispose()
      poseSessionRef.current = null
    }
  }, [])

  // ─── stopHarness ───

  const stopHarness = useCallback(() => {
    runAbortControllerRef.current?.abort()
    runAbortControllerRef.current = null
    stopQualityGateTick()
    disposePoseSession()
    stopStream()
    resetSideCapture()
    setCameraState(CAMERA_SESSION_STATE.STOPPED)
    setPosePhase(POSE_LITE_PHASES.stopped)
    setPoseMessage('')
    setIsRunning(false)
  }, [disposePoseSession, resetSideCapture, stopQualityGateTick, stopStream])

  // ─── startHarness ───

  const startHarness = useCallback(
    async (trigger: string = 'INIT') => {
      if (isRunning || cameraState === CAMERA_SESSION_STATE.REQUESTING) return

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

      setErrorMessage('')
      setMetrics(null)
      setEvents([])
      setLoopSnapshot(null)
      setLatestFrameContract(null)
      setQualityGateSnapshot(null)
      qualityGateStateRef.current = createQualityGateState()
      qualityGateLogAtRef.current = 0
      qualityGateGradeCapRef.current = null
      measurementSmootherRef.current = createMeasurementSmoother()
      resetSideCapture()
      frontalShoulderWidthRef.current = null
      measurementLastAtRef.current = 0
      measurementLastPathRef.current = null
      measurementUserInputFiredRef.current = false
      setMeasurementResult(null)
      setMeasurementSmoothed(null)
      setMeasurementStable(false)
      setMeasurementSmoothingInfo(null)
      setMeasurementPathInfo(null)
      setMeasurementUserInputRequired(false)
      stopQualityGateTick()

      // Clean up previous session
      disposePoseSession()
      stopStream()

      const runAbortController = new AbortController()
      runAbortControllerRef.current = runAbortController

      let loopStarted = false

      try {
        setIsRunning(true)
        setCameraState(CAMERA_SESSION_STATE.REQUESTING)
        setPosePhase(POSE_LITE_PHASES.idle)
        setPoseMessage('카메라 세션을 요청하는 중입니다.')

        appendEvent({
          type: 'event',
          event: 'CAMERA_REQUEST_STARTED',
          ts: new Date().toISOString(),
          trigger,
          trackingProfileId: selectedTrackingProfile.id,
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
        await attachStreamToVideo(videoRef.current, cameraResult.stream, runAbortController.signal)

        const videoElement = videoRef.current!
        qualityGateGradeCapRef.current = cameraResult.actual.gradeCap as QualityGateGrade
        setCameraState(CAMERA_SESSION_STATE.READY)

        appendEvent({
          type: 'event',
          event: 'CAMERA_STREAM_READY',
          ts: new Date().toISOString(),
          resolution: cameraResult.actual.label,
          frameRate: cameraResult.actual.frameRate,
          gradeCap: cameraResult.actual.gradeCap,
        })

        // Create pose session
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
            }
          },
        })

        poseSessionRef.current = poseSession

        const initResult = await poseSession.initialize({ signal: runAbortController.signal })
        const warmupResult = await poseSession.warmUp(videoElement, {
          signal: runAbortController.signal,
        })

        const isMeasureProfile = selectedTrackingProfile.id === TRACKING_PROFILE_IDS.measure

        const initialLoopSnapshot = poseSession.startInferenceLoop(videoElement, {
          signal: runAbortController.signal,
          maxBufferSize: 12,
          pauseWhenHidden: true,
          landmarkFilter: selectedTrackingProfile.landmarkFilter,
          onFrame: (frameContract: FrameContract, snapshot: LoopSnapshot) => {
            const maskWidth = frameContract.segmentationMaskWidth || frameContract.maskDimensions?.width
            const maskHeight = frameContract.segmentationMaskHeight || frameContract.maskDimensions?.height
            const overlayState = overlayControllerRef.current?.getState?.() ?? {
              overlayEnabled: false,
              silhouetteEnabled: false,
              maskOverlayEnabled: false,
              overlayStats: { ...OVERLAY_STATS_INITIAL },
            }
            const anyOverlayActive = overlayState.overlayEnabled || overlayState.silhouetteEnabled || overlayState.maskOverlayEnabled
            const needsMaskPixels = isMeasureProfile || overlayState.maskOverlayEnabled || overlayState.silhouetteEnabled
            const maskPixels = needsMaskPixels ? resolveMaskPixels(frameContract.segmentationMask) : null

            // Overlay rendering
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

            // Side capture: every frame, update frontal shoulder width + detect side pose (MP-1)
            {
              const scLandmarks = frameContract.filteredLandmarks?.normalized
              if (scLandmarks && scLandmarks.length >= 29) {
                // 정면에서 어깨 너비 업데이트 (side detection의 frontalShoulderWidth 기준)
                const lSh = scLandmarks[LANDMARK.LEFT_SHOULDER]
                const rSh = scLandmarks[LANDMARK.RIGHT_SHOULDER]
                if (lSh && rSh && Number.isFinite(lSh.x) && Number.isFinite(rSh.x)) {
                  const curWidth = Math.abs(lSh.x - rSh.x)
                  // 정면일 때만 업데이트 (정면: 어깨 너비 > 0.12 normalized)
                  if (curWidth > 0.12 && (!frontalShoulderWidthRef.current || curWidth > frontalShoulderWidthRef.current * 0.8)) {
                    frontalShoulderWidthRef.current = curWidth
                  }
                }
              }

              processSideFrame({
                landmarks: scLandmarks ?? null,
                segmentationMask: maskPixels,
                maskWidth: maskWidth as number || 0,
                maskHeight: maskHeight as number || 0,
                userHeightCm: userHeightCmRef.current,
                frontalShoulderWidth: frontalShoulderWidthRef.current,
              })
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

            // Quality hint border on overlay
            if (anyOverlayActive) {
              overlayControllerRef.current?.setQualityHint?.(verdict)
            }

            // Body measurement (throttled 1Hz, measure mode only)
            const measureNow = performance.now()
            const measureThrottled = measureNow - measurementLastAtRef.current >= MEASUREMENT_INTERVAL_MS

            if (isMeasureProfile && !verdict.passed && measureThrottled) {
              const gateState = qualityGateStateRef.current
              if (gateState.userInputRecommended && !measurementUserInputFiredRef.current) {
                measurementUserInputFiredRef.current = true
                setMeasurementUserInputRequired(true)
                setMeasurementProvenance(MEASUREMENT_PROVENANCES.user_only)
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
                })
              }
            }

            if (isMeasureProfile && verdict.passed && measureThrottled) {
              measurementLastAtRef.current = measureNow
              measurementUserInputFiredRef.current = false

              const landmarks = frameContract.filteredLandmarks?.normalized ?? null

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
                sideMeasurementData: getSideMeasurementData(),
              }

              const { result, userInputRequired, pathInfo, provenance } = measureBody(measureInput)

              if (pathInfo && pathInfo.method !== measurementLastPathRef.current) {
                measurementLastPathRef.current = pathInfo.method
                appendEvent({
                  type: 'event',
                  event: BODY_MEASUREMENT_EVENTS.pathSelected,
                  ts: new Date().toISOString(),
                  method: pathInfo.method,
                  grade: pathInfo.grade,
                })
              }

              setMeasurementPathInfo(pathInfo)

              if (userInputRequired) {
                setMeasurementUserInputRequired(true)
                setMeasurementProvenance(provenance)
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
                })
              } else {
                setMeasurementUserInputRequired(false)
              }

              if (result) {
                setMeasurementResult(result)
                setMeasurementProvenance(provenance)

                const smoothResult: SmootherOutput | null =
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
                  stable: smoothResult?.stable ?? false,
                })
              }
            }

            // Throttled verdict log
            const now = performance.now()
            if (!verdict.passed || now - qualityGateLogAtRef.current >= 3000) {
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
              })
            }

            // Throttled UI update
            if (now - loopUiUpdatedAtRef.current < 120) return
            loopUiUpdatedAtRef.current = now
            setLoopSnapshot(snapshot)

            setLatestFrameContract({
              contractVersion: frameContract.contractVersion,
              frameIndex: frameContract.frameIndex,
              normalizedLandmarkCount: frameContract.normalizedLandmarkCount,
              worldLandmarkCount: frameContract.worldLandmarkCount,
              segmentationMaskAvailable: frameContract.segmentationMaskAvailable,
              trackingProfileId: selectedTrackingProfile.id,
            })
          },
          onDuplicateFrame: () => {
            const now = performance.now()
            if (now - loopUiUpdatedAtRef.current < 200) return
            loopUiUpdatedAtRef.current = now
            setLoopSnapshot(poseSession.getLoopSnapshot())
          },
        })

        setLoopSnapshot(initialLoopSnapshot)
        startQualityGateTick()
        loopStarted = true

        const startupDurationMs = performance.now() - harnessStartedAtMs
        const runtimeClass = resolveRuntimeClass()

        setMetrics({
          resolution: cameraResult.actual.label,
          frameRate: cameraResult.actual.frameRate,
          gradeCap: cameraResult.actual.gradeCap,
          usingFallback: cameraResult.usingFallback,
          startupDurationMs,
          cameraRequestDurationMs,
          poseInitDurationMs: initResult.durationMs,
          warmupDurationMs: warmupResult.durationMs,
          retryCount: retryCountRef.current,
          runtimeClass,
        })
      } catch (error: unknown) {
        if (!(error instanceof Error) || error.name !== 'AbortError') {
          const code =
            error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
              ? error.code
              : CAMERA_FAILURE_CODE.UNKNOWN
          const failureCode = Object.values(CAMERA_FAILURE_CODE).includes(code as CameraFailureCode)
            ? code as CameraFailureCode
            : CAMERA_FAILURE_CODE.UNKNOWN
          const message = error instanceof Error && error.message ? error.message : getCameraFailureMessage(failureCode)
          setErrorMessage(message)
          setCameraState(CAMERA_SESSION_STATE.FAILED)
          setPosePhase(POSE_LITE_PHASES.failed)
          setPoseMessage(message)

          appendEvent({
            type: 'event',
            event: 'CAMERA_REQUEST_FAILED',
            ts: new Date().toISOString(),
            errorCode: code,
          })
        }

        disposePoseSession()
        stopStream()
        setIsRunning(false)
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
      cameraState,
      dispatchQualityGate,
      disposePoseSession,
      isRunning,
      getSideMeasurementData,
      processSideFrame,
      resetSideCapture,
      startQualityGateTick,
      stopQualityGateTick,
      stopStream,
      sideCapture,
      trackingProfileId,
    ],
  )

  const changeTrackingProfile = useCallback(
    (nextProfileId: string) => {
      if (isRunning || nextProfileId === trackingProfileId) return
      setTrackingProfileId(nextProfileId)
    },
    [isRunning, trackingProfileId],
  )

  // Cleanup on unmount
  useEffect(
    () => () => {
      stopQualityGateTick()
      disposePoseSession()
      stopStream()
    },
    [disposePoseSession, stopQualityGateTick, stopStream],
  )

  // Performance diagnostics (derived)
  const performanceDiagnostics = useMemo(() => {
    const fps = loopSnapshot?.activeAverageFps ?? loopSnapshot?.averageFps
    const startup = metrics?.startupDurationMs
    return {
      runtimeClass: metrics?.runtimeClass || 'unknown',
      averageFps: loopSnapshot?.averageFps,
      activeAverageFps: loopSnapshot?.activeAverageFps,
      instantFps: loopSnapshot?.instantFps,
      inferenceFailedFrames: loopSnapshot?.failedFrames ?? 0,
      retryCount,
      startupDurationMs: startup,
      initDurationPass: startup != null ? startup < PERFORMANCE_TARGETS.initDurationMs : null,
      mobileFpsPass: fps != null ? fps >= PERFORMANCE_TARGETS.mobileFps : null,
      desktopFpsPass: fps != null ? fps >= PERFORMANCE_TARGETS.desktopFps : null,
      trackingProfile: {
        id: trackingProfile.id,
        label: trackingProfile.label,
        overlayLandmarkSource: trackingProfile.overlayLandmarkSource,
        landmarkFilterEnabled: trackingProfile.landmarkFilter.enabled,
      },
    }
  }, [loopSnapshot, metrics, retryCount, trackingProfile])

  const readinessItems = useMemo(() => [
    { label: 'Camera', ready: cameraState === CAMERA_SESSION_STATE.READY },
    { label: 'Pose', ready: posePhase === POSE_LITE_PHASES.running },
    { label: 'Landmarks', ready: (latestFrameContract?.normalizedLandmarkCount ?? 0) === 33 },
    { label: 'Segmentation', ready: Boolean(latestFrameContract?.segmentationMaskAvailable) },
    { label: 'Gate', ready: qualityGateSnapshot?.gateState === 'pass' },
  ], [cameraState, posePhase, latestFrameContract, qualityGateSnapshot])

  const sessionRecovery = useMemo(() => ({
    cleanupOrder: ['STOP_INFERENCE_LOOP', 'DISPOSE_POSE_SESSION', 'STOP_CAMERA_STREAM'],
    restartPolicy: { mode: 'REINITIALIZE_ON_EACH_START' },
  }), [])

  const qualityGateTaskLog = useMemo(() => {
    if (!qualityGateSnapshot) return null
    return {
      state: qualityGateSnapshot.gateState,
      lastVerdict: qualityGateSnapshot.lastVerdict ? {
        passed: qualityGateSnapshot.lastVerdict.passed,
        grade: qualityGateSnapshot.lastVerdict.grade,
        gradeCap: qualityGateSnapshot.lastVerdict.gradeCap,
        rejectReasons: qualityGateSnapshot.lastVerdict.rejectReasons,
        warnings: qualityGateSnapshot.lastVerdict.warnings,
        confidence: qualityGateSnapshot.lastVerdict.confidence,
      } : null,
      stablePassCount: qualityGateSnapshot.stablePassCount,
      consecutiveRejectCount: qualityGateSnapshot.consecutiveRejectCount,
      userInputRecommended: qualityGateSnapshot.userInputRecommended,
    }
  }, [qualityGateSnapshot])

  const bodyMeasurementTaskLog = useMemo(() => ({
    lastResult: measurementResult,
    smoothed: measurementSmoothed,
    stable: measurementStable,
    smoothingInfo: measurementSmoothingInfo,
    pathInfo: measurementPathInfo,
    userInputRequired: measurementUserInputRequired,
    provenance: measurementProvenance,
    userInput: { height_cm: userHeightCm, weight_kg: userWeightKg },
  }), [
    measurementResult, measurementSmoothed, measurementStable,
    measurementSmoothingInfo, measurementPathInfo,
    measurementUserInputRequired, measurementProvenance,
    userHeightCm, userWeightKg,
  ])

  return {
    videoRef,
    cameraState,
    posePhase,
    poseMessage,
    isRunning,
    errorMessage,
    retryCount,
    events,
    appendEvent,
    metrics,
    loopSnapshot,
    latestFrameContract,
    performanceDiagnostics,
    readinessItems,
    trackingProfileId,
    trackingProfile,
    defaultTaskLogId,
    changeTrackingProfile,
    overlayEnabled,
    overlayStats,
    qualityGateSnapshot,
    qualityGateTaskLog,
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
    sessionRecovery,
    startHarness,
    stopHarness,
    sideCaptureState: sideCapture.state,
    resetSideCapture,
    registerOverlayController,
    handleOverlayStateChange,
  }
}
