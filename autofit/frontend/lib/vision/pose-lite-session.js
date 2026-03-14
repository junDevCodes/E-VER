const MEDIAPIPE_TASKS_VISION_VERSION = '0.10.32'

export const POSE_LITE_WASM_ROOT =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_TASKS_VISION_VERSION}/wasm`

export const POSE_LITE_MODEL_ASSET_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task'

export const POSE_LITE_PHASES = Object.freeze({
  idle: 'idle',
  loadingFileset: 'loading_fileset',
  creatingLandmarker: 'creating_landmarker',
  ready: 'ready',
  warmingUp: 'warming_up',
  running: 'running',
  failed: 'failed',
  stopped: 'stopped',
})

export const POSE_LITE_EVENTS = Object.freeze({
  initStarted: 'POSE_INIT_STARTED',
  initReady: 'POSE_INIT_READY',
  initFailed: 'POSE_INIT_FAILED',
  warmupStarted: 'POSE_WARMUP_STARTED',
  warmupCompleted: 'POSE_WARMUP_COMPLETED',
  warmupFailed: 'POSE_WARMUP_FAILED',
  loopStarted: 'POSE_LOOP_STARTED',
  loopPaused: 'POSE_LOOP_PAUSED',
  loopResumed: 'POSE_LOOP_RESUMED',
  frameProcessed: 'POSE_FRAME_PROCESSED',
  frameDuplicateSkipped: 'POSE_FRAME_DUPLICATE_SKIPPED',
  frameFailed: 'POSE_FRAME_FAILED',
  loopStopped: 'POSE_LOOP_STOPPED',
  stopped: 'POSE_STOPPED',
})

export const POSE_LITE_INIT_DEFAULTS = Object.freeze({
  warningMs: 5000,
  timeoutMs: 10000,
})

export const POSE_LITE_WARMUP_DEFAULTS = Object.freeze({
  frameCount: 5,
  successfulFrames: 3,
  timeoutMs: 2500,
  freshnessWindowMs: 250,
  requireSegmentationMask: true,
})

export const POSE_LITE_LOOP_DEFAULTS = Object.freeze({
  maxBufferSize: 12,
  pauseWhenHidden: true,
  emitFrameEvents: false,
})

const POSE_LITE_FILTER_COORDINATES = Object.freeze(['x', 'y', 'z'])

export const POSE_LITE_FILTER_DEFAULTS = Object.freeze({
  enabled: true,
  minCutoff: 1.0,
  beta: 0.5,
  dCutoff: 1.0,
  defaultFrequencyHz: 60,
  minAllowedDtSec: 1 / 240,
  maxAllowedDtSec: 1 / 12,
  targets: Object.freeze({
    normalized: Object.freeze({
      enabled: true,
      coordinates: POSE_LITE_FILTER_COORDINATES,
    }),
    world: Object.freeze({
      enabled: true,
      coordinates: POSE_LITE_FILTER_COORDINATES,
    }),
  }),
})

export const POSE_LITE_SEGMENTATION_MASK_POLICY = 'RAW_PASSTHROUGH'

export const POSE_LITE_FRAME_CONTRACT_VERSION = 'E1_FRAME_V2'

export const POSE_LITE_CREATE_DEFAULTS = Object.freeze({
  baseOptions: {
    modelAssetPath: POSE_LITE_MODEL_ASSET_PATH,
    delegate: 'GPU',
  },
  runningMode: 'VIDEO',
  numPoses: 1,
  minPoseDetectionConfidence: 0.5,
  minPosePresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
  outputSegmentationMasks: true,
})

function createAbortError() {
  const error = new Error('The operation was aborted.')
  error.name = 'AbortError'
  return error
}

function createTimeoutError(stage, timeoutMs) {
  const error = new Error(`${stage} timed out after ${timeoutMs}ms.`)
  error.code = `${stage}_TIMEOUT`
  return error
}

function nowMs() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

function ensureNotAborted(signal) {
  if (signal?.aborted) {
    throw createAbortError()
  }
}

function withTimeout(promise, stage, timeoutMs, signal) {
  if (!timeoutMs) {
    return promise
  }

  let timeoutId
  let abortHandler

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(createTimeoutError(stage, timeoutMs))
    }, timeoutMs)

    abortHandler = () => {
      reject(createAbortError())
    }

    signal?.addEventListener('abort', abortHandler, { once: true })
  })

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId)
    if (signal && abortHandler) {
      signal.removeEventListener('abort', abortHandler)
    }
  })
}

function buildCreateOptions(overrides = {}) {
  return {
    ...POSE_LITE_CREATE_DEFAULTS,
    ...overrides,
    baseOptions: {
      ...POSE_LITE_CREATE_DEFAULTS.baseOptions,
      ...(overrides.baseOptions || {}),
    },
  }
}

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum)
}

function resolveBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function resolveNumber(value, fallback, { min, max } = {}) {
  if (!Number.isFinite(value)) {
    return fallback
  }

  let resolved = value

  if (Number.isFinite(min)) {
    resolved = Math.max(resolved, min)
  }

  if (Number.isFinite(max)) {
    resolved = Math.min(resolved, max)
  }

  return resolved
}

function resolveCoordinates(coordinates, fallback) {
  if (!Array.isArray(coordinates)) {
    return [...fallback]
  }

  const filtered = coordinates.filter((coordinate) => POSE_LITE_FILTER_COORDINATES.includes(coordinate))
  const deduped = [...new Set(filtered)]

  if (deduped.length === 0) {
    return [...fallback]
  }

  return deduped
}

function buildFilterOptions(overrides = {}) {
  const defaults = POSE_LITE_FILTER_DEFAULTS

  const minAllowedDtSec = resolveNumber(overrides.minAllowedDtSec, defaults.minAllowedDtSec, {
    min: 1 / 1000,
    max: 1,
  })
  const maxAllowedDtSec = resolveNumber(overrides.maxAllowedDtSec, defaults.maxAllowedDtSec, {
    min: 1 / 100,
    max: 1,
  })
  const dtFloor = Math.min(minAllowedDtSec, maxAllowedDtSec)
  const dtCeiling = Math.max(minAllowedDtSec, maxAllowedDtSec)

  return {
    enabled: resolveBoolean(overrides.enabled, defaults.enabled),
    minCutoff: resolveNumber(overrides.minCutoff, defaults.minCutoff, { min: 0.001, max: 30 }),
    beta: resolveNumber(overrides.beta, defaults.beta, { min: 0, max: 5 }),
    dCutoff: resolveNumber(overrides.dCutoff, defaults.dCutoff, { min: 0.001, max: 30 }),
    defaultFrequencyHz: resolveNumber(overrides.defaultFrequencyHz, defaults.defaultFrequencyHz, {
      min: 1,
      max: 240,
    }),
    minAllowedDtSec: dtFloor,
    maxAllowedDtSec: dtCeiling,
    targets: {
      normalized: {
        enabled: resolveBoolean(overrides.targets?.normalized?.enabled, defaults.targets.normalized.enabled),
        coordinates: resolveCoordinates(
          overrides.targets?.normalized?.coordinates,
          defaults.targets.normalized.coordinates,
        ),
      },
      world: {
        enabled: resolveBoolean(overrides.targets?.world?.enabled, defaults.targets.world.enabled),
        coordinates: resolveCoordinates(overrides.targets?.world?.coordinates, defaults.targets.world.coordinates),
      },
    },
  }
}

function cloneLandmarks(landmarks) {
  if (!Array.isArray(landmarks)) {
    return []
  }

  return landmarks.map((landmark) => {
    if (!landmark || typeof landmark !== 'object') {
      return landmark
    }

    return { ...landmark }
  })
}

class LowPassFilter {
  constructor() {
    this.raw = null
    this.smoothed = null
  }

  hasLastValue() {
    return Number.isFinite(this.raw)
  }

  lastValue() {
    return this.raw
  }

  filter(value, alpha) {
    if (!Number.isFinite(value)) {
      return value
    }

    const boundedAlpha = clamp(alpha, 0, 1)

    if (!Number.isFinite(this.smoothed)) {
      this.smoothed = value
    } else {
      this.smoothed = boundedAlpha * value + (1 - boundedAlpha) * this.smoothed
    }

    this.raw = value
    return this.smoothed
  }
}

class OneEuroFilter {
  constructor(options) {
    this.options = options
    this.valueFilter = new LowPassFilter()
    this.derivativeFilter = new LowPassFilter()
    this.lastTimestampMs = null
  }

  alpha(cutoffHz, dtSec) {
    const cutoff = Math.max(cutoffHz, 0.001)
    const tau = 1 / (2 * Math.PI * cutoff)
    return 1 / (1 + tau / dtSec)
  }

  resolveDeltaTimeSec(timestampMs) {
    const fallbackDtSec = 1 / this.options.defaultFrequencyHz

    if (!Number.isFinite(timestampMs)) {
      return fallbackDtSec
    }

    if (!Number.isFinite(this.lastTimestampMs)) {
      this.lastTimestampMs = timestampMs
      return fallbackDtSec
    }

    const rawDtSec = (timestampMs - this.lastTimestampMs) / 1000
    this.lastTimestampMs = timestampMs

    if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) {
      return fallbackDtSec
    }

    return clamp(rawDtSec, this.options.minAllowedDtSec, this.options.maxAllowedDtSec)
  }

  filter(value, timestampMs) {
    if (!Number.isFinite(value)) {
      return value
    }

    const dtSec = this.resolveDeltaTimeSec(timestampMs)
    const derivative = this.valueFilter.hasLastValue()
      ? (value - this.valueFilter.lastValue()) / dtSec
      : 0
    const derivativeAlpha = this.alpha(this.options.dCutoff, dtSec)
    const smoothedDerivative = this.derivativeFilter.filter(derivative, derivativeAlpha)
    const cutoff = this.options.minCutoff + this.options.beta * Math.abs(smoothedDerivative)
    const valueAlpha = this.alpha(cutoff, dtSec)

    return this.valueFilter.filter(value, valueAlpha)
  }
}

function createLandmarkCoordinateFilters(filterOptions, coordinates) {
  const filters = {}

  coordinates.forEach((coordinate) => {
    filters[coordinate] = new OneEuroFilter(filterOptions)
  })

  return filters
}

function createTargetFilterRuntime() {
  return {
    landmarks: [],
    filteredFrameCount: 0,
    passthroughFrameCount: 0,
  }
}

function createLandmarkFilterRuntime(filterOptions) {
  return {
    options: filterOptions,
    normalized: createTargetFilterRuntime(),
    world: createTargetFilterRuntime(),
    appliedFrameCount: 0,
    lastAppliedTimestampMs: null,
  }
}

function ensureLandmarkFilterBanks(targetRuntime, landmarkCount, filterOptions, coordinates) {
  for (let index = targetRuntime.landmarks.length; index < landmarkCount; index += 1) {
    targetRuntime.landmarks.push(createLandmarkCoordinateFilters(filterOptions, coordinates))
  }

  if (targetRuntime.landmarks.length > landmarkCount) {
    targetRuntime.landmarks.length = landmarkCount
  }
}

function filterLandmarkTarget({
  rawLandmarks,
  timestampMs,
  filterOptions,
  targetRuntime,
  targetOptions,
  targetLabel,
}) {
  const landmarks = Array.isArray(rawLandmarks) ? rawLandmarks : []
  const targetEnabled = filterOptions.enabled && targetOptions.enabled
  const coordinates = targetOptions.coordinates

  if (!targetEnabled || landmarks.length === 0 || coordinates.length === 0) {
    targetRuntime.passthroughFrameCount += 1
    return {
      landmarks: cloneLandmarks(landmarks),
      summary: {
        target: targetLabel,
        enabled: targetEnabled,
        coordinates,
        landmarkCount: landmarks.length,
        mode: targetEnabled ? 'PASSTHROUGH_NO_DATA' : 'BYPASS',
        filteredFrameCount: targetRuntime.filteredFrameCount,
        passthroughFrameCount: targetRuntime.passthroughFrameCount,
      },
    }
  }

  ensureLandmarkFilterBanks(targetRuntime, landmarks.length, filterOptions, coordinates)

  const filteredLandmarks = landmarks.map((landmark, landmarkIndex) => {
    if (!landmark || typeof landmark !== 'object') {
      return landmark
    }

    const nextLandmark = { ...landmark }
    const coordinateFilters = targetRuntime.landmarks[landmarkIndex]

    coordinates.forEach((coordinate) => {
      const rawValue = landmark[coordinate]
      if (!Number.isFinite(rawValue)) {
        return
      }

      nextLandmark[coordinate] = coordinateFilters[coordinate].filter(rawValue, timestampMs)
    })

    return nextLandmark
  })

  targetRuntime.filteredFrameCount += 1

  return {
    landmarks: filteredLandmarks,
    summary: {
      enabled: true,
      coordinates,
      landmarkCount: filteredLandmarks.length,
      mode: 'FILTERED',
      filteredFrameCount: targetRuntime.filteredFrameCount,
      passthroughFrameCount: targetRuntime.passthroughFrameCount,
      target: targetLabel,
    },
  }
}

function applyLandmarkFiltering({ rawNormalizedLandmarks, rawWorldLandmarks, timestampMs, filterRuntime }) {
  const normalizedResult = filterLandmarkTarget({
    rawLandmarks: rawNormalizedLandmarks,
    timestampMs,
    filterOptions: filterRuntime.options,
    targetRuntime: filterRuntime.normalized,
    targetOptions: filterRuntime.options.targets.normalized,
    targetLabel: 'normalized',
  })

  const worldResult = filterLandmarkTarget({
    rawLandmarks: rawWorldLandmarks,
    timestampMs,
    filterOptions: filterRuntime.options,
    targetRuntime: filterRuntime.world,
    targetOptions: filterRuntime.options.targets.world,
    targetLabel: 'world',
  })

  filterRuntime.appliedFrameCount += 1
  filterRuntime.lastAppliedTimestampMs = timestampMs

  return {
    normalizedLandmarks: normalizedResult.landmarks,
    worldLandmarks: worldResult.landmarks,
    summary: {
      enabled: filterRuntime.options.enabled,
      appliedFrameCount: filterRuntime.appliedFrameCount,
      appliedAtMs: timestampMs,
      parameters: {
        minCutoff: filterRuntime.options.minCutoff,
        beta: filterRuntime.options.beta,
        dCutoff: filterRuntime.options.dCutoff,
      },
      normalized: normalizedResult.summary,
      world: worldResult.summary,
      segmentationMaskPolicy: POSE_LITE_SEGMENTATION_MASK_POLICY,
    },
  }
}

function summarizePoseResult(result) {
  const normalizedLandmarkCount = Array.isArray(result?.landmarks?.[0])
    ? result.landmarks[0].length
    : 0
  const worldLandmarkCount = Array.isArray(result?.worldLandmarks?.[0])
    ? result.worldLandmarks[0].length
    : 0
  const segmentationMaskAvailable = Boolean(result?.segmentationMasks?.[0])

  return {
    normalizedLandmarkCount,
    worldLandmarkCount,
    poseCount: Array.isArray(result?.landmarks) ? result.landmarks.length : 0,
    hasNormalizedLandmarks: normalizedLandmarkCount === 33,
    hasWorldLandmarks: worldLandmarkCount === 33,
    hasSegmentationMask: segmentationMaskAvailable,
  }
}

function ensureVideoReady(videoElement) {
  if (!videoElement) {
    throw new Error('Pose Lite warm-up requires a video element.')
  }

  if (
    videoElement.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    videoElement.videoWidth === 0 ||
    videoElement.videoHeight === 0
  ) {
    throw new Error('Pose Lite warm-up requires an active webcam preview.')
  }
}

function waitForNextVideoFrame(videoElement, signal) {
  ensureNotAborted(signal)

  return new Promise((resolve, reject) => {
    let animationFrameId = null
    let videoFrameCallbackId = null

    const cleanup = () => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId)
      }

      if (
        videoFrameCallbackId !== null &&
        typeof videoElement.cancelVideoFrameCallback === 'function'
      ) {
        videoElement.cancelVideoFrameCallback(videoFrameCallbackId)
      }

      signal?.removeEventListener('abort', handleAbort)
    }

    const handleAbort = () => {
      cleanup()
      reject(createAbortError())
    }

    const finish = () => {
      cleanup()
      resolve()
    }

    signal?.addEventListener('abort', handleAbort, { once: true })

    if (typeof videoElement.requestVideoFrameCallback === 'function') {
      videoFrameCallbackId = videoElement.requestVideoFrameCallback(() => {
        finish()
      })
      return
    }

    const poll = () => {
      if (
        videoElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        !videoElement.paused &&
        !videoElement.ended
      ) {
        finish()
        return
      }

      animationFrameId = requestAnimationFrame(poll)
    }

    animationFrameId = requestAnimationFrame(poll)
  })
}

function getDocumentVisibilityState() {
  if (typeof document === 'undefined') {
    return 'unknown'
  }

  return document.visibilityState || 'visible'
}

function createLoopRuntime(filterOptions = buildFilterOptions()) {
  return {
    isRunning: false,
    isPaused: false,
    pauseReason: null,
    startedAtMs: null,
    stoppedAtMs: null,
    processedFrames: 0,
    duplicateFramesSkipped: 0,
    failedFrames: 0,
    frameIndex: 0,
    lastInferenceTimestampMs: null,
    lastProcessedTimestampMs: null,
    instantFps: 0,
    lastProcessedFrameKey: null,
    latestFrameContract: null,
    frameBuffer: [],
    maxBufferSize: POSE_LITE_LOOP_DEFAULTS.maxBufferSize,
    pauseWhenHidden: POSE_LITE_LOOP_DEFAULTS.pauseWhenHidden,
    emitFrameEvents: POSE_LITE_LOOP_DEFAULTS.emitFrameEvents,
    visibilityPauseCount: 0,
    visibilityResumeCount: 0,
    videoElement: null,
    animationFrameId: null,
    videoFrameCallbackId: null,
    useVideoFrameCallback: false,
    landmarkFilterRuntime: createLandmarkFilterRuntime(filterOptions),
    onFrame: null,
    onDuplicateFrame: null,
    visibilityHandler: null,
    signal: null,
    abortHandler: null,
  }
}

function buildFrameKey(frameMeta = {}) {
  if (Number.isFinite(frameMeta.presentedFrames)) {
    return `presented-${frameMeta.presentedFrames}`
  }

  if (Number.isFinite(frameMeta.mediaTimeSec)) {
    return `media-${Math.round(frameMeta.mediaTimeSec * 1000)}`
  }

  if (Number.isFinite(frameMeta.videoTimeSec)) {
    return `video-${Math.round(frameMeta.videoTimeSec * 1000)}`
  }

  return null
}

function createFrameContract({
  rawNormalizedLandmarks,
  rawWorldLandmarks,
  filteredNormalizedLandmarks,
  filteredWorldLandmarks,
  segmentationMask,
  frameTimestampMs,
  frameIndex,
  source,
  videoElement,
  filterSummary,
}) {
  const rawNormalized = cloneLandmarks(rawNormalizedLandmarks)
  const rawWorld = cloneLandmarks(rawWorldLandmarks)
  const filteredNormalized = cloneLandmarks(filteredNormalizedLandmarks)
  const filteredWorld = cloneLandmarks(filteredWorldLandmarks)

  return {
    contractVersion: POSE_LITE_FRAME_CONTRACT_VERSION,
    frameIndex,
    timestamp: new Date().toISOString(),
    timestampMs: frameTimestampMs,
    source,
    videoTimeSec: Number.isFinite(videoElement?.currentTime) ? videoElement.currentTime : null,
    normalizedLandmarks: filteredNormalized,
    worldLandmarks: filteredWorld,
    rawLandmarks: {
      normalized: rawNormalized,
      world: rawWorld,
    },
    filteredLandmarks: {
      normalized: filteredNormalized,
      world: filteredWorld,
    },
    segmentationMask,
    segmentationMaskAvailable: Boolean(segmentationMask),
    segmentationMaskPolicy: POSE_LITE_SEGMENTATION_MASK_POLICY,
    normalizedLandmarkCount: filteredNormalized.length,
    worldLandmarkCount: filteredWorld.length,
    rawNormalizedLandmarkCount: rawNormalized.length,
    rawWorldLandmarkCount: rawWorld.length,
    filterSummary,
  }
}

function buildLoopSnapshot(loopRuntime) {
  const elapsedMs =
    Number.isFinite(loopRuntime.startedAtMs) && !Number.isFinite(loopRuntime.stoppedAtMs)
      ? Math.max(nowMs() - loopRuntime.startedAtMs, 0)
      : Number.isFinite(loopRuntime.startedAtMs) && Number.isFinite(loopRuntime.stoppedAtMs)
      ? Math.max(loopRuntime.stoppedAtMs - loopRuntime.startedAtMs, 0)
      : 0

  const averageFps = elapsedMs > 0 ? (loopRuntime.processedFrames * 1000) / elapsedMs : 0

  return {
    isRunning: loopRuntime.isRunning,
    isPaused: loopRuntime.isPaused,
    pauseReason: loopRuntime.pauseReason,
    processedFrames: loopRuntime.processedFrames,
    duplicateFramesSkipped: loopRuntime.duplicateFramesSkipped,
    failedFrames: loopRuntime.failedFrames,
    frameBufferSize: loopRuntime.frameBuffer.length,
    maxBufferSize: loopRuntime.maxBufferSize,
    averageFps,
    instantFps: loopRuntime.instantFps,
    elapsedMs,
    useVideoFrameCallback: loopRuntime.useVideoFrameCallback,
    visibilityState: getDocumentVisibilityState(),
    visibilityPauseCount: loopRuntime.visibilityPauseCount,
    visibilityResumeCount: loopRuntime.visibilityResumeCount,
    latestFrameTimestampMs: loopRuntime.latestFrameContract?.timestampMs || null,
    landmarkFilter: {
      enabled: Boolean(loopRuntime.landmarkFilterRuntime?.options?.enabled),
      parameters: loopRuntime.landmarkFilterRuntime
        ? {
            minCutoff: loopRuntime.landmarkFilterRuntime.options.minCutoff,
            beta: loopRuntime.landmarkFilterRuntime.options.beta,
            dCutoff: loopRuntime.landmarkFilterRuntime.options.dCutoff,
          }
        : null,
      normalized: loopRuntime.landmarkFilterRuntime?.options?.targets?.normalized || null,
      world: loopRuntime.landmarkFilterRuntime?.options?.targets?.world || null,
      appliedFrameCount: loopRuntime.landmarkFilterRuntime?.appliedFrameCount || 0,
      lastAppliedTimestampMs: loopRuntime.landmarkFilterRuntime?.lastAppliedTimestampMs || null,
      segmentationMaskPolicy: POSE_LITE_SEGMENTATION_MASK_POLICY,
    },
  }
}

export function createPoseLiteSession({
  onPhaseChange,
  onEvent,
  createOptions,
  warningMs = POSE_LITE_INIT_DEFAULTS.warningMs,
  timeoutMs = POSE_LITE_INIT_DEFAULTS.timeoutMs,
} = {}) {
  let phase = POSE_LITE_PHASES.idle
  let poseLandmarker = null
  let warningTimeoutId = null
  let disposed = false
  let loopRuntime = createLoopRuntime()

  const emitPhaseChange = (nextPhase, detail) => {
    phase = nextPhase
    onPhaseChange?.({
      phase: nextPhase,
      detail,
      ts: new Date().toISOString(),
    })
  }

  const emitEvent = (event, payload = {}) => {
    onEvent?.({
      type: 'event',
      event,
      phase,
      ts: new Date().toISOString(),
      ...payload,
    })
  }

  const cancelPendingFrameRequest = () => {
    if (loopRuntime.animationFrameId !== null) {
      cancelAnimationFrame(loopRuntime.animationFrameId)
      loopRuntime.animationFrameId = null
    }

    if (
      loopRuntime.videoFrameCallbackId !== null &&
      typeof loopRuntime.videoElement?.cancelVideoFrameCallback === 'function'
    ) {
      loopRuntime.videoElement.cancelVideoFrameCallback(loopRuntime.videoFrameCallbackId)
      loopRuntime.videoFrameCallbackId = null
    }
  }

  const detachLoopSignal = () => {
    if (loopRuntime.signal && loopRuntime.abortHandler) {
      loopRuntime.signal.removeEventListener('abort', loopRuntime.abortHandler)
    }

    loopRuntime.signal = null
    loopRuntime.abortHandler = null
  }

  const detachVisibilityHandler = () => {
    if (loopRuntime.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', loopRuntime.visibilityHandler)
    }

    loopRuntime.visibilityHandler = null
  }

  const pauseInferenceLoop = (reason = 'MANUAL_PAUSE') => {
    if (!loopRuntime.isRunning || loopRuntime.isPaused) {
      return false
    }

    const stateBefore = loopRuntime.isPaused ? 'paused' : 'running'

    loopRuntime.isPaused = true
    loopRuntime.pauseReason = reason
    cancelPendingFrameRequest()

    emitEvent(POSE_LITE_EVENTS.loopPaused, {
      reason,
      stateBefore,
      stateAfter: 'paused',
      loopSnapshot: buildLoopSnapshot(loopRuntime),
    })

    return true
  }

  const scheduleNextFrame = () => {
    if (!loopRuntime.isRunning || loopRuntime.isPaused || !loopRuntime.videoElement) {
      return
    }

    if (loopRuntime.useVideoFrameCallback) {
      loopRuntime.videoFrameCallbackId = loopRuntime.videoElement.requestVideoFrameCallback((timestampMs, metadata) => {
        loopRuntime.videoFrameCallbackId = null

        processFrame({
          callbackTimestampMs: timestampMs,
          presentedFrames: metadata?.presentedFrames,
          mediaTimeSec: metadata?.mediaTime,
          source: 'video_frame_callback',
        })
      })
      return
    }

    loopRuntime.animationFrameId = requestAnimationFrame((timestampMs) => {
      loopRuntime.animationFrameId = null

      processFrame({
        callbackTimestampMs: timestampMs,
        videoTimeSec: loopRuntime.videoElement.currentTime,
        source: 'animation_frame',
      })
    })
  }

  const resumeInferenceLoop = (reason = 'MANUAL_RESUME') => {
    if (!loopRuntime.isRunning || !loopRuntime.isPaused) {
      return false
    }

    const stateBefore = 'paused'

    loopRuntime.isPaused = false
    loopRuntime.pauseReason = null

    emitEvent(POSE_LITE_EVENTS.loopResumed, {
      reason,
      stateBefore,
      stateAfter: 'running',
      loopSnapshot: buildLoopSnapshot(loopRuntime),
    })

    scheduleNextFrame()
    return true
  }

  const stopInferenceLoop = (reason = 'MANUAL_STOP') => {
    if (!loopRuntime.isRunning && !loopRuntime.isPaused) {
      return buildLoopSnapshot(loopRuntime)
    }

    const stateBefore = loopRuntime.isPaused ? 'paused' : 'running'

    cancelPendingFrameRequest()
    detachLoopSignal()
    detachVisibilityHandler()

    loopRuntime.isRunning = false
    loopRuntime.isPaused = false
    loopRuntime.pauseReason = null
    loopRuntime.stoppedAtMs = nowMs()

    const snapshot = buildLoopSnapshot(loopRuntime)

    emitEvent(POSE_LITE_EVENTS.loopStopped, {
      reason,
      stateBefore,
      stateAfter: 'stopped',
      loopSnapshot: snapshot,
    })

    loopRuntime.videoElement = null
    loopRuntime.useVideoFrameCallback = false

    return snapshot
  }

  const processFrame = (frameMeta = {}) => {
    if (!loopRuntime.isRunning || loopRuntime.isPaused || !poseLandmarker || !loopRuntime.videoElement) {
      return
    }

    if (loopRuntime.pauseWhenHidden && getDocumentVisibilityState() === 'hidden') {
      if (pauseInferenceLoop('TAB_HIDDEN')) {
        loopRuntime.visibilityPauseCount += 1
      }
      return
    }

    if (loopRuntime.signal?.aborted) {
      stopInferenceLoop('ABORTED')
      return
    }

    try {
      ensureVideoReady(loopRuntime.videoElement)
    } catch {
      scheduleNextFrame()
      return
    }

    const frameKey = buildFrameKey({
      presentedFrames: frameMeta.presentedFrames,
      mediaTimeSec: frameMeta.mediaTimeSec,
      videoTimeSec: frameMeta.videoTimeSec ?? loopRuntime.videoElement.currentTime,
    })

    if (frameKey && loopRuntime.lastProcessedFrameKey === frameKey) {
      loopRuntime.duplicateFramesSkipped += 1

      if (loopRuntime.emitFrameEvents) {
        emitEvent(POSE_LITE_EVENTS.frameDuplicateSkipped, {
          reason: 'DUPLICATE_FRAME_KEY',
          frameKey,
          loopSnapshot: buildLoopSnapshot(loopRuntime),
        })
      }

      loopRuntime.onDuplicateFrame?.({
        frameKey,
        duplicateFramesSkipped: loopRuntime.duplicateFramesSkipped,
      })

      scheduleNextFrame()
      return
    }

    const rawTimestampMs = Number.isFinite(frameMeta.callbackTimestampMs)
      ? frameMeta.callbackTimestampMs
      : nowMs()

    const inferenceTimestampMs = Number.isFinite(loopRuntime.lastInferenceTimestampMs)
      ? Math.max(rawTimestampMs, loopRuntime.lastInferenceTimestampMs + 0.01)
      : rawTimestampMs

    try {
      const result = poseLandmarker.detectForVideo(loopRuntime.videoElement, inferenceTimestampMs)
      const rawNormalizedLandmarks = Array.isArray(result?.landmarks?.[0]) ? result.landmarks[0] : []
      const rawWorldLandmarks = Array.isArray(result?.worldLandmarks?.[0]) ? result.worldLandmarks[0] : []
      const segmentationMask = result?.segmentationMasks?.[0] || null

      loopRuntime.frameIndex += 1
      loopRuntime.processedFrames += 1
      loopRuntime.lastInferenceTimestampMs = inferenceTimestampMs
      loopRuntime.lastProcessedFrameKey = frameKey

      if (Number.isFinite(loopRuntime.lastProcessedTimestampMs)) {
        const deltaMs = inferenceTimestampMs - loopRuntime.lastProcessedTimestampMs
        if (deltaMs > 0) {
          loopRuntime.instantFps = 1000 / deltaMs
        }
      }

      loopRuntime.lastProcessedTimestampMs = inferenceTimestampMs

      const filteredFrame = applyLandmarkFiltering({
        rawNormalizedLandmarks,
        rawWorldLandmarks,
        timestampMs: inferenceTimestampMs,
        filterRuntime: loopRuntime.landmarkFilterRuntime,
      })

      const frameContract = createFrameContract({
        rawNormalizedLandmarks,
        rawWorldLandmarks,
        filteredNormalizedLandmarks: filteredFrame.normalizedLandmarks,
        filteredWorldLandmarks: filteredFrame.worldLandmarks,
        segmentationMask,
        frameTimestampMs: inferenceTimestampMs,
        frameIndex: loopRuntime.frameIndex,
        source: frameMeta.source || 'unknown',
        videoElement: loopRuntime.videoElement,
        filterSummary: filteredFrame.summary,
      })

      loopRuntime.latestFrameContract = frameContract
      loopRuntime.frameBuffer.push(frameContract)

      if (loopRuntime.frameBuffer.length > loopRuntime.maxBufferSize) {
        loopRuntime.frameBuffer.shift()
      }

      if (loopRuntime.emitFrameEvents) {
        emitEvent(POSE_LITE_EVENTS.frameProcessed, {
          frameIndex: frameContract.frameIndex,
          timestampMs: frameContract.timestampMs,
          normalizedLandmarkCount: frameContract.normalizedLandmarkCount,
          worldLandmarkCount: frameContract.worldLandmarkCount,
          rawNormalizedLandmarkCount: frameContract.rawNormalizedLandmarkCount,
          rawWorldLandmarkCount: frameContract.rawWorldLandmarkCount,
          segmentationMaskAvailable: frameContract.segmentationMaskAvailable,
          segmentationMaskPolicy: frameContract.segmentationMaskPolicy,
          filterSummary: frameContract.filterSummary,
          loopSnapshot: buildLoopSnapshot(loopRuntime),
        })
      }

      loopRuntime.onFrame?.(frameContract, buildLoopSnapshot(loopRuntime))
    } catch (error) {
      loopRuntime.failedFrames += 1

      emitEvent(POSE_LITE_EVENTS.frameFailed, {
        message: error.message,
        code: error.code || error.name || 'POSE_FRAME_FAILED',
        loopSnapshot: buildLoopSnapshot(loopRuntime),
      })
    }

    scheduleNextFrame()
  }

  const startInferenceLoop = (
    videoElement,
    {
      signal,
      onFrame,
      onDuplicateFrame,
      maxBufferSize = POSE_LITE_LOOP_DEFAULTS.maxBufferSize,
      pauseWhenHidden = POSE_LITE_LOOP_DEFAULTS.pauseWhenHidden,
      emitFrameEvents = POSE_LITE_LOOP_DEFAULTS.emitFrameEvents,
      landmarkFilter = POSE_LITE_FILTER_DEFAULTS,
    } = {},
  ) => {
    if (!poseLandmarker) {
      throw new Error('Pose Lite must be initialized before starting the inference loop.')
    }

    ensureNotAborted(signal)
    ensureVideoReady(videoElement)

    stopInferenceLoop('RESTART_LOOP')

    const normalizedBufferSize = Number.isFinite(maxBufferSize)
      ? Math.max(1, Math.round(maxBufferSize))
      : POSE_LITE_LOOP_DEFAULTS.maxBufferSize

    const filterOptions = buildFilterOptions(landmarkFilter)

    loopRuntime = {
      ...createLoopRuntime(filterOptions),
      isRunning: true,
      startedAtMs: nowMs(),
      maxBufferSize: normalizedBufferSize,
      pauseWhenHidden,
      emitFrameEvents,
      videoElement,
      useVideoFrameCallback: typeof videoElement.requestVideoFrameCallback === 'function',
      onFrame,
      onDuplicateFrame,
      signal: signal || null,
    }

    if (signal) {
      loopRuntime.abortHandler = () => {
        stopInferenceLoop('ABORTED')
      }
      signal.addEventListener('abort', loopRuntime.abortHandler, { once: true })
    }

    if (pauseWhenHidden && typeof document !== 'undefined') {
      loopRuntime.visibilityHandler = () => {
        if (document.visibilityState === 'hidden') {
          if (pauseInferenceLoop('TAB_HIDDEN')) {
            loopRuntime.visibilityPauseCount += 1
          }
          return
        }

        if (loopRuntime.isPaused && loopRuntime.pauseReason === 'TAB_HIDDEN') {
          if (resumeInferenceLoop('TAB_VISIBLE')) {
            loopRuntime.visibilityResumeCount += 1
          }
        }
      }

      document.addEventListener('visibilitychange', loopRuntime.visibilityHandler)
    }

    const stateBefore = phase

    emitPhaseChange(POSE_LITE_PHASES.running, 'Pose Lite inference loop is running.')
    emitEvent(POSE_LITE_EVENTS.loopStarted, {
      useVideoFrameCallback: loopRuntime.useVideoFrameCallback,
      pauseWhenHidden,
      maxBufferSize: normalizedBufferSize,
      landmarkFilter: {
        enabled: filterOptions.enabled,
        minCutoff: filterOptions.minCutoff,
        beta: filterOptions.beta,
        dCutoff: filterOptions.dCutoff,
        normalized: filterOptions.targets.normalized,
        world: filterOptions.targets.world,
        segmentationMaskPolicy: POSE_LITE_SEGMENTATION_MASK_POLICY,
      },
      stateBefore,
      stateAfter: POSE_LITE_PHASES.running,
      loopSnapshot: buildLoopSnapshot(loopRuntime),
    })

    if (pauseWhenHidden && getDocumentVisibilityState() === 'hidden') {
      if (pauseInferenceLoop('TAB_HIDDEN')) {
        loopRuntime.visibilityPauseCount += 1
      }
    } else {
      scheduleNextFrame()
    }

    return buildLoopSnapshot(loopRuntime)
  }

  const getLatestFrameContract = () => loopRuntime.latestFrameContract

  const getFrameBuffer = () => [...loopRuntime.frameBuffer]

  const getLoopSnapshot = () => buildLoopSnapshot(loopRuntime)

  const dispose = () => {
    disposed = true
    clearTimeout(warningTimeoutId)

    stopInferenceLoop('SESSION_DISPOSED')

    if (typeof poseLandmarker?.close === 'function') {
      poseLandmarker.close()
    }

    poseLandmarker = null
    emitPhaseChange(POSE_LITE_PHASES.stopped, 'Pose Lite session stopped.')
    emitEvent(POSE_LITE_EVENTS.stopped)
  }

  const initialize = async ({ signal } = {}) => {
    if (poseLandmarker) {
      return {
        durationMs: 0,
        warmed: phase === POSE_LITE_PHASES.running,
        fromCache: true,
        options: buildCreateOptions(createOptions),
      }
    }

    disposed = false
    ensureNotAborted(signal)

    const resolvedOptions = buildCreateOptions(createOptions)
    const initStartedAtMs = nowMs()

    emitPhaseChange(POSE_LITE_PHASES.loadingFileset, 'Loading MediaPipe vision runtime.')
    emitEvent(POSE_LITE_EVENTS.initStarted, {
      model: 'pose_landmarker_lite',
      wasmRoot: POSE_LITE_WASM_ROOT,
      modelAssetPath: resolvedOptions.baseOptions.modelAssetPath,
      initTimeoutMs: timeoutMs,
    })

    if (warningMs) {
      warningTimeoutId = setTimeout(() => {
        emitEvent('POSE_INIT_WARNING', {
          model: 'pose_landmarker_lite',
          warningMs,
          phase,
        })
      }, warningMs)
    }

    try {
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')

      ensureNotAborted(signal)

      const vision = await withTimeout(
        FilesetResolver.forVisionTasks(POSE_LITE_WASM_ROOT),
        'POSE_WASM_LOAD',
        timeoutMs,
        signal,
      )

      ensureNotAborted(signal)
      emitPhaseChange(POSE_LITE_PHASES.creatingLandmarker, 'Creating Pose Lite landmarker.')

      poseLandmarker = await withTimeout(
        PoseLandmarker.createFromOptions(vision, resolvedOptions),
        'POSE_INIT',
        timeoutMs,
        signal,
      )

      clearTimeout(warningTimeoutId)

      const durationMs = nowMs() - initStartedAtMs
      emitPhaseChange(POSE_LITE_PHASES.ready, 'Pose Lite is ready for warm-up.')
      emitEvent(POSE_LITE_EVENTS.initReady, {
        model: 'pose_landmarker_lite',
        durationMs,
        outputSegmentationMasks: resolvedOptions.outputSegmentationMasks,
      })

      return {
        durationMs,
        warmed: false,
        fromCache: false,
        options: resolvedOptions,
      }
    } catch (error) {
      clearTimeout(warningTimeoutId)

      if (disposed || error?.name === 'AbortError') {
        throw error
      }

      poseLandmarker = null
      emitPhaseChange(POSE_LITE_PHASES.failed, error.message)
      emitEvent(POSE_LITE_EVENTS.initFailed, {
        model: 'pose_landmarker_lite',
        message: error.message,
        code: error.code || error.name || 'POSE_INIT_ERROR',
      })
      throw error
    }
  }

  const warmUp = async (
    videoElement,
    {
      signal,
      frameCount = POSE_LITE_WARMUP_DEFAULTS.frameCount,
      successfulFrames = POSE_LITE_WARMUP_DEFAULTS.successfulFrames,
      timeoutMs: warmupTimeoutMs = POSE_LITE_WARMUP_DEFAULTS.timeoutMs,
      freshnessWindowMs = POSE_LITE_WARMUP_DEFAULTS.freshnessWindowMs,
      requireSegmentationMask = POSE_LITE_WARMUP_DEFAULTS.requireSegmentationMask,
    } = {},
  ) => {
    if (!poseLandmarker) {
      throw new Error('Pose Lite must be initialized before warm-up.')
    }

    stopInferenceLoop('WARMUP_REQUESTED')

    disposed = false
    ensureNotAborted(signal)
    ensureVideoReady(videoElement)

    emitPhaseChange(POSE_LITE_PHASES.warmingUp, 'Running Pose Lite warm-up frames.')
    emitEvent(POSE_LITE_EVENTS.warmupStarted, {
      frameCount,
      successfulFrames,
      requireSegmentationMask,
      warmupTimeoutMs,
    })

    const warmupStartedAtMs = nowMs()
    let processedFrames = 0
    let successfulFrameCount = 0
    let validContractFrameCount = 0
    let lastSuccessTimestampMs = null
    let lastDetectionSummary = null
    const outputs = {
      normalizedLandmarks: false,
      worldLandmarks: false,
      segmentationMask: false,
    }

    try {
      while (nowMs() - warmupStartedAtMs <= warmupTimeoutMs) {
        ensureNotAborted(signal)
        await waitForNextVideoFrame(videoElement, signal)
        ensureVideoReady(videoElement)

        const frameTimestampMs = nowMs()
        const result = poseLandmarker.detectForVideo(videoElement, frameTimestampMs)

        processedFrames += 1
        lastDetectionSummary = summarizePoseResult(result)

        outputs.normalizedLandmarks ||= lastDetectionSummary.hasNormalizedLandmarks
        outputs.worldLandmarks ||= lastDetectionSummary.hasWorldLandmarks
        outputs.segmentationMask ||= lastDetectionSummary.hasSegmentationMask

        const frameHasCoreOutputs =
          lastDetectionSummary.hasNormalizedLandmarks &&
          lastDetectionSummary.hasWorldLandmarks

        const frameHasContractOutputs =
          frameHasCoreOutputs &&
          (!requireSegmentationMask || lastDetectionSummary.hasSegmentationMask)

        if (frameHasCoreOutputs) {
          successfulFrameCount += 1
          lastSuccessTimestampMs = frameTimestampMs
        }

        if (frameHasContractOutputs) {
          validContractFrameCount += 1
        }

        const isFresh =
          lastSuccessTimestampMs !== null &&
          frameTimestampMs - lastSuccessTimestampMs <= freshnessWindowMs

        const warmupSatisfied =
          processedFrames >= frameCount &&
          successfulFrameCount >= successfulFrames &&
          validContractFrameCount >= 1 &&
          isFresh

        if (warmupSatisfied) {
          const durationMs = nowMs() - warmupStartedAtMs
          emitPhaseChange(POSE_LITE_PHASES.running, 'Pose Lite warm-up completed.')
          emitEvent(POSE_LITE_EVENTS.warmupCompleted, {
            durationMs,
            processedFrames,
            successfulFrames: successfulFrameCount,
            validContractFrames: validContractFrameCount,
            outputs,
          })

          return {
            durationMs,
            processedFrames,
            successfulFrames: successfulFrameCount,
            validContractFrames: validContractFrameCount,
            outputs,
            lastSuccessTimestampMs,
            lastDetectionSummary,
          }
        }
      }

      throw createTimeoutError('POSE_WARMUP', warmupTimeoutMs)
    } catch (error) {
      if (disposed || error?.name === 'AbortError') {
        throw error
      }

      emitPhaseChange(POSE_LITE_PHASES.failed, error.message)
      emitEvent(POSE_LITE_EVENTS.warmupFailed, {
        message: error.message,
        code: error.code || error.name || 'POSE_WARMUP_ERROR',
        processedFrames,
        successfulFrames: successfulFrameCount,
        outputs,
      })
      throw error
    }
  }

  return {
    initialize,
    warmUp,
    startInferenceLoop,
    pauseInferenceLoop,
    resumeInferenceLoop,
    stopInferenceLoop,
    getLatestFrameContract,
    getFrameBuffer,
    getLoopSnapshot,
    dispose,
    getPhase: () => phase,
    getLandmarker: () => poseLandmarker,
  }
}
