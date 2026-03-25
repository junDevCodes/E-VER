import { createAbortError } from './errors'
import type { PoseLandmarker, PoseLandmarkerResult } from '@mediapipe/tasks-vision'

const MEDIAPIPE_TASKS_VISION_VERSION = '0.10.32'

export const POSE_LITE_WASM_ROOT =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_TASKS_VISION_VERSION}/wasm`

export const POSE_LITE_MODEL_ASSET_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task'

export const POSE_LITE_PHASES = {
  idle: 'idle',
  loadingFileset: 'loading_fileset',
  creatingLandmarker: 'creating_landmarker',
  ready: 'ready',
  warmingUp: 'warming_up',
  running: 'running',
  failed: 'failed',
  stopped: 'stopped',
} as const

export type PoseLitePhase = typeof POSE_LITE_PHASES[keyof typeof POSE_LITE_PHASES]

export const POSE_LITE_EVENTS = {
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
} as const

export type PoseLiteEvent = typeof POSE_LITE_EVENTS[keyof typeof POSE_LITE_EVENTS]

export const POSE_LITE_INIT_DEFAULTS = {
  warningMs: 5000,
  timeoutMs: 10000,
} as const

export const POSE_LITE_WARMUP_DEFAULTS = {
  frameCount: 5,
  successfulFrames: 3,
  timeoutMs: 2500,
  freshnessWindowMs: 250,
  requireSegmentationMask: true,
} as const

export const POSE_LITE_LOOP_DEFAULTS = {
  maxBufferSize: 12,
  pauseWhenHidden: true,
  emitFrameEvents: false,
} as const

export type FilterCoordinate = 'x' | 'y' | 'z'

const POSE_LITE_FILTER_COORDINATES: readonly FilterCoordinate[] = ['x', 'y', 'z'] as const

export interface FilterTargetOptions {
  enabled: boolean
  coordinates: readonly FilterCoordinate[]
}

export interface FilterOptions {
  enabled: boolean
  minCutoff: number
  beta: number
  dCutoff: number
  defaultFrequencyHz: number
  minAllowedDtSec: number
  maxAllowedDtSec: number
  targets: {
    normalized: FilterTargetOptions
    world: FilterTargetOptions
  }
}

export const POSE_LITE_FILTER_DEFAULTS = {
  enabled: true,
  minCutoff: 1.0,
  beta: 0.5,
  dCutoff: 1.0,
  defaultFrequencyHz: 60,
  minAllowedDtSec: 1 / 240,
  maxAllowedDtSec: 1 / 12,
  targets: {
    normalized: {
      enabled: true,
      coordinates: POSE_LITE_FILTER_COORDINATES,
    },
    world: {
      enabled: true,
      coordinates: POSE_LITE_FILTER_COORDINATES,
    },
  },
} as const

export const POSE_LITE_SEGMENTATION_MASK_POLICY = 'RAW_PASSTHROUGH' as const

export const POSE_LITE_FRAME_CONTRACT_VERSION = 'E1_FRAME_V2' as const

export interface PoseLiteCreateOptions {
  baseOptions: {
    modelAssetPath: string
    delegate: string
  }
  runningMode: string
  numPoses: number
  minPoseDetectionConfidence: number
  minPosePresenceConfidence: number
  minTrackingConfidence: number
  outputSegmentationMasks: boolean
}

export const POSE_LITE_CREATE_DEFAULTS: PoseLiteCreateOptions = {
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
} as const

// --- Landmark types ---

export interface Landmark {
  x: number
  y: number
  z: number
  visibility?: number
}

// --- Segmentation mask (MediaPipe opaque) ---

export interface SegmentationMaskBufferLike {
  length?: number
  width?: unknown
  height?: unknown
  cols?: unknown
  rows?: unknown
  imageWidth?: unknown
  imageHeight?: unknown
  maskWidth?: unknown
  maskHeight?: unknown
  data?: Uint8Array | Float32Array | ArrayLike<number> | null
  getAsFloat32Array?: () => Float32Array
  getAsUint8Array?: () => Uint8Array
  [index: number]: number | undefined
}

export type SegmentationMask = Uint8Array | Float32Array | SegmentationMaskBufferLike

// --- MediaPipe result (external boundary) ---

type MediaPipePoseResult = Pick<PoseLandmarkerResult, 'landmarks' | 'worldLandmarks' | 'segmentationMasks'>
type MediaPipeVisionModule = typeof import('@mediapipe/tasks-vision')

// --- Frame contract ---

export interface MaskDimensions {
  width: number | null
  height: number | null
}

export interface FilterTargetSummary {
  target: string
  enabled: boolean
  coordinates: readonly FilterCoordinate[]
  landmarkCount: number
  mode: 'FILTERED' | 'PASSTHROUGH_NO_DATA' | 'BYPASS'
  filteredFrameCount: number
  passthroughFrameCount: number
}

export interface FilterSummary {
  enabled: boolean
  appliedFrameCount: number
  appliedAtMs: number
  parameters: {
    minCutoff: number
    beta: number
    dCutoff: number
  }
  normalized: FilterTargetSummary
  world: FilterTargetSummary
  segmentationMaskPolicy: typeof POSE_LITE_SEGMENTATION_MASK_POLICY
}

export interface FrameContract {
  contractVersion: typeof POSE_LITE_FRAME_CONTRACT_VERSION
  frameIndex: number
  timestamp: string
  timestampMs: number
  source: string
  videoTimeSec: number | null
  normalizedLandmarks: Landmark[]
  worldLandmarks: Landmark[]
  rawLandmarks: {
    normalized: Landmark[]
    world: Landmark[]
  }
  filteredLandmarks: {
    normalized: Landmark[]
    world: Landmark[]
  }
  segmentationMask: SegmentationMask | null
  segmentationMaskRetained: boolean
  segmentationMaskAvailable: boolean
  segmentationMaskPolicy: typeof POSE_LITE_SEGMENTATION_MASK_POLICY
  maskTimestampMs: number | null
  maskDimensions: MaskDimensions
  segmentationMaskWidth: number | null
  segmentationMaskHeight: number | null
  frameAgeMs: number | null
  normalizedLandmarkCount: number
  worldLandmarkCount: number
  rawNormalizedLandmarkCount: number
  rawWorldLandmarkCount: number
  filterSummary: FilterSummary
}

export interface BufferedFrameContract extends Omit<FrameContract, 'segmentationMask' | 'segmentationMaskRetained'> {
  segmentationMask: null
  segmentationMaskRetained: false
}

// --- Loop snapshot ---

export interface LandmarkFilterSnapshot {
  enabled: boolean
  parameters: {
    minCutoff: number
    beta: number
    dCutoff: number
  } | null
  normalized: FilterTargetOptions | null
  world: FilterTargetOptions | null
  appliedFrameCount: number
  lastAppliedTimestampMs: number | null
  segmentationMaskPolicy: typeof POSE_LITE_SEGMENTATION_MASK_POLICY
}

export interface LoopSnapshot {
  isRunning: boolean
  isPaused: boolean
  pauseReason: string | null
  processedFrames: number
  duplicateFramesSkipped: number
  failedFrames: number
  frameBufferSize: number
  maxBufferSize: number
  averageFps: number
  activeAverageFps: number
  instantFps: number
  elapsedMs: number
  activeElapsedMs: number
  useVideoFrameCallback: boolean
  visibilityState: string
  visibilityPauseCount: number
  visibilityResumeCount: number
  latestFrameTimestampMs: number | null
  latestMaskTimestampMs: number | null
  latestMaskDimensions: MaskDimensions
  latestFrameAgeMs: number | null
  landmarkFilter: LandmarkFilterSnapshot
}

// --- Initialize / warmup result types ---

export interface InitializeResult {
  durationMs: number
  warmed: boolean
  fromCache: boolean
  options: PoseLiteCreateOptions
}

export interface WarmupOutputs {
  normalizedLandmarks: boolean
  worldLandmarks: boolean
  segmentationMask: boolean
}

interface DetectionSummary {
  normalizedLandmarkCount: number
  worldLandmarkCount: number
  poseCount: number
  hasNormalizedLandmarks: boolean
  hasWorldLandmarks: boolean
  hasSegmentationMask: boolean
}

export interface WarmupResult {
  durationMs: number
  processedFrames: number
  successfulFrames: number
  validContractFrames: number
  outputs: WarmupOutputs
  lastSuccessTimestampMs: number | null
  lastDetectionSummary: DetectionSummary | null
}

// --- Session controller ---

export interface PoseLiteSession {
  initialize: (options?: { signal?: AbortSignal }) => Promise<InitializeResult>
  warmUp: (videoElement: HTMLVideoElement, options?: WarmUpOptions) => Promise<WarmupResult>
  startInferenceLoop: (videoElement: HTMLVideoElement, options?: StartInferenceLoopOptions) => LoopSnapshot
  pauseInferenceLoop: (reason?: string) => boolean
  resumeInferenceLoop: (reason?: string) => boolean
  stopInferenceLoop: (reason?: string) => LoopSnapshot
  getLatestFrameContract: () => FrameContract | null
  getFrameBuffer: () => BufferedFrameContract[]
  getLoopSnapshot: () => LoopSnapshot
  dispose: () => void
  getPhase: () => PoseLitePhase
  getLandmarker: () => PoseLandmarker | null
}

export interface WarmUpOptions {
  signal?: AbortSignal
  frameCount?: number
  successfulFrames?: number
  timeoutMs?: number
  freshnessWindowMs?: number
  requireSegmentationMask?: boolean
}

export interface StartInferenceLoopOptions {
  signal?: AbortSignal
  onFrame?: FrameCallback
  onDuplicateFrame?: DuplicateFrameCallback
  maxBufferSize?: number
  pauseWhenHidden?: boolean
  emitFrameEvents?: boolean
  landmarkFilter?: Partial<FilterOptions>
}

export type FrameCallback = (frame: FrameContract, snapshot: LoopSnapshot) => void
export type DuplicateFrameCallback = (info: { frameKey: string; duplicateFramesSkipped: number }) => void

export interface CreatePoseLiteSessionOptions {
  onPhaseChange?: (payload: { phase: PoseLitePhase; detail: string; ts: string }) => void
  onEvent?: (payload: { type: string; event: string; phase: PoseLitePhase; ts: string; [key: string]: unknown }) => void
  createOptions?: Partial<PoseLiteCreateOptions>
  warningMs?: number
  timeoutMs?: number
}

// --- Internal helper types ---

interface FrameMeta {
  callbackTimestampMs?: number
  presentedFrames?: number
  mediaTimeSec?: number
  videoTimeSec?: number
  source?: string
}

interface TargetFilterRuntime {
  landmarks: Record<FilterCoordinate, OneEuroFilter>[]
  filteredFrameCount: number
  passthroughFrameCount: number
}

interface LandmarkFilterRuntime {
  options: FilterOptions
  normalized: TargetFilterRuntime
  world: TargetFilterRuntime
  appliedFrameCount: number
  lastAppliedTimestampMs: number | null
}

interface LoopRuntime {
  isRunning: boolean
  isPaused: boolean
  pauseReason: string | null
  startedAtMs: number | null
  stoppedAtMs: number | null
  activeStartedAtMs: number | null
  activeElapsedMs: number
  processedFrames: number
  duplicateFramesSkipped: number
  failedFrames: number
  frameIndex: number
  lastInferenceTimestampMs: number | null
  lastProcessedTimestampMs: number | null
  instantFps: number
  lastProcessedFrameKey: string | null
  latestFrameContract: FrameContract | null
  frameBuffer: BufferedFrameContract[]
  maxBufferSize: number
  pauseWhenHidden: boolean
  emitFrameEvents: boolean
  visibilityPauseCount: number
  visibilityResumeCount: number
  latestMaskTimestampMs: number | null
  latestMaskDimensions: MaskDimensions
  videoElement: HTMLVideoElement | null
  animationFrameId: number | null
  videoFrameCallbackId: number | null
  useVideoFrameCallback: boolean
  landmarkFilterRuntime: LandmarkFilterRuntime
  onFrame: FrameCallback | null
  onDuplicateFrame: DuplicateFrameCallback | null
  visibilityHandler: (() => void) | null
  signal: AbortSignal | null
  abortHandler: (() => void) | null
}

// --- Internal utility functions ---

interface TimeoutError extends Error {
  code: string
}

function createTimeoutError(stage: string, timeoutMs: number): TimeoutError {
  const error = new Error(`${stage} timed out after ${timeoutMs}ms.`) as TimeoutError
  error.code = `${stage}_TIMEOUT`
  return error
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

function ensureNotAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) {
    throw createAbortError()
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  stage: string,
  timeoutMs: number,
  signal?: AbortSignal | null,
): Promise<T> {
  if (!timeoutMs) {
    return promise
  }

  let timeoutId: ReturnType<typeof setTimeout>
  let abortHandler: (() => void) | undefined

  const timeoutPromise = new Promise<never>((_, reject) => {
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

function buildCreateOptions(overrides: Partial<PoseLiteCreateOptions> = {}): PoseLiteCreateOptions {
  return {
    ...POSE_LITE_CREATE_DEFAULTS,
    ...overrides,
    baseOptions: {
      ...POSE_LITE_CREATE_DEFAULTS.baseOptions,
      ...(overrides.baseOptions || {}),
    },
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum)
}

function resolveBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function resolveNumber(
  value: unknown,
  fallback: number,
  { min, max }: { min?: number; max?: number } = {},
): number {
  if (!Number.isFinite(value)) {
    return fallback
  }

  let resolved = value as number

  if (Number.isFinite(min)) {
    resolved = Math.max(resolved, min!)
  }

  if (Number.isFinite(max)) {
    resolved = Math.min(resolved, max!)
  }

  return resolved
}

function resolveCoordinates(
  coordinates: unknown,
  fallback: readonly FilterCoordinate[],
): FilterCoordinate[] {
  if (!Array.isArray(coordinates)) {
    return [...fallback]
  }

  const filtered = coordinates.filter(
    (coordinate: unknown): coordinate is FilterCoordinate =>
      (POSE_LITE_FILTER_COORDINATES as readonly string[]).includes(coordinate as string),
  )
  const deduped = [...new Set(filtered)]

  if (deduped.length === 0) {
    return [...fallback]
  }

  return deduped
}

function buildFilterOptions(overrides: Partial<FilterOptions> = {}): FilterOptions {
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
        enabled: resolveBoolean(
          (overrides.targets as Partial<FilterOptions['targets']> | undefined)?.normalized?.enabled,
          defaults.targets.normalized.enabled,
        ),
        coordinates: resolveCoordinates(
          (overrides.targets as Partial<FilterOptions['targets']> | undefined)?.normalized?.coordinates,
          defaults.targets.normalized.coordinates,
        ),
      },
      world: {
        enabled: resolveBoolean(
          (overrides.targets as Partial<FilterOptions['targets']> | undefined)?.world?.enabled,
          defaults.targets.world.enabled,
        ),
        coordinates: resolveCoordinates(
          (overrides.targets as Partial<FilterOptions['targets']> | undefined)?.world?.coordinates,
          defaults.targets.world.coordinates,
        ),
      },
    },
  }
}

function cloneLandmarks(landmarks: Landmark[] | undefined | null): Landmark[] {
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

// --- 1-Euro filter implementation ---

class LowPassFilter {
  raw: number | null
  smoothed: number | null

  constructor() {
    this.raw = null
    this.smoothed = null
  }

  hasLastValue(): boolean {
    return Number.isFinite(this.raw)
  }

  lastValue(): number | null {
    return this.raw
  }

  filter(value: number, alpha: number): number {
    if (!Number.isFinite(value)) {
      return value
    }

    const boundedAlpha = clamp(alpha, 0, 1)

    if (!Number.isFinite(this.smoothed)) {
      this.smoothed = value
    } else {
      this.smoothed = boundedAlpha * value + (1 - boundedAlpha) * this.smoothed!
    }

    this.raw = value
    return this.smoothed!
  }
}

class OneEuroFilter {
  options: FilterOptions
  valueFilter: LowPassFilter
  derivativeFilter: LowPassFilter
  lastTimestampMs: number | null

  constructor(options: FilterOptions) {
    this.options = options
    this.valueFilter = new LowPassFilter()
    this.derivativeFilter = new LowPassFilter()
    this.lastTimestampMs = null
  }

  alpha(cutoffHz: number, dtSec: number): number {
    const cutoff = Math.max(cutoffHz, 0.001)
    const tau = 1 / (2 * Math.PI * cutoff)
    return 1 / (1 + tau / dtSec)
  }

  resolveDeltaTimeSec(timestampMs: number): number {
    const fallbackDtSec = 1 / this.options.defaultFrequencyHz

    if (!Number.isFinite(timestampMs)) {
      return fallbackDtSec
    }

    if (!Number.isFinite(this.lastTimestampMs)) {
      this.lastTimestampMs = timestampMs
      return fallbackDtSec
    }

    const rawDtSec = (timestampMs - this.lastTimestampMs!) / 1000
    this.lastTimestampMs = timestampMs

    if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) {
      return fallbackDtSec
    }

    return clamp(rawDtSec, this.options.minAllowedDtSec, this.options.maxAllowedDtSec)
  }

  filter(value: number, timestampMs: number): number {
    if (!Number.isFinite(value)) {
      return value
    }

    const dtSec = this.resolveDeltaTimeSec(timestampMs)
    const derivative = this.valueFilter.hasLastValue()
      ? (value - this.valueFilter.lastValue()!) / dtSec
      : 0
    const derivativeAlpha = this.alpha(this.options.dCutoff, dtSec)
    const smoothedDerivative = this.derivativeFilter.filter(derivative, derivativeAlpha)
    const cutoff = this.options.minCutoff + this.options.beta * Math.abs(smoothedDerivative)
    const valueAlpha = this.alpha(cutoff, dtSec)

    return this.valueFilter.filter(value, valueAlpha)
  }
}

function createLandmarkCoordinateFilters(
  filterOptions: FilterOptions,
  coordinates: readonly FilterCoordinate[],
): Record<FilterCoordinate, OneEuroFilter> {
  const filters: Partial<Record<FilterCoordinate, OneEuroFilter>> = {}

  coordinates.forEach((coordinate) => {
    filters[coordinate] = new OneEuroFilter(filterOptions)
  })

  return filters as Record<FilterCoordinate, OneEuroFilter>
}

function createTargetFilterRuntime(): TargetFilterRuntime {
  return {
    landmarks: [],
    filteredFrameCount: 0,
    passthroughFrameCount: 0,
  }
}

function createLandmarkFilterRuntime(filterOptions: FilterOptions): LandmarkFilterRuntime {
  return {
    options: filterOptions,
    normalized: createTargetFilterRuntime(),
    world: createTargetFilterRuntime(),
    appliedFrameCount: 0,
    lastAppliedTimestampMs: null,
  }
}

function ensureLandmarkFilterBanks(
  targetRuntime: TargetFilterRuntime,
  landmarkCount: number,
  filterOptions: FilterOptions,
  coordinates: readonly FilterCoordinate[],
): void {
  for (let index = targetRuntime.landmarks.length; index < landmarkCount; index += 1) {
    targetRuntime.landmarks.push(createLandmarkCoordinateFilters(filterOptions, coordinates))
  }

  if (targetRuntime.landmarks.length > landmarkCount) {
    targetRuntime.landmarks.length = landmarkCount
  }
}

interface FilterLandmarkTargetParams {
  rawLandmarks: Landmark[] | undefined | null
  timestampMs: number
  filterOptions: FilterOptions
  targetRuntime: TargetFilterRuntime
  targetOptions: FilterTargetOptions
  targetLabel: string
}

interface FilterLandmarkTargetResult {
  landmarks: Landmark[]
  summary: FilterTargetSummary
}

function filterLandmarkTarget({
  rawLandmarks,
  timestampMs,
  filterOptions,
  targetRuntime,
  targetOptions,
  targetLabel,
}: FilterLandmarkTargetParams): FilterLandmarkTargetResult {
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

      nextLandmark[coordinate] = coordinateFilters[coordinate].filter(rawValue!, timestampMs)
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

interface ApplyLandmarkFilteringParams {
  rawNormalizedLandmarks: Landmark[]
  rawWorldLandmarks: Landmark[]
  timestampMs: number
  filterRuntime: LandmarkFilterRuntime
}

interface ApplyLandmarkFilteringResult {
  normalizedLandmarks: Landmark[]
  worldLandmarks: Landmark[]
  summary: FilterSummary
}

function applyLandmarkFiltering({
  rawNormalizedLandmarks,
  rawWorldLandmarks,
  timestampMs,
  filterRuntime,
}: ApplyLandmarkFilteringParams): ApplyLandmarkFilteringResult {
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

function summarizePoseResult(result: MediaPipePoseResult | null | undefined): DetectionSummary {
  const normalizedLandmarkCount = Array.isArray(result?.landmarks?.[0])
    ? result!.landmarks![0].length
    : 0
  const worldLandmarkCount = Array.isArray(result?.worldLandmarks?.[0])
    ? result!.worldLandmarks![0].length
    : 0
  const segmentationMaskAvailable = Boolean(result?.segmentationMasks?.[0])

  return {
    normalizedLandmarkCount,
    worldLandmarkCount,
    poseCount: Array.isArray(result?.landmarks) ? result!.landmarks!.length : 0,
    hasNormalizedLandmarks: normalizedLandmarkCount === 33,
    hasWorldLandmarks: worldLandmarkCount === 33,
    hasSegmentationMask: segmentationMaskAvailable,
  }
}

function ensureVideoReady(videoElement: HTMLVideoElement | null): void {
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

function waitForNextVideoFrame(
  videoElement: HTMLVideoElement,
  signal?: AbortSignal | null,
): Promise<void> {
  ensureNotAborted(signal)

  return new Promise((resolve, reject) => {
    let animationFrameId: number | null = null
    let videoFrameCallbackId: number | null = null

    const cleanup = (): void => {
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

    const handleAbort = (): void => {
      cleanup()
      reject(createAbortError())
    }

    const finish = (): void => {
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

    const poll = (): void => {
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

function getDocumentVisibilityState(): string {
  if (typeof document === 'undefined') {
    return 'unknown'
  }

  return document.visibilityState || 'visible'
}

function resolveMaskDimensionValue(value: unknown): number | null {
  if (!Number.isFinite(value) || (value as number) <= 0) {
    return null
  }

  return Math.max(1, Math.round(value as number))
}

function extractSegmentationMaskDimensions(segmentationMask: SegmentationMask | null): MaskDimensions {
  if (!segmentationMask || typeof segmentationMask !== 'object') {
    return {
      width: null,
      height: null,
    }
  }

  const maskMeta = segmentationMask as SegmentationMaskBufferLike

  const width = resolveMaskDimensionValue(
    maskMeta.width ?? maskMeta.cols ?? maskMeta.imageWidth ?? maskMeta.maskWidth,
  )
  const height = resolveMaskDimensionValue(
    maskMeta.height ?? maskMeta.rows ?? maskMeta.imageHeight ?? maskMeta.maskHeight,
  )

  return {
    width,
    height,
  }
}

function getErrorCode(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code
  }

  if (error instanceof Error && error.name) {
    return error.name
  }

  return fallback
}

function resolveActiveElapsedMs(loopRuntime: LoopRuntime, referenceMs: number = nowMs()): number {
  const activeElapsedMs = Math.max(loopRuntime.activeElapsedMs || 0, 0)

  if (!loopRuntime.isRunning || loopRuntime.isPaused || !Number.isFinite(loopRuntime.activeStartedAtMs)) {
    return activeElapsedMs
  }

  return activeElapsedMs + Math.max(referenceMs - loopRuntime.activeStartedAtMs!, 0)
}

function commitActiveElapsedMs(loopRuntime: LoopRuntime, referenceMs: number = nowMs()): void {
  loopRuntime.activeElapsedMs = resolveActiveElapsedMs(loopRuntime, referenceMs)
  loopRuntime.activeStartedAtMs = null
}

function createLoopRuntime(filterOptions: FilterOptions = buildFilterOptions()): LoopRuntime {
  return {
    isRunning: false,
    isPaused: false,
    pauseReason: null,
    startedAtMs: null,
    stoppedAtMs: null,
    activeStartedAtMs: null,
    activeElapsedMs: 0,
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
    latestMaskTimestampMs: null,
    latestMaskDimensions: {
      width: null,
      height: null,
    },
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

function buildFrameKey(frameMeta: Partial<FrameMeta> = {}): string | null {
  if (Number.isFinite(frameMeta.presentedFrames)) {
    return `presented-${frameMeta.presentedFrames}`
  }

  if (Number.isFinite(frameMeta.mediaTimeSec)) {
    return `media-${Math.round(frameMeta.mediaTimeSec! * 1000)}`
  }

  if (Number.isFinite(frameMeta.videoTimeSec)) {
    return `video-${Math.round(frameMeta.videoTimeSec! * 1000)}`
  }

  return null
}

interface CreateFrameContractParams {
  rawNormalizedLandmarks: Landmark[]
  rawWorldLandmarks: Landmark[]
  filteredNormalizedLandmarks: Landmark[]
  filteredWorldLandmarks: Landmark[]
  segmentationMask: SegmentationMask | null
  maskTimestampMs: number | null
  maskDimensions: MaskDimensions
  frameAgeMs: number | null
  frameTimestampMs: number
  frameIndex: number
  source: string
  videoElement: HTMLVideoElement | null
  filterSummary: FilterSummary
}

function createFrameContract({
  rawNormalizedLandmarks,
  rawWorldLandmarks,
  filteredNormalizedLandmarks,
  filteredWorldLandmarks,
  segmentationMask,
  maskTimestampMs,
  maskDimensions,
  frameAgeMs,
  frameTimestampMs,
  frameIndex,
  source,
  videoElement,
  filterSummary,
}: CreateFrameContractParams): FrameContract {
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
    videoTimeSec: Number.isFinite(videoElement?.currentTime) ? videoElement!.currentTime : null,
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
    segmentationMaskRetained: Boolean(segmentationMask),
    segmentationMaskAvailable: Boolean(segmentationMask),
    segmentationMaskPolicy: POSE_LITE_SEGMENTATION_MASK_POLICY,
    maskTimestampMs: Number.isFinite(maskTimestampMs) ? maskTimestampMs : null,
    maskDimensions: maskDimensions || { width: null, height: null },
    segmentationMaskWidth: maskDimensions?.width ?? null,
    segmentationMaskHeight: maskDimensions?.height ?? null,
    frameAgeMs: Number.isFinite(frameAgeMs) ? frameAgeMs : null,
    normalizedLandmarkCount: filteredNormalized.length,
    worldLandmarkCount: filteredWorld.length,
    rawNormalizedLandmarkCount: rawNormalized.length,
    rawWorldLandmarkCount: rawWorld.length,
    filterSummary,
  }
}

function createBufferedFrameContract(frameContract: FrameContract): BufferedFrameContract {
  return {
    ...frameContract,
    segmentationMask: null,
    segmentationMaskRetained: false,
  }
}

function buildLoopSnapshot(loopRuntime: LoopRuntime): LoopSnapshot {
  const elapsedMs =
    Number.isFinite(loopRuntime.startedAtMs) && !Number.isFinite(loopRuntime.stoppedAtMs)
      ? Math.max(nowMs() - loopRuntime.startedAtMs!, 0)
      : Number.isFinite(loopRuntime.startedAtMs) && Number.isFinite(loopRuntime.stoppedAtMs)
      ? Math.max(loopRuntime.stoppedAtMs! - loopRuntime.startedAtMs!, 0)
      : 0

  const activeElapsedMs = resolveActiveElapsedMs(loopRuntime)
  const averageFps = elapsedMs > 0 ? (loopRuntime.processedFrames * 1000) / elapsedMs : 0
  const activeAverageFps = activeElapsedMs > 0 ? (loopRuntime.processedFrames * 1000) / activeElapsedMs : 0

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
    activeAverageFps,
    instantFps: loopRuntime.instantFps,
    elapsedMs,
    activeElapsedMs,
    useVideoFrameCallback: loopRuntime.useVideoFrameCallback,
    visibilityState: getDocumentVisibilityState(),
    visibilityPauseCount: loopRuntime.visibilityPauseCount,
    visibilityResumeCount: loopRuntime.visibilityResumeCount,
    latestFrameTimestampMs: loopRuntime.latestFrameContract?.timestampMs || null,
    latestMaskTimestampMs: loopRuntime.latestFrameContract?.maskTimestampMs || null,
    latestMaskDimensions: loopRuntime.latestFrameContract?.maskDimensions || loopRuntime.latestMaskDimensions,
    latestFrameAgeMs: loopRuntime.latestFrameContract?.frameAgeMs ?? null,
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

// --- Main factory ---

export function createPoseLiteSession({
  onPhaseChange,
  onEvent,
  createOptions,
  warningMs = POSE_LITE_INIT_DEFAULTS.warningMs,
  timeoutMs = POSE_LITE_INIT_DEFAULTS.timeoutMs,
}: CreatePoseLiteSessionOptions = {}): PoseLiteSession {
  let phase: PoseLitePhase = POSE_LITE_PHASES.idle
  let poseLandmarker: PoseLandmarker | null = null
  let warningTimeoutId: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  let loopRuntime: LoopRuntime = createLoopRuntime()

  const emitPhaseChange = (nextPhase: PoseLitePhase, detail: string): void => {
    phase = nextPhase
    onPhaseChange?.({
      phase: nextPhase,
      detail,
      ts: new Date().toISOString(),
    })
  }

  const emitEvent = (event: string, payload: Record<string, unknown> = {}): void => {
    onEvent?.({
      type: 'event',
      event,
      phase,
      ts: new Date().toISOString(),
      ...payload,
    })
  }

  const cancelPendingFrameRequest = (): void => {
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

  const detachLoopSignal = (): void => {
    if (loopRuntime.signal && loopRuntime.abortHandler) {
      loopRuntime.signal.removeEventListener('abort', loopRuntime.abortHandler)
    }

    loopRuntime.signal = null
    loopRuntime.abortHandler = null
  }

  const detachVisibilityHandler = (): void => {
    if (loopRuntime.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', loopRuntime.visibilityHandler)
    }

    loopRuntime.visibilityHandler = null
  }

  const pauseInferenceLoop = (reason: string = 'MANUAL_PAUSE'): boolean => {
    if (!loopRuntime.isRunning || loopRuntime.isPaused) {
      return false
    }

    const stateBefore = loopRuntime.isPaused ? 'paused' : 'running'

    commitActiveElapsedMs(loopRuntime)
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

  const scheduleNextFrame = (): void => {
    if (!loopRuntime.isRunning || loopRuntime.isPaused || !loopRuntime.videoElement) {
      return
    }

    if (loopRuntime.useVideoFrameCallback) {
      loopRuntime.videoFrameCallbackId = loopRuntime.videoElement.requestVideoFrameCallback(
        (timestampMs: number, metadata: VideoFrameCallbackMetadata) => {
          loopRuntime.videoFrameCallbackId = null

          processFrame({
            callbackTimestampMs: timestampMs,
            presentedFrames: metadata?.presentedFrames,
            mediaTimeSec: metadata?.mediaTime,
            source: 'video_frame_callback',
          })
        },
      )
      return
    }

    loopRuntime.animationFrameId = requestAnimationFrame((timestampMs: number) => {
      loopRuntime.animationFrameId = null

      processFrame({
        callbackTimestampMs: timestampMs,
        videoTimeSec: loopRuntime.videoElement!.currentTime,
        source: 'animation_frame',
      })
    })
  }

  const resumeInferenceLoop = (reason: string = 'MANUAL_RESUME'): boolean => {
    if (!loopRuntime.isRunning || !loopRuntime.isPaused) {
      return false
    }

    const stateBefore = 'paused'

    loopRuntime.isPaused = false
    loopRuntime.pauseReason = null
    loopRuntime.activeStartedAtMs = nowMs()

    emitEvent(POSE_LITE_EVENTS.loopResumed, {
      reason,
      stateBefore,
      stateAfter: 'running',
      loopSnapshot: buildLoopSnapshot(loopRuntime),
    })

    scheduleNextFrame()
    return true
  }

  const stopInferenceLoop = (reason: string = 'MANUAL_STOP'): LoopSnapshot => {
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
    commitActiveElapsedMs(loopRuntime, loopRuntime.stoppedAtMs)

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

  const processFrame = (frameMeta: FrameMeta = {}): void => {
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
      ? frameMeta.callbackTimestampMs!
      : nowMs()

    const inferenceTimestampMs = Number.isFinite(loopRuntime.lastInferenceTimestampMs)
      ? Math.max(rawTimestampMs, loopRuntime.lastInferenceTimestampMs! + 0.01)
      : rawTimestampMs

    try {
      const result: MediaPipePoseResult = poseLandmarker.detectForVideo(loopRuntime.videoElement, inferenceTimestampMs)
      const rawNormalizedLandmarks: Landmark[] = Array.isArray(result?.landmarks?.[0]) ? result.landmarks![0] : []
      const rawWorldLandmarks: Landmark[] = Array.isArray(result?.worldLandmarks?.[0]) ? result.worldLandmarks![0] : []
      const segmentationMask: SegmentationMask | null = (result?.segmentationMasks?.[0] as unknown as SegmentationMask) || null

      if (segmentationMask) {
        loopRuntime.latestMaskTimestampMs = inferenceTimestampMs
        loopRuntime.latestMaskDimensions = extractSegmentationMaskDimensions(segmentationMask)
      }

      const maskTimestampMs = Number.isFinite(loopRuntime.latestMaskTimestampMs)
        ? loopRuntime.latestMaskTimestampMs
        : null
      const maskDimensions: MaskDimensions = {
        width: loopRuntime.latestMaskDimensions?.width ?? null,
        height: loopRuntime.latestMaskDimensions?.height ?? null,
      }
      const frameAgeMs = Number.isFinite(maskTimestampMs)
        ? Math.max(inferenceTimestampMs - maskTimestampMs!, 0)
        : null

      loopRuntime.frameIndex += 1
      loopRuntime.processedFrames += 1
      loopRuntime.lastInferenceTimestampMs = inferenceTimestampMs
      loopRuntime.lastProcessedFrameKey = frameKey

      if (Number.isFinite(loopRuntime.lastProcessedTimestampMs)) {
        const deltaMs = inferenceTimestampMs - loopRuntime.lastProcessedTimestampMs!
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
        maskTimestampMs,
        maskDimensions,
        frameAgeMs,
        frameTimestampMs: inferenceTimestampMs,
        frameIndex: loopRuntime.frameIndex,
        source: frameMeta.source || 'unknown',
        videoElement: loopRuntime.videoElement,
        filterSummary: filteredFrame.summary,
      })

      loopRuntime.latestFrameContract = frameContract
      loopRuntime.frameBuffer.push(createBufferedFrameContract(frameContract))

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
          maskTimestampMs: frameContract.maskTimestampMs,
          maskDimensions: frameContract.maskDimensions,
          frameAgeMs: frameContract.frameAgeMs,
          segmentationMaskPolicy: frameContract.segmentationMaskPolicy,
          filterSummary: frameContract.filterSummary,
          loopSnapshot: buildLoopSnapshot(loopRuntime),
        })
      }

      loopRuntime.onFrame?.(frameContract, buildLoopSnapshot(loopRuntime))
    } catch (error) {
      loopRuntime.failedFrames += 1

      emitEvent(POSE_LITE_EVENTS.frameFailed, {
        message: (error as Error).message,
        code: getErrorCode(error, 'POSE_FRAME_FAILED'),
        loopSnapshot: buildLoopSnapshot(loopRuntime),
      })
    }

    scheduleNextFrame()
  }

  const startInferenceLoop = (
    videoElement: HTMLVideoElement,
    {
      signal,
      onFrame,
      onDuplicateFrame,
      maxBufferSize = POSE_LITE_LOOP_DEFAULTS.maxBufferSize,
      pauseWhenHidden = POSE_LITE_LOOP_DEFAULTS.pauseWhenHidden,
      emitFrameEvents = POSE_LITE_LOOP_DEFAULTS.emitFrameEvents,
      landmarkFilter = POSE_LITE_FILTER_DEFAULTS,
    }: StartInferenceLoopOptions = {},
  ): LoopSnapshot => {
    if (!poseLandmarker) {
      throw new Error('Pose Lite must be initialized before starting the inference loop.')
    }

    ensureNotAborted(signal)
    ensureVideoReady(videoElement)

    stopInferenceLoop('RESTART_LOOP')

    const normalizedBufferSize = Number.isFinite(maxBufferSize)
      ? Math.max(1, Math.round(maxBufferSize))
      : POSE_LITE_LOOP_DEFAULTS.maxBufferSize

    const filterOptions = buildFilterOptions(landmarkFilter as Partial<FilterOptions>)
    const loopStartedAtMs = nowMs()

    loopRuntime = {
      ...createLoopRuntime(filterOptions),
      isRunning: true,
      startedAtMs: loopStartedAtMs,
      activeStartedAtMs: loopStartedAtMs,
      maxBufferSize: normalizedBufferSize,
      pauseWhenHidden,
      emitFrameEvents,
      videoElement,
      useVideoFrameCallback: typeof videoElement.requestVideoFrameCallback === 'function',
      onFrame: onFrame || null,
      onDuplicateFrame: onDuplicateFrame || null,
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

  const getLatestFrameContract = (): FrameContract | null => loopRuntime.latestFrameContract

  const getFrameBuffer = (): BufferedFrameContract[] => [...loopRuntime.frameBuffer]

  const getLoopSnapshot = (): LoopSnapshot => buildLoopSnapshot(loopRuntime)

  const dispose = (): void => {
    disposed = true
    clearTimeout(warningTimeoutId!)

    stopInferenceLoop('SESSION_DISPOSED')

    if (typeof poseLandmarker?.close === 'function') {
      poseLandmarker.close()
    }

    poseLandmarker = null
    emitPhaseChange(POSE_LITE_PHASES.stopped, 'Pose Lite session stopped.')
    emitEvent(POSE_LITE_EVENTS.stopped)
  }

  const initialize = async ({ signal }: { signal?: AbortSignal } = {}): Promise<InitializeResult> => {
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
      const { FilesetResolver, PoseLandmarker }: MediaPipeVisionModule = await import('@mediapipe/tasks-vision')

      ensureNotAborted(signal)

      const vision = await withTimeout(
        FilesetResolver.forVisionTasks(POSE_LITE_WASM_ROOT),
        'POSE_WASM_LOAD',
        timeoutMs,
        signal,
      )

      ensureNotAborted(signal)
      emitPhaseChange(POSE_LITE_PHASES.creatingLandmarker, 'Creating Pose Lite landmarker.')

      const preferredDelegate = String(resolvedOptions.baseOptions?.delegate || 'GPU').toUpperCase()
      const delegateSequence = preferredDelegate === 'GPU' ? ['GPU', 'CPU'] : [preferredDelegate]
      let selectedDelegate = preferredDelegate
      let fallbackFromDelegate: string | null = null
      let lastDelegateError: (Error & { code?: string }) | null = null

      for (let index = 0; index < delegateSequence.length; index += 1) {
        const delegate = delegateSequence[index]
        const createOptionsWithDelegate = {
          ...resolvedOptions,
          baseOptions: {
            ...resolvedOptions.baseOptions,
            delegate,
          },
        }

        try {
          poseLandmarker = await withTimeout(
            PoseLandmarker.createFromOptions(vision, createOptionsWithDelegate),
            'POSE_INIT',
            timeoutMs,
            signal,
          )
          selectedDelegate = delegate

          if (index > 0) {
            fallbackFromDelegate = delegateSequence[index - 1]
            emitEvent('POSE_INIT_DELEGATE_FALLBACK', {
              fromDelegate: fallbackFromDelegate,
              toDelegate: delegate,
              reason: lastDelegateError?.message || 'POSE_INIT_FAILED_ON_PRIMARY_DELEGATE',
              code: lastDelegateError?.code || lastDelegateError?.name || 'POSE_INIT_ERROR',
            })
          }

          break
        } catch (error) {
          lastDelegateError = error as Error & { code?: string }

          if (index === delegateSequence.length - 1) {
            throw error
          }

          emitEvent('POSE_INIT_DELEGATE_RETRY', {
            failedDelegate: delegate,
            nextDelegate: delegateSequence[index + 1],
            reason: (error as Error).message,
            code: getErrorCode(error, 'POSE_INIT_ERROR'),
          })
        }
      }

      const effectiveOptions: PoseLiteCreateOptions = {
        ...resolvedOptions,
        baseOptions: {
          ...resolvedOptions.baseOptions,
          delegate: selectedDelegate,
        },
      }

      clearTimeout(warningTimeoutId!)

      const durationMs = nowMs() - initStartedAtMs
      emitPhaseChange(POSE_LITE_PHASES.ready, 'Pose Lite is ready for warm-up.')
      emitEvent(POSE_LITE_EVENTS.initReady, {
        model: 'pose_landmarker_lite',
        durationMs,
        delegate: selectedDelegate,
        fallbackFromDelegate,
        outputSegmentationMasks: resolvedOptions.outputSegmentationMasks,
      })

      return {
        durationMs,
        warmed: false,
        fromCache: false,
        options: effectiveOptions,
      }
    } catch (error) {
      clearTimeout(warningTimeoutId!)

      if (disposed || (error as Error)?.name === 'AbortError') {
        throw error
      }

      poseLandmarker = null
      emitPhaseChange(POSE_LITE_PHASES.failed, (error as Error).message)
      emitEvent(POSE_LITE_EVENTS.initFailed, {
        model: 'pose_landmarker_lite',
        message: (error as Error).message,
        code: getErrorCode(error, 'POSE_INIT_ERROR'),
      })
      throw error
    }
  }

  const warmUp = async (
    videoElement: HTMLVideoElement,
    {
      signal,
      frameCount = POSE_LITE_WARMUP_DEFAULTS.frameCount,
      successfulFrames = POSE_LITE_WARMUP_DEFAULTS.successfulFrames,
      timeoutMs: warmupTimeoutMs = POSE_LITE_WARMUP_DEFAULTS.timeoutMs,
      freshnessWindowMs = POSE_LITE_WARMUP_DEFAULTS.freshnessWindowMs,
      requireSegmentationMask = POSE_LITE_WARMUP_DEFAULTS.requireSegmentationMask,
    }: WarmUpOptions = {},
  ): Promise<WarmupResult> => {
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
    let lastSuccessTimestampMs: number | null = null
    let lastDetectionSummary: DetectionSummary | null = null
    const outputs: WarmupOutputs = {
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
        const result: MediaPipePoseResult = poseLandmarker.detectForVideo(videoElement, frameTimestampMs)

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
      if (disposed || (error as Error)?.name === 'AbortError') {
        throw error
      }

      emitPhaseChange(POSE_LITE_PHASES.failed, (error as Error).message)
      emitEvent(POSE_LITE_EVENTS.warmupFailed, {
        message: (error as Error).message,
        code: getErrorCode(error, 'POSE_WARMUP_ERROR'),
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
    getPhase: (): PoseLitePhase => phase,
    getLandmarker: (): PoseLandmarker | null => poseLandmarker,
  }
}
