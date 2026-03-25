'use client'

import { useMemo } from 'react'

import { CAMERA_SESSION_STATE } from '../../lib/vision/camera'
import { POSE_LITE_EVENTS, POSE_LITE_FRAME_CONTRACT_VERSION } from '../../lib/vision/pose-lite-session'
import type { LoopSnapshot } from '../../lib/vision/pose-lite-session'
import OverlayRenderer from './components/OverlayRenderer'
import TaskLogExporter from './components/TaskLogExporter'
import {
  BODY_MEASUREMENT_EVENTS,
  CAMERA_LABELS,
  POSE_LABELS,
  POSE_OVERLAY_EVENTS,
  POSE_SESSION_RESTART_POLICY,
  QUALITY_GATE_EVENTS,
  SESSION_RECOVERY_EVENTS,
  TRACKING_PROFILE_OPTIONS,
  USER_INPUT_VALIDATION,
} from './constants'
import { useVisionHarness } from './hooks/useVisionHarness'
import type { RuntimeEvent } from './hooks/useVisionHarness'
import styles from './page.module.css'

interface RuntimeEventEntry extends RuntimeEvent {
  trigger?: string
  stateBefore?: string
  stateAfter?: string
  attempt?: number
  requested?: string
  frameRate?: number
  errorName?: string
  errorCode?: string
  resolution?: string
  gradeCap?: string
  usingFallback?: boolean
  stoppedTrackCount?: number
  profileLabel?: string
  profileId?: string
  overlayLandmarkSource?: string
  landmarkFilterEnabled?: boolean
  landmarkFilter?: {
    enabled?: boolean
    minCutoff?: number
    beta?: number
    dCutoff?: number
  } | null
  toggleSeq?: number
  overlayEnabled?: boolean
  renderedLandmarkCount?: number
  renderedSegmentCount?: number
  renderDurationMs?: number
  reason?: string
  code?: string
  message?: string
  loopSnapshot?: LoopSnapshot | null
  cleanupStepCount?: number
  poseSessionRestartPolicy?: string
  rejectReasons?: string[]
  warnings?: string[]
  passed?: boolean
  confidence?: number
  stablePassCount?: number
  consecutiveRejectCount?: number
  lastRejectReasons?: string[]
  measurement_method?: string
  accuracy_grade?: string
  confidence_score?: number
  measurement_provenance?: string
  stable?: boolean
  method?: string
  confidencePenalty?: number
  lastAttemptedPath?: string
  durationMs?: number
  phase?: string
}

function formatMs(value: number | undefined | null): string {
  if (typeof value !== 'number') {
    return '-'
  }

  return `${value.toFixed(1)}ms`
}

function formatFps(value: number | undefined | null): string {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '-'
  }

  return `${value.toFixed(1)} fps`
}

function formatFilterCoordinates(coordinates: readonly string[] | undefined | null): string {
  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    return '-'
  }

  return coordinates.join(', ')
}

function formatPass(value: boolean | undefined | null): string {
  if (typeof value !== 'boolean') {
    return '-'
  }

  return value ? 'pass' : 'fail'
}

function summarizeRuntimeEvent(entry: RuntimeEventEntry): string {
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

  if (entry.event === 'POSE_INIT_DELEGATE_RETRY') {
    return `${entry.failedDelegate || 'GPU'} 실패 -> ${entry.nextDelegate || 'CPU'} 재시도`
  }

  if (entry.event === 'POSE_INIT_DELEGATE_FALLBACK') {
    return `${entry.fromDelegate || 'GPU'} -> ${entry.toDelegate || 'CPU'} fallback 적용`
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

  if (entry.event === QUALITY_GATE_EVENTS.evaluated) {
    const rejectReasons = entry.rejectReasons ?? []
    const warnings = entry.warnings ?? []
    const rejectSuffix = rejectReasons.length > 0 ? ` · ${rejectReasons.join(', ')}` : ''
    const warnSuffix = warnings.length > 0 ? ` · warn: ${warnings.join(', ')}` : ''
    return `${entry.passed ? 'PASS' : 'REJECT'} · ${entry.grade} (cap ${entry.gradeCap}) · conf ${typeof entry.confidence === 'number' ? entry.confidence.toFixed(2) : '-'}${rejectSuffix}${warnSuffix}`
  }

  if (entry.event === QUALITY_GATE_EVENTS.stateChanged) {
    return `${entry.stateBefore} -> ${entry.stateAfter} · stable ${entry.stablePassCount ?? 0} · reject ${entry.consecutiveRejectCount ?? 0}`
  }

  if (entry.event === QUALITY_GATE_EVENTS.userInputRecommended) {
    return `reject count ${entry.consecutiveRejectCount} · reasons: ${entry.lastRejectReasons?.join(', ') || '-'}`
  }

  if (entry.event === BODY_MEASUREMENT_EVENTS.computed) {
    return `${entry.measurement_method} · ${entry.accuracy_grade} · conf ${typeof entry.confidence_score === 'number' ? entry.confidence_score.toFixed(2) : '-'} · ${entry.measurement_provenance || '-'} · stable ${entry.stable ? 'yes' : 'no'}`
  }

  if (entry.event === BODY_MEASUREMENT_EVENTS.pathSelected) {
    return `${entry.method} · ${entry.grade} · penalty ${entry.confidencePenalty ?? 0}`
  }

  if (entry.event === BODY_MEASUREMENT_EVENTS.userInputRequired) {
    return `${entry.reason || 'unknown'} · last path ${entry.lastAttemptedPath || '-'}`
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

export default function VisionBootstrapPage() {
  const {
    previewFrameRef,
    videoRef,
    cameraState,
    posePhase,
    poseMessage,
    events,
    metrics,
    loopSnapshot,
    latestFrameContract,
    overlayEnabled,
    overlayStats,
    errorMessage,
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
    sessionRecovery,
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
  } = useVisionHarness()

  const latestLoopEvent = useMemo(
    () => events.find((entry) => entry.event === POSE_LITE_EVENTS.loopStarted),
    [events],
  )
  const visibleEvents = useMemo(() => events.slice(0, 12), [events])

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <section className={styles.hero}>
          <div>
            <p className={styles.eyebrow}>Track W / E3-A</p>
            <h1 className={styles.title}>Pose loop + body measurement harness</h1>
            <p className={styles.description}>
              `/vision-bootstrap`는 카메라 → Pose → QualityGate → BodyMeasurement 전체 파이프라인을
              점검합니다. LITE_MEASURE 모드에서 1Hz 측정, temporal smoothing, fallback 경로 전환을
              확인합니다. 키/몸무게 입력 시 BMI 보간이 적용됩니다.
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
          <OverlayRenderer
            previewFrameRef={previewFrameRef}
            videoRef={videoRef}
            cameraState={cameraState}
            posePhase={posePhase}
            loopSnapshot={loopSnapshot}
            trackingProfile={trackingProfile}
            resolution={metrics?.resolution}
            errorMessage={errorMessage}
            onEvent={appendEvent}
            onStateChange={handleOverlayStateChange}
            onRegisterController={registerOverlayController}
          />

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
                  {(metrics?.trackingProfile?.overlayLandmarkSource || trackingProfile.overlayLandmarkSource) ===
                  'raw'
                    ? 'raw landmarks'
                    : 'filtered landmarks'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Requested profile</span>
                <strong>{metrics?.requestedProfile || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Actual profile</span>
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
                <strong>{metrics ? (metrics.usingFallback ? 'used' : 'not used') : '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Profile satisfied</span>
                <strong>{formatPass(metrics?.cameraProvenance?.requestedProfileSatisfied)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Actual profile id</span>
                <strong>{metrics?.cameraProvenance?.actualProfileId || '-'}</strong>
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
                <span>Init delegate</span>
                <strong>{metrics?.poseInitDelegate || '-'}</strong>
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
                <strong>{metrics ? `${metrics.successfulFrames}/${metrics.processedFrames}` : '-'}</strong>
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
                <span>Loop active FPS</span>
                <strong>{formatFps(loopSnapshot?.activeAverageFps)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Loop active elapsed</span>
                <strong>{formatMs(loopSnapshot?.activeElapsedMs)}</strong>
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
                <span>Mask timestamp</span>
                <strong>
                  {Number.isFinite(latestFrameContract?.maskTimestampMs)
                    ? formatMs(latestFrameContract!.maskTimestampMs)
                    : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Frame age</span>
                <strong>{formatMs(latestFrameContract?.frameAgeMs)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Mask dimensions</span>
                <strong>
                  {Number.isFinite(latestFrameContract?.segmentationMaskWidth) &&
                  Number.isFinite(latestFrameContract?.segmentationMaskHeight)
                    ? `${latestFrameContract!.segmentationMaskWidth}x${latestFrameContract!.segmentationMaskHeight}`
                    : '-'}
                </strong>
              </div>
              <div className={styles.metricCard}>
                <span>Mask retained</span>
                <strong>{formatPass(latestFrameContract?.segmentationMaskRetained)}</strong>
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
                  : '{"rawLandmarks":{"normalized":[],"world":[]},"filteredLandmarks":{"normalized":[],"world":[]},"segmentationMask":null,"maskTimestampMs":null,"maskDimensions":{"width":null,"height":null},"frameAgeMs":null,"filterSummary":null}'}
              </pre>
            </div>
            <div className={styles.footnote}>
              Camera ladder: 1280x720 -&gt; 960x540 -&gt; 640x480. provenance는 requested/actual profile을 함께
              기록하고, `usingFallback`은 actual 기준으로 계산합니다. 성능 판정은 pause 구간 제외
              `activeAverageFps`를 사용합니다. hidden 탭 자동 pause, visible 복귀 자동 resume, buffer는 최신
              12프레임 유지(장기 보관 시 raw segmentation mask는 retention하지 않음). Pose init은
              `GPU -&gt; CPU` 1회 fallback을 적용합니다.
            </div>
          </article>
        </section>

        {qualityGateSnapshot && (
          <section className={styles.logPanel}>
            <div className={styles.panelHeader}>
              <h2>QualityGate</h2>
              <span className={styles.badge}>{qualityGateSnapshot.gateState}</span>
            </div>
            <div className={styles.metricGrid}>
              <div className={styles.metricCard}>
                <span>Gate state</span>
                <strong>{qualityGateSnapshot.gateState}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Verdict</span>
                <strong>{qualityGateSnapshot.lastVerdict?.passed ? 'PASS' : 'REJECT'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Grade</span>
                <strong>{qualityGateSnapshot.lastVerdict?.grade || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Grade cap</span>
                <strong>{qualityGateSnapshot.lastVerdict?.gradeCap || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Confidence</span>
                <strong>{typeof qualityGateSnapshot.lastVerdict?.confidence === 'number' ? qualityGateSnapshot.lastVerdict.confidence.toFixed(2) : '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Stable pass count</span>
                <strong>{qualityGateSnapshot.stablePassCount}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Consecutive reject</span>
                <strong>{qualityGateSnapshot.consecutiveRejectCount}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>User input recommended</span>
                <strong>{qualityGateSnapshot.userInputRecommended ? 'YES' : 'no'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Recommended action</span>
                <strong>{qualityGateSnapshot.recommendedAction || 'none'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Reject reasons</span>
                <strong>{qualityGateSnapshot.lastVerdict?.rejectReasons?.join(', ') || '-'}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>Warnings</span>
                <strong>{qualityGateSnapshot.lastVerdict?.warnings?.join(', ') || '-'}</strong>
              </div>
            </div>
          </section>
        )}

        <section className={styles.logPanel}>
          <div className={styles.panelHeader}>
            <h2>Body measurement</h2>
            <span className={styles.badge}>
              {measurementStable ? 'stable' : measurementResult ? 'measuring' : 'idle'}
            </span>
          </div>

          {userHeightCm === null && (measurementResult || measurementPathInfo) && (
            <div className={styles.heightNotice}>
              정확한 측정을 위해 키를 입력해 주세요. 미입력 시 기본값(170cm)이 적용되며 정확도가 낮아집니다 (confidence penalty).
            </div>
          )}

          <div className={styles.measureInputRow}>
            <label className={styles.measureInputLabel}>
              키 (cm) *
              <input
                className={`${styles.measureInput} ${userHeightCm === null && measurementResult ? styles.measureInputHighlight : ''}`.trim()}
                type="number"
                step="0.1"
                min={USER_INPUT_VALIDATION.heightCm.min}
                max={USER_INPUT_VALIDATION.heightCm.max}
                placeholder="170.0 (미입력 시 기본값)"
                value={userHeightCm ?? ''}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateUserHeightCm(e.target.value)}
              />
              {userHeightCm !== null && (userHeightCm < USER_INPUT_VALIDATION.heightCm.min || userHeightCm > USER_INPUT_VALIDATION.heightCm.max) && (
                <span className={styles.inputWarning}>{USER_INPUT_VALIDATION.heightCm.min}~{USER_INPUT_VALIDATION.heightCm.max}cm 범위로 입력해 주세요.</span>
              )}
            </label>
            <label className={styles.measureInputLabel}>
              몸무게 (kg)
              <input
                className={styles.measureInput}
                type="number"
                step="0.1"
                min={USER_INPUT_VALIDATION.weightKg.min}
                max={USER_INPUT_VALIDATION.weightKg.max}
                placeholder="선택 입력 (BMI 보정)"
                value={userWeightKg ?? ''}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateUserWeightKg(e.target.value)}
              />
              {userWeightKg !== null && (userWeightKg < USER_INPUT_VALIDATION.weightKg.min || userWeightKg > USER_INPUT_VALIDATION.weightKg.max) && (
                <span className={styles.inputWarning}>{USER_INPUT_VALIDATION.weightKg.min}~{USER_INPUT_VALIDATION.weightKg.max}kg 범위로 입력해 주세요.</span>
              )}
            </label>
          </div>

          {measurementUserInputRequired && (
            <div className={styles.userInputPrompt}>
              자동 측정이 불가능합니다. 키와 몸무게를 입력하거나 자세를 조정해 주세요.
            </div>
          )}

          {(measurementResult || measurementSmoothed) && (
            <div className={styles.measureResultSection}>
              <div className={styles.measureMeta}>
                <div className={styles.metricCard}>
                  <span>Method</span>
                  <strong>{measurementResult?.measurement_method || '-'}</strong>
                </div>
                <div className={styles.metricCard}>
                  <span>Grade</span>
                  <strong>{measurementResult?.accuracy_grade || '-'}</strong>
                </div>
                <div className={styles.metricCard}>
                  <span>Confidence</span>
                  <strong>{typeof measurementResult?.confidence_score === 'number' ? measurementResult.confidence_score.toFixed(2) : '-'}</strong>
                </div>
                <div className={styles.metricCard}>
                  <span>Provenance</span>
                  <strong>{measurementProvenance || '-'}</strong>
                </div>
                <div className={styles.metricCard}>
                  <span>Stable</span>
                  <strong>{measurementStable ? 'YES' : 'no'}</strong>
                </div>
                {measurementSmoothingInfo && (
                  <div className={styles.metricCard}>
                    <span>Smoothing</span>
                    <strong>{measurementSmoothingInfo.currentSize}/{measurementSmoothingInfo.windowSize}</strong>
                  </div>
                )}
              </div>

              <div className={styles.measureTable}>
                <div className={styles.measureTableHeader}>
                  <span>항목</span>
                  <span>측정값</span>
                  <span>Smoothed</span>
                </div>
                {([
                  ['어깨 너비', 'shoulder_width_cm'],
                  ['가슴 둘레', 'chest_circumference_cm'],
                  ['허리 둘레', 'waist_circumference_cm'],
                  ['힙 둘레', 'hip_circumference_cm'],
                  ['키', 'height_cm'],
                  ['좌팔 길이', 'arm_length_left_cm'],
                  ['우팔 길이', 'arm_length_right_cm'],
                  ['좌인심', 'inseam_left_cm'],
                  ['우인심', 'inseam_right_cm'],
                  ['몸통 길이', 'torso_length_cm'],
                  ['목-힙', 'neck_to_hip_cm'],
                ] as const).map(([label, field]) => (
                  <div className={styles.measureTableRow} key={field}>
                    <span>{label}</span>
                    <strong>{typeof measurementResult?.[field] === 'number' ? (measurementResult[field] as number).toFixed(1) : '-'}</strong>
                    <strong>{typeof measurementSmoothed?.[field] === 'number' ? (measurementSmoothed[field] as number).toFixed(1) : '-'}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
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
          <TaskLogExporter
            events={events}
            metrics={metrics}
            performanceDiagnostics={performanceDiagnostics}
            loopSnapshot={loopSnapshot}
            latestFrameContract={latestFrameContract}
            overlayEnabled={overlayEnabled}
            overlayStats={overlayStats}
            qualityGate={qualityGateTaskLog}
            trackingProfile={
              performanceDiagnostics?.trackingProfile || {
                id: trackingProfile.id,
                label: trackingProfile.label,
                overlayLandmarkSource: trackingProfile.overlayLandmarkSource,
                landmarkFilterEnabled: trackingProfile.landmarkFilter.enabled,
              }
            }
            defaultTaskId={defaultTaskLogId}
            sessionRecovery={sessionRecovery}
            bodyMeasurement={bodyMeasurementTaskLog}
          />
        </section>
      </div>
    </main>
  )
}
