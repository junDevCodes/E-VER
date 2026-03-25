const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

export const CAMERA_SESSION_STATE = {
  IDLE: 'idle',
  REQUESTING: 'requesting',
  READY: 'ready',
  FAILED: 'failed',
  STOPPED: 'stopped',
} as const

export type CameraSessionState = typeof CAMERA_SESSION_STATE[keyof typeof CAMERA_SESSION_STATE]

export const CAMERA_FAILURE_CODE = {
  BROWSER_UNSUPPORTED: 'BROWSER_UNSUPPORTED',
  INSECURE_CONTEXT: 'INSECURE_CONTEXT',
  DEVICE_NOT_FOUND: 'DEVICE_NOT_FOUND',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  CONSTRAINT_FAILED: 'CONSTRAINT_FAILED',
  MIN_RESOLUTION_NOT_MET: 'MIN_RESOLUTION_NOT_MET',
  DEVICE_BUSY: 'DEVICE_BUSY',
  ABORTED: 'ABORTED',
  UNKNOWN: 'UNKNOWN',
} as const

export type CameraFailureCode = typeof CAMERA_FAILURE_CODE[keyof typeof CAMERA_FAILURE_CODE]

export const MIN_CAPTURE_RESOLUTION = {
  width: 640,
  height: 480,
} as const

export type AccuracyGradeCap = 'premium' | 'standard' | 'estimate'

export interface CameraResolutionProfile {
  readonly id: string
  readonly label: string
  readonly width: number
  readonly height: number
  readonly frameRate: number
  readonly gradeCap: AccuracyGradeCap
  readonly note: string
}

export const CAMERA_RESOLUTION_PROFILES: readonly CameraResolutionProfile[] = [
  {
    id: 'hd-720p',
    label: '1280x720',
    width: 1280,
    height: 720,
    frameRate: 30,
    gradeCap: 'premium',
    note: 'Track W premium ceiling candidate (side pose + HD)',
  },
  {
    id: 'qhd-540p',
    label: '960x540',
    width: 960,
    height: 540,
    frameRate: 30,
    gradeCap: 'estimate',
    note: 'estimate fallback preserving 16:9 framing',
  },
  {
    id: 'vga-480p',
    label: '640x480',
    width: 640,
    height: 480,
    frameRate: 30,
    gradeCap: 'estimate',
    note: 'minimum accepted capture floor',
  },
] as const

export interface CameraStateTransition {
  readonly from: CameraSessionState
  readonly trigger: string
  readonly to: CameraSessionState
  readonly note: string
}

export const CAMERA_STATE_TRANSITIONS: readonly CameraStateTransition[] = [
  {
    from: CAMERA_SESSION_STATE.IDLE,
    trigger: 'start request',
    to: CAMERA_SESSION_STATE.REQUESTING,
    note: 'permission prompt and device enumeration begin',
  },
  {
    from: CAMERA_SESSION_STATE.REQUESTING,
    trigger: 'stream ready',
    to: CAMERA_SESSION_STATE.READY,
    note: 'requested stream acquired and metadata recorded',
  },
  {
    from: CAMERA_SESSION_STATE.REQUESTING,
    trigger: 'bootstrap failure',
    to: CAMERA_SESSION_STATE.FAILED,
    note: 'permission, device, secure-context, or resolution failure',
  },
  {
    from: CAMERA_SESSION_STATE.FAILED,
    trigger: 'retry',
    to: CAMERA_SESSION_STATE.REQUESTING,
    note: 'user-triggered recovery path',
  },
  {
    from: CAMERA_SESSION_STATE.READY,
    trigger: 'stop',
    to: CAMERA_SESSION_STATE.STOPPED,
    note: 'all tracks stopped and UI returns to standby',
  },
  {
    from: CAMERA_SESSION_STATE.STOPPED,
    trigger: 'restart',
    to: CAMERA_SESSION_STATE.REQUESTING,
    note: 'same bootstrap path reused after cleanup',
  },
] as const

interface CameraBootstrapErrorDetails {
  attempts?: AttemptResult[]
  support?: CameraSupportSnapshot & { videoInputCount?: number | null }
  actual?: ActualSettings
  errorName?: string
}

class CameraBootstrapError extends Error {
  code: CameraFailureCode
  attempts?: AttemptResult[]
  support?: CameraSupportSnapshot & { videoInputCount?: number | null }
  actual?: ActualSettings
  errorName?: string

  constructor(code: CameraFailureCode, message: string, details: CameraBootstrapErrorDetails = {}) {
    super(message)
    this.name = 'CameraBootstrapError'
    this.code = code
    Object.assign(this, details)
  }
}

function isClientRuntime(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined'
}

function isSecureCameraContext(): boolean {
  if (!isClientRuntime()) {
    return false
  }

  if (window.isSecureContext) {
    return true
  }

  return LOCAL_HOSTS.has(window.location.hostname)
}

interface MediaConstraints {
  audio: false
  video: {
    facingMode: string
    width: { ideal: number }
    height: { ideal: number }
    aspectRatio: { ideal: number }
    frameRate: { ideal: number; max: number }
  }
}

function buildConstraints(profile: CameraResolutionProfile): MediaConstraints {
  return {
    audio: false,
    video: {
      facingMode: 'user',
      width: { ideal: profile.width },
      height: { ideal: profile.height },
      aspectRatio: { ideal: profile.width / profile.height },
      frameRate: { ideal: profile.frameRate, max: profile.frameRate },
    },
  }
}

interface NormalizedError {
  code: CameraFailureCode
  name: string
  message: string
}

function normalizeError(error: { name?: string } | null | undefined): NormalizedError {
  const name = error?.name || 'Error'

  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        code: CAMERA_FAILURE_CODE.PERMISSION_DENIED,
        name,
        message: getCameraFailureMessage(CAMERA_FAILURE_CODE.PERMISSION_DENIED),
      }
    case 'NotFoundError':
      return {
        code: CAMERA_FAILURE_CODE.DEVICE_NOT_FOUND,
        name,
        message: getCameraFailureMessage(CAMERA_FAILURE_CODE.DEVICE_NOT_FOUND),
      }
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return {
        code: CAMERA_FAILURE_CODE.CONSTRAINT_FAILED,
        name,
        message: getCameraFailureMessage(CAMERA_FAILURE_CODE.CONSTRAINT_FAILED),
      }
    case 'NotReadableError':
    case 'TrackStartError':
      return {
        code: CAMERA_FAILURE_CODE.DEVICE_BUSY,
        name,
        message: getCameraFailureMessage(CAMERA_FAILURE_CODE.DEVICE_BUSY),
      }
    case 'AbortError':
      return {
        code: CAMERA_FAILURE_CODE.ABORTED,
        name,
        message: getCameraFailureMessage(CAMERA_FAILURE_CODE.ABORTED),
      }
    default:
      return {
        code: CAMERA_FAILURE_CODE.UNKNOWN,
        name,
        message: getCameraFailureMessage(CAMERA_FAILURE_CODE.UNKNOWN),
      }
  }
}

interface AttemptResult {
  attempt: number
  profileId: string
  requestedLabel: string
  requestedFrameRate: number
  status: 'success' | 'failed'
  [key: string]: unknown
}

function createAttemptResult(
  profile: CameraResolutionProfile,
  index: number,
  status: 'success' | 'failed',
  extras: Record<string, unknown> = {},
): AttemptResult {
  return {
    attempt: index + 1,
    profileId: profile.id,
    requestedLabel: profile.label,
    requestedFrameRate: profile.frameRate,
    status,
    ...extras,
  }
}

async function getVideoInputCount(): Promise<number | null> {
  if (!isClientRuntime() || !navigator.mediaDevices?.enumerateDevices) {
    return null
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.filter((device) => device.kind === 'videoinput').length
  } catch {
    return null
  }
}

interface ActualSettings {
  width: number
  height: number
  frameRate: number
  label: string
  gradeCap: string
}

function normalizeActualSettings(track: MediaStreamTrack | null, profile: CameraResolutionProfile): ActualSettings {
  const settings = track?.getSettings?.() || {}
  const width = Number(settings.width || profile.width)
  const height = Number(settings.height || profile.height)
  const frameRate = Number(settings.frameRate || profile.frameRate)

  return {
    width,
    height,
    frameRate,
    label: formatResolution(width, height),
    gradeCap: getAccuracyGradeCap(width, height),
  }
}

function doesActualSatisfyProfile(
  actual: ActualSettings | null,
  profile: CameraResolutionProfile | null,
): boolean {
  if (!actual || !profile) {
    return false
  }

  return actual.width >= profile.width && actual.height >= profile.height
}

interface ResolvedProfile {
  profile: CameraResolutionProfile | null
  index: number
}

function resolveActualProfile(
  actual: ActualSettings,
  profiles: readonly CameraResolutionProfile[],
): ResolvedProfile {
  for (let index = 0; index < profiles.length; index += 1) {
    const profile = profiles[index]

    if (doesActualSatisfyProfile(actual, profile)) {
      return {
        profile,
        index,
      }
    }
  }

  return {
    profile: null,
    index: -1,
  }
}

export interface ResolutionProvenance {
  requestedProfileId: string | null
  requestedProfileLabel: string | null
  requestedProfileSatisfied: boolean
  actualProfileId: string | null
  actualProfileLabel: string | null
  actualProfileIndex: number
  primaryProfileId: string | null
  primaryProfileLabel: string | null
  primaryProfileSatisfied: boolean
  usingFallback: boolean
}

function buildResolutionProvenance(
  actual: ActualSettings,
  requestedProfile: CameraResolutionProfile | null,
  profiles: readonly CameraResolutionProfile[],
): ResolutionProvenance {
  const primaryProfile = profiles[0] || null
  const actualProfile = resolveActualProfile(actual, profiles)
  const requestedProfileSatisfied = doesActualSatisfyProfile(actual, requestedProfile)
  const primaryProfileSatisfied = doesActualSatisfyProfile(actual, primaryProfile)

  return {
    requestedProfileId: requestedProfile?.id || null,
    requestedProfileLabel: requestedProfile?.label || null,
    requestedProfileSatisfied,
    actualProfileId: actualProfile.profile?.id || null,
    actualProfileLabel: actualProfile.profile?.label || null,
    actualProfileIndex: actualProfile.index,
    primaryProfileId: primaryProfile?.id || null,
    primaryProfileLabel: primaryProfile?.label || null,
    primaryProfileSatisfied,
    usingFallback: !primaryProfileSatisfied,
  }
}

function isAcceptedResolution(actual: ActualSettings): boolean {
  return actual.width >= MIN_CAPTURE_RESOLUTION.width && actual.height >= MIN_CAPTURE_RESOLUTION.height
}

export function formatResolution(width: number, height: number): string {
  if (!width || !height) {
    return '-'
  }

  return `${width}x${height}`
}

export function getAccuracyGradeCap(width: number, height: number): string {
  if (!width || !height) {
    return 'unknown'
  }

  // E3-03: >= 1280x720이면 premium 상한 (측면+정면 결합 시 달성 가능)
  if (width >= 1280 && height >= 720) {
    return 'premium'
  }

  if (width >= 640 && height >= 480) {
    return 'estimate'
  }

  return 'reject'
}

export function getCameraFailureMessage(code: CameraFailureCode): string {
  switch (code) {
    case CAMERA_FAILURE_CODE.BROWSER_UNSUPPORTED:
      return '이 브라우저는 Camera API를 지원하지 않아 webcam 부트스트랩을 시작할 수 없습니다.'
    case CAMERA_FAILURE_CODE.INSECURE_CONTEXT:
      return '카메라 권한은 HTTPS 또는 localhost 보안 컨텍스트에서만 요청할 수 있습니다.'
    case CAMERA_FAILURE_CODE.DEVICE_NOT_FOUND:
      return '사용 가능한 카메라 장치를 찾지 못했습니다. 장치 연결 상태를 먼저 확인해 주세요.'
    case CAMERA_FAILURE_CODE.PERMISSION_DENIED:
      return '카메라 권한이 거부되었습니다. 브라우저 권한 설정을 열고 다시 시도해 주세요.'
    case CAMERA_FAILURE_CODE.CONSTRAINT_FAILED:
      return '목표 해상도를 만족하지 못해 fallback 협상을 진행했지만 사용 가능한 스트림을 찾지 못했습니다.'
    case CAMERA_FAILURE_CODE.MIN_RESOLUTION_NOT_MET:
      return '획득된 해상도가 640x480 미만이라 Track W 측정 경로에 사용할 수 없습니다.'
    case CAMERA_FAILURE_CODE.DEVICE_BUSY:
      return '카메라가 다른 앱에서 사용 중이거나 브라우저가 장치를 읽지 못했습니다.'
    case CAMERA_FAILURE_CODE.ABORTED:
      return '카메라 초기화가 중단되었습니다. 장치 연결 상태를 확인한 뒤 재시도해 주세요.'
    default:
      return '알 수 없는 카메라 초기화 오류가 발생했습니다.'
  }
}

export interface CameraSupportSnapshot {
  secureContext: boolean
  mediaDevicesSupported: boolean
  hasNavigator: boolean
  videoInputCount?: number | null
}

export function getCameraSupportSnapshot(): CameraSupportSnapshot {
  if (!isClientRuntime()) {
    return {
      secureContext: false,
      mediaDevicesSupported: false,
      hasNavigator: false,
    }
  }

  return {
    secureContext: isSecureCameraContext(),
    mediaDevicesSupported: Boolean(navigator.mediaDevices?.getUserMedia),
    hasNavigator: true,
  }
}

export interface OnAttemptPayload {
  stage: 'start' | 'success' | 'failed'
  attempt: number
  profile: CameraResolutionProfile
  constraints?: MediaConstraints
  error?: CameraBootstrapError
  actual?: ActualSettings
}

export interface RequestCameraStreamOptions {
  profiles?: readonly CameraResolutionProfile[]
  onAttempt?: (payload: OnAttemptPayload) => void
}

export interface CameraStreamResult {
  stream: MediaStream
  attempts: AttemptResult[]
  selectedProfile: CameraResolutionProfile
  usingFallback: boolean
  actual: ActualSettings
  provenance: ResolutionProvenance
  support: CameraSupportSnapshot & { videoInputCount: number | null }
}

export async function requestCameraStream(options: RequestCameraStreamOptions = {}): Promise<CameraStreamResult> {
  const profiles = options.profiles || CAMERA_RESOLUTION_PROFILES
  const support = getCameraSupportSnapshot()
  const attempts: AttemptResult[] = []

  if (!support.mediaDevicesSupported) {
    throw new CameraBootstrapError(
      CAMERA_FAILURE_CODE.BROWSER_UNSUPPORTED,
      getCameraFailureMessage(CAMERA_FAILURE_CODE.BROWSER_UNSUPPORTED),
      { attempts, support }
    )
  }

  if (!support.secureContext) {
    throw new CameraBootstrapError(
      CAMERA_FAILURE_CODE.INSECURE_CONTEXT,
      getCameraFailureMessage(CAMERA_FAILURE_CODE.INSECURE_CONTEXT),
      { attempts, support }
    )
  }

  const videoInputCount = await getVideoInputCount()

  for (let index = 0; index < profiles.length; index += 1) {
    const profile = profiles[index]
    const constraints = buildConstraints(profile)

    options.onAttempt?.({
      stage: 'start',
      attempt: index + 1,
      profile,
      constraints,
    })

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      const track = stream.getVideoTracks()[0]

      if (!track) {
        stopCameraStream(stream)

        throw new CameraBootstrapError(
          CAMERA_FAILURE_CODE.DEVICE_NOT_FOUND,
          getCameraFailureMessage(CAMERA_FAILURE_CODE.DEVICE_NOT_FOUND)
        )
      }

      const actual = normalizeActualSettings(track, profile)

      if (!isAcceptedResolution(actual)) {
        stopCameraStream(stream)

        const resolutionError = new CameraBootstrapError(
          CAMERA_FAILURE_CODE.MIN_RESOLUTION_NOT_MET,
          getCameraFailureMessage(CAMERA_FAILURE_CODE.MIN_RESOLUTION_NOT_MET),
          {
            actual,
          }
        )

        attempts.push(
          createAttemptResult(profile, index, 'failed', {
            errorCode: resolutionError.code,
            errorName: resolutionError.name,
            actualResolution: actual.label,
            actualFrameRate: actual.frameRate,
          })
        )

        options.onAttempt?.({
          stage: 'failed',
          attempt: index + 1,
          profile,
          error: resolutionError,
          actual,
        })

        continue
      }

      const provenance = buildResolutionProvenance(actual, profile, profiles)

      const successAttempt = createAttemptResult(profile, index, 'success', {
        actualResolution: actual.label,
        actualFrameRate: actual.frameRate,
        gradeCap: actual.gradeCap,
        ...provenance,
      })

      attempts.push(successAttempt)

      options.onAttempt?.({
        stage: 'success',
        attempt: index + 1,
        profile,
        actual,
      })

      return {
        stream,
        attempts,
        selectedProfile: profile,
        usingFallback: provenance.usingFallback,
        actual,
        provenance,
        support: {
          ...support,
          videoInputCount,
        },
      }
    } catch (error) {
      const normalized = error instanceof CameraBootstrapError
        ? error
        : (() => {
            const errorInfo = normalizeError(error as { name?: string })

            return new CameraBootstrapError(errorInfo.code, errorInfo.message, {
              errorName: errorInfo.name,
            })
          })()

      attempts.push(
        createAttemptResult(profile, index, 'failed', {
          errorCode: normalized.code,
          errorName: normalized.errorName || normalized.name,
        })
      )

      options.onAttempt?.({
        stage: 'failed',
        attempt: index + 1,
        profile,
        error: normalized,
      })

      if (
        normalized.code === CAMERA_FAILURE_CODE.PERMISSION_DENIED ||
        normalized.code === CAMERA_FAILURE_CODE.DEVICE_NOT_FOUND ||
        normalized.code === CAMERA_FAILURE_CODE.DEVICE_BUSY ||
        normalized.code === CAMERA_FAILURE_CODE.ABORTED ||
        normalized.code === CAMERA_FAILURE_CODE.UNKNOWN
      ) {
        throw new CameraBootstrapError(normalized.code, normalized.message, {
          errorName: normalized.errorName || normalized.name,
          attempts,
          support: {
            ...support,
            videoInputCount,
          },
        })
      }
    }
  }

  throw new CameraBootstrapError(
    CAMERA_FAILURE_CODE.CONSTRAINT_FAILED,
    getCameraFailureMessage(CAMERA_FAILURE_CODE.CONSTRAINT_FAILED),
    {
      attempts,
      support: {
        ...support,
        videoInputCount,
      },
    }
  )
}

export function stopCameraStream(stream: MediaStream | null | undefined): number {
  if (!stream) {
    return 0
  }

  const tracks = stream.getTracks()
  tracks.forEach((track) => track.stop())
  return tracks.length
}
