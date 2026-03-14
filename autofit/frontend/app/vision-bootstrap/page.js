'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  CAMERA_FAILURE_CODE,
  CAMERA_SESSION_STATE,
  getCameraFailureMessage,
  requestCameraStream,
  stopCameraStream,
} from '../../lib/vision/camera'
import {
  POSE_LITE_EVENTS,
  POSE_LITE_FILTER_DEFAULTS,
  POSE_LITE_FRAME_CONTRACT_VERSION,
  POSE_LITE_PHASES,
  POSE_LITE_SEGMENTATION_MASK_POLICY,
  createPoseLiteSession,
} from '../../lib/vision/pose-lite-session'
import styles from './page.module.css'

const CAMERA_LABELS = {
  [CAMERA_SESSION_STATE.IDLE]: '대기',
  [CAMERA_SESSION_STATE.REQUESTING]: '권한 요청',
  [CAMERA_SESSION_STATE.READY]: '프리뷰 준비',
  [CAMERA_SESSION_STATE.FAILED]: '실패',
  [CAMERA_SESSION_STATE.STOPPED]: '중지',
}

const POSE_LABELS = {
  [POSE_LITE_PHASES.idle]: '대기',
  [POSE_LITE_PHASES.loadingFileset]: 'WASM 로드',
  [POSE_LITE_PHASES.creatingLandmarker]: 'Pose Lite 생성',
  [POSE_LITE_PHASES.ready]: '준비 완료',
  [POSE_LITE_PHASES.warmingUp]: 'Warm-up',
  [POSE_LITE_PHASES.running]: '연속 추론 중',
  [POSE_LITE_PHASES.failed]: '실패',
  [POSE_LITE_PHASES.stopped]: '중지',
}

const POSE_OVERLAY_EVENTS = Object.freeze({
  toggled: 'POSE_OVERLAY_TOGGLED',
  frameRendered: 'POSE_OVERLAY_FRAME_RENDERED',
  cleared: 'POSE_OVERLAY_CLEARED',
})

const POSE_OVERLAY_SEGMENTS = Object.freeze([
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

const OVERLAY_MIN_VISIBILITY = 0.35
const OVERLAY_EVENT_THROTTLE_MS = 500

const PERFORMANCE_TARGETS = Object.freeze({
  initDurationMs: 5000,
  mobileFps: 30,
  desktopFps: 60,
})

const OVERLAY_STATS_INITIAL = Object.freeze({
  frameIndex: null,
  renderedLandmarkCount: 0,
  renderedSegmentCount: 0,
  renderDurationMs: 0,
})

const TRACKING_PROFILE_IDS = Object.freeze({
  live: 'LITE_LIVE',
  measure: 'LITE_MEASURE',
})

const LITE_LIVE_LANDMARK_FILTER = Object.freeze({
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

const LITE_MEASURE_LANDMARK_FILTER = Object.freeze({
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

const TRACKING_PROFILES = Object.freeze({
  [TRACKING_PROFILE_IDS.live]: Object.freeze({
    id: TRACKING_PROFILE_IDS.live,
    shortLabel: 'LIVE',
    label: 'Lite Live',
    description: '응답성 우선(raw overlay, filter bypass)',
    overlayLandmarkSource: 'raw',
    landmarkFilter: LITE_LIVE_LANDMARK_FILTER,
    defaultTaskId: 'E1-07-RECOVERY-LIVE',
  }),
  [TRACKING_PROFILE_IDS.measure]: Object.freeze({
    id: TRACKING_PROFILE_IDS.measure,
    shortLabel: 'MEASURE',
    label: 'Lite Measure',
    description: '측정 안정성 우선(filtered overlay, 1-Euro on)',
    overlayLandmarkSource: 'filtered',
    landmarkFilter: LITE_MEASURE_LANDMARK_FILTER,
    defaultTaskId: 'E1-07-RECOVERY-MEASURE',
  }),
})

const TRACKING_PROFILE_OPTIONS = Object.freeze([
  TRACKING_PROFILES[TRACKING_PROFILE_IDS.live],
  TRACKING_PROFILES[TRACKING_PROFILE_IDS.measure],
])

const SESSION_RECOVERY_EVENTS = Object.freeze({
  recoveryTriggered: 'SESSION_RECOVERY_TRIGGERED',
  cleanupStarted: 'SESSION_CLEANUP_STARTED',
  cleanupCompleted: 'SESSION_CLEANUP_COMPLETED',
  pageLeaveCleanup: 'PAGE_LEAVE_CLEANUP',
})

const SESSION_CLEANUP_ORDER = Object.freeze([
  'STOP_INFERENCE_LOOP',
  'CLEAR_OVERLAY',
  'DISPOSE_POSE_SESSION',
  'STOP_CAMERA_STREAM',
])

const POSE_SESSION_RESTART_POLICY = Object.freeze({
  mode: 'REINITIALIZE_ON_EACH_START',
  reason: 'avoid stale runtime state between retries',
})

function resolveTrackingProfile(profileId) {
  return TRACKING_PROFILES[profileId] || TRACKING_PROFILES[TRACKING_PROFILE_IDS.live]
}

function resolveDefaultTaskLogId(profileId) {
  return resolveTrackingProfile(profileId).defaultTaskId
}

function createAbortError() {
  const error = new Error('The operation was aborted.')
  error.name = 'AbortError'
  return error
}

function formatMs(value) {
  if (typeof value !== 'number') {
    return '-'
  }

  return `${value.toFixed(1)}ms`
}

function formatFps(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '-'
  }

  return `${value.toFixed(1)} fps`
}

function formatFilterCoordinates(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    return '-'
  }

  return coordinates.join(', ')
}

function createLandmarkSample(rawLandmarks, filteredLandmarks) {
  const raw = Array.isArray(rawLandmarks) ? rawLandmarks[0] : null
  const filtered = Array.isArray(filteredLandmarks) ? filteredLandmarks[0] : null

  if (!raw || !filtered) {
    return null
  }

  const toFixedNumber = (value) => (Number.isFinite(value) ? Number(value.toFixed(6)) : null)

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
      z: Number.isFinite(raw.z) && Number.isFinite(filtered.z) ? toFixedNumber(filtered.z - raw.z) : null,
    },
  }
}

function resolveOverlayLandmarks(frameContract, overlayLandmarkSource = 'filtered') {
  if (overlayLandmarkSource === 'raw') {
    return Array.isArray(frameContract?.rawLandmarks?.normalized) ? frameContract.rawLandmarks.normalized : []
  }

  if (Array.isArray(frameContract?.filteredLandmarks?.normalized)) {
    return frameContract.filteredLandmarks.normalized
  }

  return Array.isArray(frameContract?.normalizedLandmarks) ? frameContract.normalizedLandmarks : []
}

function formatPass(value) {
  if (typeof value !== 'boolean') {
    return '-'
  }

  return value ? 'pass' : 'fail'
}

function resolveRuntimeClass() {
  if (typeof navigator === 'undefined') {
    return 'unknown'
  }

  const userAgent = navigator.userAgent || ''
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)
  return isMobile ? 'mobile' : 'desktop'
}

function resolveLoopState(loopSnapshot) {
  if (loopSnapshot?.isPaused) {
    return 'paused'
  }

  if (loopSnapshot?.isRunning) {
    return 'running'
  }

  return 'stopped'
}

function resolveLandmarkVisibility(landmark) {
  if (Number.isFinite(landmark?.visibility)) {
    return landmark.visibility
  }

  if (Number.isFinite(landmark?.presence)) {
    return landmark.presence
  }

  return 1
}

function createCoverTransform(viewportWidth, viewportHeight, sourceWidth, sourceHeight) {
  const scale = Math.max(viewportWidth / sourceWidth, viewportHeight / sourceHeight)
  const renderWidth = sourceWidth * scale
  const renderHeight = sourceHeight * scale

  return {
    renderWidth,
    renderHeight,
    offsetX: (viewportWidth - renderWidth) / 2,
    offsetY: (viewportHeight - renderHeight) / 2,
  }
}

function projectLandmarkToViewport(landmark, transform) {
  if (!Number.isFinite(landmark?.x) || !Number.isFinite(landmark?.y)) {
    return null
  }

  return {
    x: landmark.x * transform.renderWidth + transform.offsetX,
    y: landmark.y * transform.renderHeight + transform.offsetY,
    visibility: resolveLandmarkVisibility(landmark),
  }
}

function summarizeRuntimeEvent(entry) {
  if (entry.event === 'CAMERA_REQUEST_STARTED') {
    return `${entry.trigger || 'INIT'} · ${entry.stateBefore || '-'} -> ${entry.stateAfter || '-'}`
  }

  if (entry.event === 'RESOLUTION_NEGOTIATION_ATTEMPT') {
    return `attempt ${entry.attempt} · ${entry.requested || '-'} @ ${entry.frameRate || '-'}fps`
  }

  if (entry.event === 'RESOLUTION_NEGOTIATION_FALLBACK') {
    const errorNameSuffix = entry.errorName ? ` (${entry.errorName})` : ''
    return `attempt ${entry.attempt} fallback · ${entry.errorCode || 'UNKNOWN'}${errorNameSuffix}`
  }

  if (entry.event === 'CAMERA_STREAM_READY') {
    return `${entry.resolution || '-'} @ ${entry.frameRate || '-'}fps · cap ${entry.gradeCap || '-'} · fallback ${entry.usingFallback ? 'yes' : 'no'}`
  }

  if (entry.event === 'CAMERA_REQUEST_FAILED') {
    const errorNameSuffix = entry.errorName ? ` (${entry.errorName})` : ''
    return `${entry.errorCode || 'UNKNOWN'}${errorNameSuffix} · ${entry.stateBefore || '-'} -> ${entry.stateAfter || '-'}`
  }

  if (entry.event === 'TRACKS_STOPPED') {
    return `tracks ${entry.stoppedTrackCount ?? 0} · ${entry.stateBefore || '-'} -> ${entry.stateAfter || '-'}`
  }

  if (entry.event === 'TRACKING_PROFILE_SELECTED') {
    return `${entry.profileLabel || entry.profileId || '-'} · overlay ${entry.overlayLandmarkSource || '-'} · filter ${entry.landmarkFilterEnabled ? 'on' : 'off'}`
  }

  if (entry.event === POSE_LITE_EVENTS.loopStarted && entry.landmarkFilter) {
    const filter = entry.landmarkFilter
    if (!filter.enabled) {
      return '1-Euro off · raw landmark passthrough'
    }

    return `1-Euro minCutoff ${filter.minCutoff} · beta ${filter.beta} · dCutoff ${filter.dCutoff}`
  }

  if (entry.event === POSE_OVERLAY_EVENTS.toggled) {
    const toggleSeqSuffix = Number.isFinite(entry.toggleSeq) ? ` · seq ${entry.toggleSeq}` : ''
    return `overlay ${entry.overlayEnabled ? 'on' : 'off'}${toggleSeqSuffix} · trigger ${entry.trigger || 'unknown'}`
  }

  if (entry.event === POSE_OVERLAY_EVENTS.frameRendered) {
    return `landmarks ${entry.renderedLandmarkCount} · segments ${entry.renderedSegmentCount} · ${formatMs(entry.renderDurationMs)}`
  }

  if (entry.event === POSE_OVERLAY_EVENTS.cleared) {
    const toggleSeqSuffix = Number.isFinite(entry.toggleSeq) ? ` · seq ${entry.toggleSeq}` : ''
    return `overlay cleared · ${entry.reason || 'MANUAL_CLEAR'}${toggleSeqSuffix}`
  }

  if (entry.event === POSE_LITE_EVENTS.frameFailed) {
    const failedFrames = entry.loopSnapshot?.failedFrames
    const failedSuffix = Number.isFinite(failedFrames) ? ` · failed ${failedFrames}` : ''
    return `${entry.code || 'POSE_FRAME_FAILED'}${failedSuffix} · ${entry.message || 'inference failed'}`
  }

  if (entry.event === SESSION_RECOVERY_EVENTS.recoveryTriggered) {
    const errorNameSuffix = entry.errorName ? ` (${entry.errorName})` : ''
    return `${entry.reason || 'RUNTIME_EXCEPTION'} · ${entry.errorCode || 'UNKNOWN'}${errorNameSuffix} · ${entry.stateBefore || '-'} -> ${entry.stateAfter || '-'}`
  }

  if (entry.event === SESSION_RECOVERY_EVENTS.cleanupStarted) {
    return `${entry.reason || 'UNKNOWN'} · steps ${entry.cleanupStepCount || 0} · ${entry.stateBefore || '-'} -> ${entry.stateAfter || '-'}`
  }

  if (entry.event === SESSION_RECOVERY_EVENTS.cleanupCompleted) {
    return `${entry.reason || 'UNKNOWN'} · stopped tracks ${entry.stoppedTrackCount ?? 0} · policy ${entry.poseSessionRestartPolicy || '-'}`
  }

  if (entry.event === SESSION_RECOVERY_EVENTS.pageLeaveCleanup) {
    return `route leave cleanup · stopped tracks ${entry.stoppedTrackCount ?? 0}`
  }

  if (entry.durationMs) {
    return `duration ${formatMs(entry.durationMs)}`
  }

  if (entry.loopSnapshot) {
    return `frames ${entry.loopSnapshot.processedFrames} · dup ${entry.loopSnapshot.duplicateFramesSkipped}`
  }

  if (entry.resolution) {
    return entry.resolution
  }

  if (entry.message) {
    return entry.message
  }

  return entry.phase || 'state update'
}

function normalizeTaskId(value) {
  if (typeof value !== 'string') {
    return ''
  }

  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
}

async function ensureDirectoryPermission(directoryHandle) {
  if (!directoryHandle) {
    return false
  }

  if (typeof directoryHandle.queryPermission === 'function') {
    const currentPermission = await directoryHandle.queryPermission({ mode: 'readwrite' })
    if (currentPermission === 'granted') {
      return true
    }
  }

  if (typeof directoryHandle.requestPermission === 'function') {
    const requestedPermission = await directoryHandle.requestPermission({ mode: 'readwrite' })
    return requestedPermission === 'granted'
  }

  return false
}

function resolveCameraFailure(error) {
  const code = error?.code || CAMERA_FAILURE_CODE.UNKNOWN

  return {
    code,
    errorName: error?.errorName || error?.name || null,
    message: error?.message || getCameraFailureMessage(code),
  }
}

async function attachStreamToVideo(videoElement, stream, signal) {
  if (!videoElement) {
    throw new Error('웹캠 프리뷰 엘리먼트를 찾을 수 없습니다.')
  }

  videoElement.srcObject = stream
  videoElement.muted = true
  videoElement.playsInline = true

  if (signal?.aborted) {
    throw createAbortError()
  }

  await new Promise((resolve, reject) => {
    const cleanup = () => {
      videoElement.removeEventListener('loadedmetadata', handleLoadedMetadata)
      videoElement.removeEventListener('error', handleError)
      signal?.removeEventListener('abort', handleAbort)
    }

    const handleAbort = () => {
      cleanup()
      reject(createAbortError())
    }

    const handleError = () => {
      cleanup()
      reject(new Error('웹캠 프리뷰 로드에 실패했습니다.'))
    }

    const handleLoadedMetadata = async () => {
      cleanup()

      try {
        await videoElement.play()
        resolve()
      } catch (error) {
        reject(error)
      }
    }

    signal?.addEventListener('abort', handleAbort, { once: true })
    videoElement.addEventListener('loadedmetadata', handleLoadedMetadata, { once: true })
    videoElement.addEventListener('error', handleError, { once: true })

    if (videoElement.readyState >= HTMLMediaElement.HAVE_METADATA) {
      handleLoadedMetadata()
    }
  })
}

export default function VisionBootstrapPage() {
  const previewFrameRef = useRef(null)
  const videoRef = useRef(null)
  const overlayCanvasRef = useRef(null)
  const streamRef = useRef(null)
  const poseSessionRef = useRef(null)
  const runAbortControllerRef = useRef(null)
  const loopUiUpdatedAtRef = useRef(0)
  const overlayUiUpdatedAtRef = useRef(0)
  const overlayRenderEventAtRef = useRef(0)
  const overlayEnabledRef = useRef(false)
  const overlayToggleSeqRef = useRef(0)
  const retryCountRef = useRef(0)
  const streamMonitorCleanupRef = useRef(null)
  const recoveryInProgressRef = useRef(false)

  const [cameraState, setCameraState] = useState(CAMERA_SESSION_STATE.IDLE)
  const [posePhase, setPosePhase] = useState(POSE_LITE_PHASES.idle)
  const [poseMessage, setPoseMessage] = useState('Pose Lite 세션 대기 중')
  const [events, setEvents] = useState([])
  const [metrics, setMetrics] = useState(null)
  const [loopSnapshot, setLoopSnapshot] = useState(null)
  const [latestFrameContract, setLatestFrameContract] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [overlayEnabled, setOverlayEnabled] = useState(false)
  const [overlayStats, setOverlayStats] = useState(OVERLAY_STATS_INITIAL)
  const [retryCount, setRetryCount] = useState(0)
  const [trackingProfileId, setTrackingProfileId] = useState(TRACKING_PROFILE_IDS.live)
  const [taskLogId, setTaskLogId] = useState(resolveDefaultTaskLogId(TRACKING_PROFILE_IDS.live))
  const [logDirectoryHandle, setLogDirectoryHandle] = useState(null)
  const [logDirectoryName, setLogDirectoryName] = useState('미선택')
  const [logSaveMessage, setLogSaveMessage] = useState('')
  const [isRunning, setIsRunning] = useState(false)

  const trackingProfile = useMemo(() => resolveTrackingProfile(trackingProfileId), [trackingProfileId])
  const defaultTaskLogId = useMemo(() => resolveDefaultTaskLogId(trackingProfileId), [trackingProfileId])

  const appendEvent = useCallback((entry) => {
    setEvents((previous) => [entry, ...previous])
  }, [])

  const syncOverlayCanvas = useCallback(() => {
    const frameElement = previewFrameRef.current
    const canvas = overlayCanvasRef.current

    if (!frameElement || !canvas) {
      return null
    }

    const width = Math.max(1, Math.round(frameElement.clientWidth))
    const height = Math.max(1, Math.round(frameElement.clientHeight))
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    const canvasWidth = Math.max(1, Math.round(width * dpr))
    const canvasHeight = Math.max(1, Math.round(height * dpr))

    if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
      canvas.width = canvasWidth
      canvas.height = canvasHeight
    }

    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`

    const context = canvas.getContext('2d')
    if (!context) {
      return null
    }

    context.setTransform(dpr, 0, 0, dpr, 0, 0)

    return {
      context,
      width,
      height,
    }
  }, [])

  const clearOverlayCanvas = useCallback(
    ({
      reason = 'MANUAL_CLEAR',
      emitEvent = false,
      renderSkippedWhenOff = false,
      overlayEnabledValue = overlayEnabledRef.current,
      stateBefore,
      stateAfter,
      loopState,
      toggleSeq,
    } = {}) => {
      const canvasState = syncOverlayCanvas()
      if (!canvasState) {
        return false
      }

      canvasState.context.clearRect(0, 0, canvasState.width, canvasState.height)

      if (emitEvent) {
        appendEvent({
          type: 'event',
          event: POSE_OVERLAY_EVENTS.cleared,
          ts: new Date().toISOString(),
          overlayEnabled: overlayEnabledValue,
          reason,
          overlayCleared: true,
          renderSkippedWhenOff,
          stateBefore,
          stateAfter,
          loopState,
          ...(Number.isFinite(toggleSeq) ? { toggleSeq } : {}),
        })
      }

      return true
    },
    [appendEvent, syncOverlayCanvas],
  )

  const drawOverlayFrame = useCallback(
    (frameContract, loopStateSnapshot, overlayLandmarkSource = 'filtered') => {
      const canvasState = syncOverlayCanvas()
      if (!canvasState) {
        return
      }

      const { context, width, height } = canvasState
      context.clearRect(0, 0, width, height)

      if (!overlayEnabledRef.current) {
        return
      }

      const landmarks = resolveOverlayLandmarks(frameContract, overlayLandmarkSource)

      if (landmarks.length === 0) {
        return
      }

      const renderStartedAt = performance.now()
      const videoElement = videoRef.current
      const sourceWidth = Math.max(1, videoElement?.videoWidth || width)
      const sourceHeight = Math.max(1, videoElement?.videoHeight || height)
      const coverTransform = createCoverTransform(width, height, sourceWidth, sourceHeight)
      const points = landmarks.map((landmark) => projectLandmarkToViewport(landmark, coverTransform))

      let renderedSegmentCount = 0
      context.strokeStyle = 'rgba(127, 233, 197, 0.9)'
      context.lineWidth = 2
      context.lineCap = 'round'
      context.lineJoin = 'round'

      POSE_OVERLAY_SEGMENTS.forEach(([fromIndex, toIndex]) => {
        const from = points[fromIndex]
        const to = points[toIndex]

        if (!from || !to) {
          return
        }

        if (from.visibility < OVERLAY_MIN_VISIBILITY || to.visibility < OVERLAY_MIN_VISIBILITY) {
          return
        }

        renderedSegmentCount += 1
        context.beginPath()
        context.moveTo(from.x, from.y)
        context.lineTo(to.x, to.y)
        context.stroke()
      })

      let renderedLandmarkCount = 0
      points.forEach((point) => {
        if (!point || point.visibility < OVERLAY_MIN_VISIBILITY) {
          return
        }

        renderedLandmarkCount += 1
        context.beginPath()
        context.fillStyle = 'rgba(251, 248, 236, 0.96)'
        context.strokeStyle = 'rgba(39, 82, 72, 0.92)'
        context.lineWidth = 1.4
        context.arc(point.x, point.y, 3.2, 0, Math.PI * 2)
        context.fill()
        context.stroke()
      })

      const renderDurationMs = performance.now() - renderStartedAt
      const now = performance.now()

      if (now - overlayUiUpdatedAtRef.current >= 120) {
        overlayUiUpdatedAtRef.current = now
        setOverlayStats({
          frameIndex: frameContract.frameIndex,
          renderedLandmarkCount,
          renderedSegmentCount,
          renderDurationMs,
        })
      }

      if (
        overlayRenderEventAtRef.current === 0 ||
        now - overlayRenderEventAtRef.current >= OVERLAY_EVENT_THROTTLE_MS
      ) {
        overlayRenderEventAtRef.current = now
        appendEvent({
          type: 'event',
          event: POSE_OVERLAY_EVENTS.frameRendered,
          ts: new Date().toISOString(),
          overlayEnabled: true,
          renderedLandmarkCount,
          renderedSegmentCount,
          renderDurationMs: Number(renderDurationMs.toFixed(2)),
          frameIndex: frameContract.frameIndex,
          loopState: resolveLoopState(loopStateSnapshot),
          landmarkSource: overlayLandmarkSource,
        })
      }
    },
    [appendEvent, syncOverlayCanvas],
  )

  const toggleOverlay = useCallback(() => {
    const nextOverlayEnabled = !overlayEnabled
    const stateBefore = overlayEnabled ? 'on' : 'off'
    const stateAfter = nextOverlayEnabled ? 'on' : 'off'
    const loopStateSnapshot = poseSessionRef.current?.getLoopSnapshot() || loopSnapshot
    const loopState = resolveLoopState(loopStateSnapshot)
    const toggleSeq = overlayToggleSeqRef.current + 1

    overlayToggleSeqRef.current = toggleSeq
    overlayEnabledRef.current = nextOverlayEnabled
    setOverlayEnabled(nextOverlayEnabled)
    overlayRenderEventAtRef.current = 0

    appendEvent({
      type: 'event',
      event: POSE_OVERLAY_EVENTS.toggled,
      ts: new Date().toISOString(),
      overlayEnabled: nextOverlayEnabled,
      trigger: 'USER_TOGGLE',
      stateBefore,
      stateAfter,
      loopState,
      toggleSeq,
    })

    if (nextOverlayEnabled) {
      syncOverlayCanvas()
      return
    }

    clearOverlayCanvas({
      reason: 'TOGGLE_OFF',
      emitEvent: true,
      renderSkippedWhenOff: true,
      overlayEnabledValue: false,
      stateBefore,
      stateAfter,
      loopState,
      toggleSeq,
    })
    setOverlayStats({ ...OVERLAY_STATS_INITIAL })
  }, [appendEvent, clearOverlayCanvas, loopSnapshot, overlayEnabled, syncOverlayCanvas])

  const changeTrackingProfile = useCallback(
    (nextProfileId) => {
      if (isRunning || nextProfileId === trackingProfileId) {
        return
      }

      const nextProfile = resolveTrackingProfile(nextProfileId)
      const previousDefaultTaskId = resolveDefaultTaskLogId(trackingProfileId)

      setTrackingProfileId(nextProfileId)
      setTaskLogId((current) => (current === previousDefaultTaskId ? nextProfile.defaultTaskId : current))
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

  const detachStreamMonitor = useCallback(() => {
    if (typeof streamMonitorCleanupRef.current === 'function') {
      streamMonitorCleanupRef.current()
      streamMonitorCleanupRef.current = null
    }
  }, [])

  const stopStream = useCallback(() => {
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
    } = {}) => {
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

      let stoppedSnapshot = null
      if (poseSessionRef.current) {
        stoppedSnapshot = poseSessionRef.current.stopInferenceLoop(loopStopReason)
        if (recordLoopSnapshot) {
          setLoopSnapshot(stoppedSnapshot)
        }
      }

      const activeLoopSnapshot =
        stoppedSnapshot ||
        (poseSessionRef.current?.getLoopSnapshot ? poseSessionRef.current.getLoopSnapshot() : null)

      clearOverlayCanvas({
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
    [appendEvent, clearOverlayCanvas, disposePoseSession, stopStream],
  )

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
    } = {}) => {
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
      setLogSaveMessage('')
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
    (stream) => {
      detachStreamMonitor()

      if (!stream) {
        return
      }

      const cleanupCallbacks = []
      let handled = false

      const handleUnexpectedStop = (failure) => {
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
    setLogSaveMessage('')
  }, [cameraState, runCleanupSequence])

  const startHarness = useCallback(async (trigger = 'INIT') => {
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
    let cameraRequestDurationMs = null
    let previewAttachDurationMs = null

    setErrorMessage('')
    setMetrics(null)
    setEvents([])
    setLoopSnapshot(null)
    setLatestFrameContract(null)
    setOverlayStats({ ...OVERLAY_STATS_INITIAL })
    setLogSaveMessage('')
    loopUiUpdatedAtRef.current = 0
    overlayUiUpdatedAtRef.current = 0
    overlayRenderEventAtRef.current = 0
    overlayToggleSeqRef.current = 0
    recoveryInProgressRef.current = false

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
        onAttempt: ({ stage, attempt, profile, error }) => {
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

      const videoElement = videoRef.current
      const resolution = cameraResult.actual.label

      syncOverlayCanvas()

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
        stateBefore: CAMERA_SESSION_STATE.REQUESTING,
        stateAfter: CAMERA_SESSION_STATE.READY,
      })
      cameraRequestCompleted = true

      const poseSession = createPoseLiteSession({
        onPhaseChange: ({ phase, detail }) => {
          setPosePhase(phase)
          setPoseMessage(detail || POSE_LABELS[phase])
        },
        onEvent: (entry) => {
          appendEvent(entry)

          if (entry.loopSnapshot) {
            setLoopSnapshot(entry.loopSnapshot)
          }

          if (entry.event === POSE_LITE_EVENTS.loopStopped) {
            clearOverlayCanvas({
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
        onFrame: (frameContract, snapshot) => {
          drawOverlayFrame(frameContract, snapshot, selectedTrackingProfile.overlayLandmarkSource)

          const now = performance.now()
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
            segmentationMaskPolicy: frameContract.segmentationMaskPolicy,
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
      loopStarted = true

      const startupDurationMs = performance.now() - harnessStartedAtMs
      const runtimeClass = resolveRuntimeClass()
      const initGoalMet = startupDurationMs < PERFORMANCE_TARGETS.initDurationMs

      setMetrics({
        resolution,
        frameRate: cameraResult.actual.frameRate,
        gradeCap: cameraResult.actual.gradeCap,
        usingFallback: cameraResult.usingFallback,
        selectedProfile: cameraResult.selectedProfile?.label || '-',
        cameraRequestDurationMs,
        previewAttachDurationMs,
        poseInitDurationMs: initResult.durationMs,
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
        sessionRecoveryPolicy: {
          cleanupOrder: SESSION_CLEANUP_ORDER,
          restart: POSE_SESSION_RESTART_POLICY,
        },
      })
    } catch (error) {
      const startFailure = !recoveryInProgressRef.current && error.name !== 'AbortError'
      const cameraFailure = startFailure ? resolveCameraFailure(error) : null

      if (startFailure && !cameraRequestCompleted) {
        appendEvent({
          type: 'event',
          event: 'CAMERA_REQUEST_FAILED',
          ts: new Date().toISOString(),
          trigger,
          errorCode: cameraFailure.code,
          errorName: cameraFailure.errorName,
          stateBefore: CAMERA_SESSION_STATE.REQUESTING,
          stateAfter: CAMERA_SESSION_STATE.FAILED,
        })
      }

      if (!recoveryInProgressRef.current) {
        runCleanupSequence({
          reason: error.name === 'AbortError' ? 'START_ABORTED' : 'START_FAILED',
          loopStopReason: error.name === 'AbortError' ? 'START_ABORTED' : 'START_FAILED',
          stateBefore: cameraRequestCompleted
            ? CAMERA_SESSION_STATE.READY
            : CAMERA_SESSION_STATE.REQUESTING,
          stateAfter:
            error.name === 'AbortError'
              ? CAMERA_SESSION_STATE.STOPPED
              : CAMERA_SESSION_STATE.FAILED,
          emitCleanupEvent: error.name !== 'AbortError',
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
  }, [
    attachStreamMonitor,
    appendEvent,
    cameraState,
    clearOverlayCanvas,
    drawOverlayFrame,
    isRunning,
    runCleanupSequence,
    syncOverlayCanvas,
    trackingProfileId,
  ])

  useEffect(() => {
    const handleResize = () => {
      syncOverlayCanvas()

      if (!overlayEnabledRef.current) {
        clearOverlayCanvas({ reason: 'LAYOUT_RESIZE' })
      }
    }

    handleResize()

    const frameElement = previewFrameRef.current
    let resizeObserver = null

    if (typeof ResizeObserver === 'function' && frameElement) {
      resizeObserver = new ResizeObserver(handleResize)
      resizeObserver.observe(frameElement)
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      resizeObserver?.disconnect()
    }
  }, [clearOverlayCanvas, syncOverlayCanvas])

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

  useEffect(() => {
    return () => {
      clearOverlayCanvas({ reason: 'ROUTE_UNMOUNTED' })
      disposePoseSession()
      stopStream()
    }
  }, [clearOverlayCanvas, disposePoseSession, stopStream])

  const readinessItems = useMemo(() => {
    const outputs = metrics?.outputs || {}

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
    ]
  }, [latestFrameContract, metrics])

  const performanceDiagnostics = useMemo(() => {
    const averageFps = loopSnapshot?.averageFps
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
      typeof averageFps === 'number' && !Number.isNaN(averageFps)
        ? averageFps >= PERFORMANCE_TARGETS.mobileFps
        : null
    const desktopFpsPass =
      typeof averageFps === 'number' && !Number.isNaN(averageFps)
        ? averageFps >= PERFORMANCE_TARGETS.desktopFps
        : null
    const initDurationPass =
      typeof startupDurationMs === 'number' && !Number.isNaN(startupDurationMs)
        ? startupDurationMs < PERFORMANCE_TARGETS.initDurationMs
        : null

    return {
      runtimeClass,
      trackingProfile: selectedTrackingProfile,
      averageFps,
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

  const latestLoopEvent = events.find((entry) => entry.event === POSE_LITE_EVENTS.loopStarted)

  const visibleEvents = useMemo(() => events.slice(0, 12), [events])

  const chronologicalEvents = useMemo(() => [...events].reverse(), [events])

  const normalizedTaskLogId = useMemo(() => normalizeTaskId(taskLogId), [taskLogId])

  const rawEventLogText = useMemo(() => {
    if (chronologicalEvents.length === 0) {
      return '[]'
    }

    return JSON.stringify(chronologicalEvents, null, 2)
  }, [chronologicalEvents])

  const selectLogDirectory = useCallback(async () => {
    if (typeof window.showDirectoryPicker !== 'function') {
      setLogSaveMessage('이 브라우저는 폴더 저장을 지원하지 않습니다. Chromium 기반 브라우저를 사용해 주세요.')
      return
    }

    try {
      const directoryHandle = await window.showDirectoryPicker({ mode: 'readwrite' })
      const granted = await ensureDirectoryPermission(directoryHandle)

      if (!granted) {
        setLogSaveMessage('선택한 폴더에 쓰기 권한이 없습니다. 권한을 허용해 주세요.')
        return
      }

      setLogDirectoryHandle(directoryHandle)
      setLogDirectoryName(directoryHandle.name || '선택됨')
      setLogSaveMessage(`저장 폴더 선택 완료: ${directoryHandle.name || '선택됨'}`)
    } catch (error) {
      if (error?.name === 'AbortError') {
        return
      }

      setLogSaveMessage(error?.message || '폴더 선택에 실패했습니다.')
    }
  }, [])

  const saveTaskLog = useCallback(async () => {
    if (chronologicalEvents.length === 0) {
      setLogSaveMessage('저장할 이벤트가 없습니다. 먼저 세션을 실행해 주세요.')
      return
    }

    if (!logDirectoryHandle) {
      setLogSaveMessage('먼저 docs/logs 폴더를 선택해 주세요.')
      return
    }

    const granted = await ensureDirectoryPermission(logDirectoryHandle)
    if (!granted) {
      setLogSaveMessage('폴더 쓰기 권한이 없습니다. 폴더를 다시 선택해 주세요.')
      return
    }

    const resolvedTaskId = normalizedTaskLogId || 'UNSPECIFIED'
    const fileName = `${resolvedTaskId}.json`

    const payload = {
      schemaVersion: 'VISION_TASK_LOG_V1',
      taskId: resolvedTaskId,
      exportedAt: new Date().toISOString(),
      route: '/vision-bootstrap',
      eventCount: chronologicalEvents.length,
      trackingProfile: performanceDiagnostics?.trackingProfile || {
        id: trackingProfile.id,
        label: trackingProfile.label,
        overlayLandmarkSource: trackingProfile.overlayLandmarkSource,
        landmarkFilterEnabled: trackingProfile.landmarkFilter.enabled,
      },
      sessionRecovery: {
        cleanupOrder: SESSION_CLEANUP_ORDER,
        poseSessionRestartPolicy: POSE_SESSION_RESTART_POLICY,
      },
      metrics,
      performanceDiagnostics,
      loopSnapshot,
      latestFrameContract,
      overlayEnabled,
      overlayStats,
      events: chronologicalEvents,
    }

    try {
      const fileHandle = await logDirectoryHandle.getFileHandle(fileName, { create: true })
      const writable = await fileHandle.createWritable()
      await writable.write(JSON.stringify(payload, null, 2))
      await writable.close()

      setLogSaveMessage(`${fileName} 저장 완료 (${logDirectoryName})`)
    } catch (error) {
      setLogSaveMessage(error?.message || '로그 파일 저장에 실패했습니다.')
    }
  }, [
    chronologicalEvents,
    latestFrameContract,
    logDirectoryHandle,
    logDirectoryName,
    loopSnapshot,
    metrics,
    normalizedTaskLogId,
    overlayEnabled,
    overlayStats,
    performanceDiagnostics,
    trackingProfile,
  ])

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <section className={styles.hero}>
          <div>
              <p className={styles.eyebrow}>Track W / E1-05 + E1-06 + E1-07</p>
              <h1 className={styles.title}>Pose loop live + measure harness</h1>
            <p className={styles.description}>
              `/vision-bootstrap`에서 `Lite Live`(응답성 우선)와 `Lite Measure`(측정 안정성 우선) 모드를 분리해
              Pose Lite 루프를 운영합니다. raw/filtered landmark 계약과 segmentation mask policy를 함께 검증하고,
              초기화 지연/FPS 진단 수치도 동일 로그 계약으로 저장합니다. 또한 종료/재시작/예외 복구 시
              cleanup 순서와 재초기화 정책을 이벤트 로그로 고정합니다.
            </p>
          </div>
          <div className={styles.heroControls}>
            <div className={styles.profileSelector}>
              <span className={styles.profileLabel}>Tracking mode</span>
              <div className={styles.profileButtons}>
                {TRACKING_PROFILE_OPTIONS.map((profileOption) => (
                  <button
                    key={profileOption.id}
                    type="button"
                    className={`${styles.profileButton} ${trackingProfileId === profileOption.id ? styles.profileButtonActive : ''}`.trim()}
                    onClick={() => changeTrackingProfile(profileOption.id)}
                    disabled={isRunning || cameraState === CAMERA_SESSION_STATE.REQUESTING}
                  >
                    {profileOption.shortLabel}
                  </button>
                ))}
              </div>
              <p className={styles.profileHint}>{trackingProfile.description}</p>
            </div>
            <div className={styles.actions}>
              <button
                className={styles.primaryButton}
                onClick={() => startHarness(cameraState === CAMERA_SESSION_STATE.FAILED ? 'RETRY_BUTTON' : 'INIT')}
                disabled={isRunning || cameraState === CAMERA_SESSION_STATE.REQUESTING}
              >
                {cameraState === CAMERA_SESSION_STATE.FAILED
                  ? '카메라 재시도'
                  : isRunning
                  ? '세션 동작 중'
                  : '웹캠 루프 시작'}
              </button>
              <button
                className={styles.secondaryButton}
                onClick={stopHarness}
                disabled={cameraState !== CAMERA_SESSION_STATE.READY}
              >
                세션 중지
              </button>
            </div>
          </div>
        </section>

        <section className={styles.grid}>
          <article className={styles.panel}>
            <div className={styles.panelHeader}>
              <h2>Preview</h2>
              <span className={styles.badge}>{metrics?.resolution || 'idle'}</span>
            </div>
            <div className={styles.previewFrame} ref={previewFrameRef}>
              <video ref={videoRef} className={styles.video} autoPlay muted playsInline />
              <canvas
                ref={overlayCanvasRef}
                className={styles.overlayCanvas}
                aria-label="Skeleton overlay canvas"
              />
              <div className={styles.previewOverlay}>
                <span>{CAMERA_LABELS[cameraState]}</span>
                <strong>{POSE_LABELS[posePhase]}</strong>
              </div>
            </div>
            <div className={styles.overlayControls}>
              <button
                type="button"
                className={`${styles.overlayToggle} ${overlayEnabled ? styles.overlayToggleActive : ''}`.trim()}
                onClick={toggleOverlay}
                aria-pressed={overlayEnabled}
              >
                Skeleton overlay {overlayEnabled ? 'ON' : 'OFF'}
              </button>
              <p className={styles.overlayHint}>
                현재 모드 {trackingProfile.shortLabel}는 {trackingProfile.overlayLandmarkSource} landmark를 렌더링합니다.
                off 전환 시 canvas clear 후 draw를 건너뛰며 `POSE_OVERLAY_CLEARED` 이벤트를 기록합니다.
              </p>
            </div>
            {errorMessage ? <p className={styles.error}>{errorMessage}</p> : null}
          </article>

          <article className={styles.panel}>
            <div className={styles.panelHeader}>
              <h2>Status</h2>
              <span className={styles.badge}>{POSE_LABELS[posePhase]}</span>
            </div>
            <div className={styles.metricGrid}>
              <div className={styles.metricCard}>
                <span>카메라</span>
                <strong>{CAMERA_LABELS[cameraState]}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Pose phase</span>
                <strong>{POSE_LABELS[posePhase]}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Tracking mode</span>
                <strong>{metrics?.trackingProfile?.label || trackingProfile.label}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Overlay source</span>
                <strong>
                  {(metrics?.trackingProfile?.overlayLandmarkSource || trackingProfile.overlayLandmarkSource) === 'raw'
                    ? 'raw landmarks'
                    : 'filtered landmarks'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Negotiated profile</span>
                <strong>{metrics?.selectedProfile || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Grade cap</span>
                <strong>{metrics?.gradeCap || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Runtime class</span>
                <strong>{metrics?.runtimeClass || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Camera frame rate</span>
                <strong>{formatFps(metrics?.frameRate)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Ladder fallback</span>
                <strong>
                  {metrics ? (metrics.usingFallback ? 'used' : 'not used') : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Retry count</span>
                <strong>{retryCount}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Camera request</span>
                <strong>{formatMs(metrics?.cameraRequestDurationMs)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Video attach</span>
                <strong>{formatMs(metrics?.previewAttachDurationMs)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Pose init</span>
                <strong>{formatMs(metrics?.poseInitDurationMs)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Warm-up duration</span>
                <strong>{formatMs(metrics?.warmupDurationMs)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Startup total</span>
                <strong>{formatMs(metrics?.startupDurationMs)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Warm-up frames</span>
                <strong>
                  {metrics ? `${metrics.successfulFrames}/${metrics.processedFrames}` : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Init &lt; 5s</span>
                <strong>{formatPass(performanceDiagnostics.initDurationPass)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Loop frames</span>
                <strong>{loopSnapshot ? loopSnapshot.processedFrames : '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Duplicate skips</span>
                <strong>{loopSnapshot ? loopSnapshot.duplicateFramesSkipped : '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Loop avg FPS</span>
                <strong>{formatFps(loopSnapshot?.averageFps)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Loop instant FPS</span>
                <strong>{formatFps(loopSnapshot?.instantFps)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Inference failures</span>
                <strong>{loopSnapshot ? loopSnapshot.failedFrames : '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Mobile &gt;= 30fps</span>
                <strong>{formatPass(performanceDiagnostics.mobileFpsPass)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Desktop &gt;= 60fps</span>
                <strong>{formatPass(performanceDiagnostics.desktopFpsPass)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Active target</span>
                <strong>
                  {performanceDiagnostics.activeFpsTarget
                    ? `>= ${performanceDiagnostics.activeFpsTarget}fps / ${formatPass(performanceDiagnostics.activeFpsPass)}`
                    : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Visibility</span>
                <strong>{loopSnapshot?.visibilityState || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Frame driver</span>
                <strong>
                  {loopSnapshot
                    ? loopSnapshot.useVideoFrameCallback
                      ? 'requestVideoFrameCallback'
                      : 'requestAnimationFrame'
                    : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>1-Euro params</span>
                <strong>
                  {metrics?.landmarkFilter
                    ? metrics.landmarkFilter.enabled
                      ? `min ${metrics.landmarkFilter.parameters?.minCutoff} / beta ${metrics.landmarkFilter.parameters?.beta} / d ${metrics.landmarkFilter.parameters?.dCutoff}`
                      : 'disabled (raw passthrough)'
                    : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Filter scope</span>
                <strong>
                  {metrics?.landmarkFilter
                    ? `N[${formatFilterCoordinates(metrics.landmarkFilter.normalized?.coordinates)}] W[${formatFilterCoordinates(metrics.landmarkFilter.world?.coordinates)}]`
                    : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Mask policy</span>
                <strong>{metrics?.segmentationMaskPolicy || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Recovery policy</span>
                <strong>{POSE_SESSION_RESTART_POLICY.mode}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Cleanup order</span>
                <strong>loop -&gt; overlay -&gt; dispose -&gt; stream</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Overlay toggle</span>
                <strong>{overlayEnabled ? 'on' : 'off'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Overlay landmarks</span>
                <strong>{overlayEnabled ? overlayStats.renderedLandmarkCount : '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Overlay segments</span>
                <strong>{overlayEnabled ? overlayStats.renderedSegmentCount : '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Overlay render</span>
                <strong>{overlayEnabled ? formatMs(overlayStats.renderDurationMs) : '-'}</strong>
              </div>
            </div>
            <p className={styles.statusMessage}>{poseMessage}</p>
            <div className={styles.readinessList}>
              {readinessItems.map((item) => (
                <div className={styles.readinessRow} key={item.label}>
                  <span>{item.label}</span>
                  <strong className={item.ready ? styles.ready : styles.notReady}>
                    {item.ready ? 'ready' : 'pending'}
                  </strong>
                </div>
              ))}
            </div>
            <div className={styles.contractPanel}>
              <div className={styles.contractHeader}>
                <span>Per-frame contract</span>
                <strong>{metrics?.loopContractVersion || POSE_LITE_FRAME_CONTRACT_VERSION}</strong>
              </div>
              <pre className={styles.contractCode}>
                {latestFrameContract
                  ? JSON.stringify(latestFrameContract, null, 2)
                  : '{"rawLandmarks":{"normalized":[],"world":[]},"filteredLandmarks":{"normalized":[],"world":[]},"segmentationMask":null,"filterSummary":null}'}
              </pre>
            </div>
            <div className={styles.footnote}>
              Camera ladder: 1280x720 -&gt; 960x540 -&gt; 640x480. 성능 판정: mobile &gt;= 30fps,
              desktop &gt;= 60fps, init &lt; 5s. Loop 조건: requestVideoFrameCallback 우선, 중복 frame key 스킵,
              hidden 탭 자동 pause, visible 복귀 시 자동 resume, buffer는 최신 12프레임 유지.
              `Lite Live`는 raw overlay + filter bypass(응답성), `Lite Measure`는 filtered overlay +
              1-Euro(`x,y,z`) 적용(안정성)으로 분리된다. segmentation mask는 raw passthrough 정책으로 전달한다.
              E1-07 cleanup 순서는 `stop loop -&gt; clear overlay -&gt; dispose pose session -&gt; stop stream`으로 고정하고,
              재시작 시에는 Pose 세션을 항상 새로 초기화한다.
            </div>
          </article>
        </section>

        <section className={styles.logPanel}>
          <div className={styles.panelHeader}>
            <h2>Runtime log</h2>
            <span className={styles.badge}>{latestLoopEvent ? 'loop running' : 'capturing events'}</span>
          </div>
          <div className={styles.logList}>
            {visibleEvents.length === 0 ? (
              <p className={styles.logEmpty}>이벤트가 아직 없습니다.</p>
            ) : (
              visibleEvents.map((entry, index) => (
                <div className={styles.logRow} key={`${entry.event}-${entry.ts}-${index}`}>
                  <div>
                    <strong>{entry.event}</strong>
                    <span>{entry.ts}</span>
                  </div>
                  <p>{summarizeRuntimeEvent(entry)}</p>
                </div>
              ))
            )}
          </div>
          <div className={styles.exportPanel}>
            <div className={styles.exportHeader}>
              <strong>Task log save</strong>
              <div className={styles.exportActions}>
                <button className={styles.exportButton} type="button" onClick={selectLogDirectory}>
                  폴더 선택
                </button>
                <button className={styles.exportButton} type="button" onClick={saveTaskLog}>
                  로그 저장
                </button>
              </div>
            </div>
            <div className={styles.exportMeta}>
              <label className={styles.exportLabel}>
                TASK ID
                <input
                  className={styles.exportInput}
                  value={taskLogId}
                  onChange={(event) => setTaskLogId(event.target.value)}
                  placeholder={defaultTaskLogId}
                />
              </label>
              <p className={styles.exportPath}>
                저장 경로: {`docs/logs/${normalizedTaskLogId || 'UNSPECIFIED'}.json`} (선택 폴더: {logDirectoryName})
              </p>
            </div>
            <textarea className={styles.exportTextarea} value={rawEventLogText} readOnly />
            <p className={styles.exportHint}>{logSaveMessage || '폴더 선택 후 로그 저장을 누르면 TASK JSON 파일이 생성됩니다.'}</p>
          </div>
        </section>
      </div>
    </main>
  )
}
