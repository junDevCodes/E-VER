'use client'

import { useState, useMemo } from 'react'

import { CAMERA_SESSION_STATE } from '@/lib/vision/camera'
import type { AssetState } from './AvatarLoader'
import type { PoseMapperResult } from '@/lib/ar/mhr-skeleton'
import {
  CAMERA_LABELS,
  POSE_LABELS,
  POSE_OVERLAY_EVENTS,
  QUALITY_GATE_EVENTS,
  SESSION_RECOVERY_EVENTS,
  BODY_MEASUREMENT_EVENTS,
  TRACKING_PROFILE_OPTIONS,
  USER_INPUT_VALIDATION,
  POSE_SESSION_RESTART_POLICY,
} from '@/app/vision-harness/constants'
import type { OverlayStats, TrackingProfile } from '@/app/vision-harness/constants'
import { POSE_LITE_EVENTS, POSE_LITE_FRAME_CONTRACT_VERSION } from '@/lib/vision/pose-lite-session'
import TaskLogExporter from '@/app/vision-harness/components/TaskLogExporter'

// ─── Types ───

interface RuntimeEventEntry {
  type: string
  event: string
  ts: string
  [key: string]: any
}

interface QualityGateSnapshot {
  gateState: string
  lastVerdict: any
  stablePassCount: number
  consecutiveRejectCount: number
  userInputRecommended: boolean
  recommendedAction: string
}

interface DebugFabProps {
  // Camera & pose
  cameraState: string
  posePhase: string
  poseMessage: string
  isRunning: boolean
  errorMessage: string
  retryCount: number

  // Metrics
  metrics: any
  loopSnapshot: any
  latestFrameContract: any
  performanceDiagnostics: any
  readinessItems: Array<{ label: string; ready: boolean }>

  // Tracking
  trackingProfileId: string
  trackingProfile: TrackingProfile
  defaultTaskLogId: string
  changeTrackingProfile: (id: string) => void

  // Overlay
  overlayEnabled: boolean
  overlayStats: OverlayStats

  // QualityGate
  qualityGateSnapshot: QualityGateSnapshot | null
  qualityGateTaskLog: any

  // Body measurement
  userHeightCm: number | null
  userWeightKg: number | null
  updateUserHeightCm: (value: string) => void
  updateUserWeightKg: (value: string) => void
  measurementResult: any
  measurementSmoothed: any
  measurementStable: boolean
  measurementSmoothingInfo: any
  measurementPathInfo: any
  measurementUserInputRequired: boolean
  measurementProvenance: string | null
  bodyMeasurementTaskLog: any

  // Events
  events: RuntimeEventEntry[]
  appendEvent: (entry: any) => void

  // Session
  sessionRecovery: any

  // Start / stop
  startHarness: (trigger?: string) => void
  stopHarness: () => void

  // Asset loading (GA-3)
  assetState?: AssetState

  // PoseMapper (GA-2-04)
  poseMapperResultRef?: React.RefObject<PoseMapperResult | null>
}

// ─── Formatters ───

function fmtMs(v: number | undefined | null): string {
  return typeof v === 'number' ? `${v.toFixed(1)}ms` : '-'
}

function fmtFps(v: number | undefined | null): string {
  return typeof v === 'number' && !Number.isNaN(v) ? `${v.toFixed(1)}` : '-'
}

function fmtPass(v: boolean | undefined | null): string {
  return typeof v === 'boolean' ? (v ? 'pass' : 'fail') : '-'
}

function summarizeEvent(entry: RuntimeEventEntry): string {
  if (entry.event === 'CAMERA_STREAM_READY')
    return `${entry.resolution || '-'} @ ${entry.frameRate || '-'}fps`
  if (entry.event === 'CAMERA_REQUEST_FAILED')
    return `${entry.errorCode || 'UNKNOWN'}`
  if (entry.event === QUALITY_GATE_EVENTS.evaluated) {
    const r = entry.rejectReasons?.length > 0 ? ` ${entry.rejectReasons.join(',')}` : ''
    return `${entry.passed ? 'PASS' : 'REJECT'} ${entry.grade} conf:${typeof entry.confidence === 'number' ? entry.confidence.toFixed(2) : '-'}${r}`
  }
  if (entry.event === QUALITY_GATE_EVENTS.stateChanged)
    return `${entry.stateBefore} -> ${entry.stateAfter}`
  if (entry.event === BODY_MEASUREMENT_EVENTS.computed)
    return `${entry.measurement_method} ${entry.accuracy_grade} conf:${typeof entry.confidence_score === 'number' ? entry.confidence_score.toFixed(2) : '-'}`
  if (entry.event === BODY_MEASUREMENT_EVENTS.pathSelected)
    return `${entry.method} ${entry.grade}`
  if (entry.event === BODY_MEASUREMENT_EVENTS.userInputRequired)
    return `${entry.reason || 'unknown'}`
  if (entry.event === SESSION_RECOVERY_EVENTS.recoveryTriggered)
    return `${entry.reason || 'RUNTIME_EXCEPTION'}`
  if (entry.message) return entry.message
  return entry.phase || ''
}

// ─── Tab IDs ───

type TabId = 'status' | 'gate' | 'measure' | 'events' | 'export'

const TABS: { id: TabId; label: string }[] = [
  { id: 'status', label: 'Status' },
  { id: 'gate', label: 'Gate' },
  { id: 'measure', label: 'Measure' },
  { id: 'events', label: 'Log' },
  { id: 'export', label: 'Export' },
]

// ─── Component ───

export default function DebugFab(props: DebugFabProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>('status')

  const {
    cameraState, posePhase, isRunning, metrics, loopSnapshot,
    qualityGateSnapshot, measurementResult, measurementStable,
    events, startHarness, stopHarness, trackingProfileId, changeTrackingProfile,
  } = props

  const fps = loopSnapshot?.activeAverageFps ?? loopSnapshot?.averageFps
  const gateState = qualityGateSnapshot?.gateState || 'pending'
  const visibleEvents = useMemo(() => events.slice(0, 30), [events])

  // Badge color
  const badgeColor = gateState === 'pass' ? 'bg-emerald-500' :
    gateState === 'reject' ? 'bg-red-500' :
    gateState === 'warn' ? 'bg-amber-500' : 'bg-zinc-500'

  return (
    <>
      {/* ─── FAB Button (collapsed) ─── */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-24 right-8 z-50 flex items-center gap-2 bg-black/70 hover:bg-black/80 backdrop-blur-md text-white font-mono text-xs py-2 px-3 rounded-full border border-white/20 shadow-lg transition-all"
        >
          <span className={`w-2 h-2 rounded-full ${badgeColor}`} />
          <span>{fmtFps(fps)} fps</span>
          <span className="text-white/40">|</span>
          <span>{gateState}</span>
          <span className="text-white/40">|</span>
          <span>{measurementStable ? 'stable' : measurementResult ? 'measuring' : 'idle'}</span>
        </button>
      )}

      {/* ─── Expanded Panel ─── */}
      {isOpen && (
        <div className="fixed bottom-24 right-4 z-50 w-[420px] max-h-[70vh] flex flex-col bg-zinc-900/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${badgeColor}`} />
              <span className="text-white/80 font-mono text-xs">
                {fmtFps(fps)} fps | {gateState} | {CAMERA_LABELS[cameraState]}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {/* Start/Stop */}
              {!isRunning ? (
                <button
                  onClick={() => startHarness(cameraState === CAMERA_SESSION_STATE.FAILED ? 'RETRY_BUTTON' : 'INIT')}
                  disabled={isRunning || cameraState === CAMERA_SESSION_STATE.REQUESTING}
                  className="text-[10px] font-mono bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white px-2 py-0.5 rounded"
                >
                  Start
                </button>
              ) : (
                <button
                  onClick={stopHarness}
                  className="text-[10px] font-mono bg-red-600 hover:bg-red-500 text-white px-2 py-0.5 rounded"
                >
                  Stop
                </button>
              )}
              {/* Close */}
              <button
                onClick={() => setIsOpen(false)}
                className="text-white/50 hover:text-white text-lg leading-none"
              >
                &times;
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-white/10">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 py-1.5 text-[11px] font-mono transition-colors ${
                  activeTab === tab.id
                    ? 'text-white bg-white/10 border-b-2 border-emerald-400'
                    : 'text-white/40 hover:text-white/70'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-3 text-white font-mono text-[11px] leading-relaxed">
            {activeTab === 'status' && <StatusTab {...props} />}
            {activeTab === 'gate' && <GateTab {...props} />}
            {activeTab === 'measure' && <MeasureTab {...props} />}
            {activeTab === 'events' && <EventsTab events={visibleEvents} />}
            {activeTab === 'export' && <ExportTab {...props} />}
          </div>
        </div>
      )}
    </>
  )
}

// ─── Metric Row helper ───

function M({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between py-0.5 border-b border-white/5">
      <span className="text-white/50">{label}</span>
      <span className="text-white/90 font-medium">{String(value)}</span>
    </div>
  )
}

// ─── Status Tab ───

function StatusTab(props: DebugFabProps) {
  const { cameraState, posePhase, poseMessage, metrics, loopSnapshot, performanceDiagnostics, trackingProfileId, trackingProfile, changeTrackingProfile, isRunning, retryCount, overlayEnabled, overlayStats, readinessItems, assetState, poseMapperResultRef } = props
  return (
    <div className="space-y-3">
      {/* Tracking mode selector */}
      <div className="flex gap-1 mb-2">
        {TRACKING_PROFILE_OPTIONS.map((p) => (
          <button
            key={p.id}
            onClick={() => changeTrackingProfile(p.id)}
            disabled={isRunning}
            className={`flex-1 py-1 text-[10px] rounded transition-colors ${
              trackingProfileId === p.id
                ? 'bg-emerald-600 text-white'
                : 'bg-white/10 text-white/50 hover:bg-white/20'
            } disabled:opacity-40`}
          >
            {p.shortLabel}
          </button>
        ))}
      </div>

      <M label="Camera" value={CAMERA_LABELS[cameraState]} />
      <M label="Pose" value={POSE_LABELS[posePhase]} />
      <M label="Mode" value={trackingProfile.label} />
      <M label="Grade cap" value={metrics?.gradeCap || '-'} />
      <M label="Resolution" value={metrics?.resolution || '-'} />
      <M label="Camera FPS" value={fmtFps(metrics?.frameRate)} />
      <M label="Retry" value={retryCount} />

      <div className="text-white/30 text-[10px] mt-2 mb-1">Performance</div>
      <M label="Startup" value={fmtMs(metrics?.startupDurationMs)} />
      <M label="Init < 5s" value={fmtPass(performanceDiagnostics.initDurationPass)} />
      <M label="Loop FPS (active)" value={fmtFps(loopSnapshot?.activeAverageFps)} />
      <M label="Loop FPS (instant)" value={fmtFps(loopSnapshot?.instantFps)} />
      <M label="Frames" value={loopSnapshot?.processedFrames ?? '-'} />
      <M label="Dup skips" value={loopSnapshot?.duplicateFramesSkipped ?? '-'} />
      <M label="Inference fail" value={loopSnapshot?.failedFrames ?? '-'} />
      <M label="Desktop >= 60fps" value={fmtPass(performanceDiagnostics.desktopFpsPass)} />
      <M label="Mobile >= 30fps" value={fmtPass(performanceDiagnostics.mobileFpsPass)} />

      <div className="text-white/30 text-[10px] mt-2 mb-1">Overlay</div>
      <M label="Skeleton" value={overlayEnabled ? 'ON' : 'OFF'} />
      <M label="Landmarks" value={overlayEnabled ? overlayStats.renderedLandmarkCount : '-'} />
      <M label="Render" value={overlayEnabled ? fmtMs(overlayStats.renderDurationMs) : '-'} />

      <div className="text-white/30 text-[10px] mt-2 mb-1">Readiness</div>
      {readinessItems.map((item) => (
        <M key={item.label} label={item.label} value={item.ready ? 'ready' : 'pending'} />
      ))}

      <div className="text-white/30 text-[10px] mt-2 mb-1">Assets</div>
      <M label="Avatar" value={assetState?.avatarState || 'idle'} />
      {assetState?.avatarState === 'loading' && <M label="Avatar %" value={`${assetState.avatarProgress}%`} />}
      <M label="Garment" value={assetState?.garmentState || 'idle'} />
      {assetState?.garmentState === 'loading' && <M label="Garment %" value={`${assetState.garmentProgress}%`} />}
      {assetState?.avatarState === 'ready' && <M label="Bones" value={assetState.boneCount} />}
      {assetState?.garmentState === 'ready' && <M label="Skinned meshes" value={assetState.skinnedMeshCount} />}
      {assetState?.avatarState === 'ready' && <M label="Armature" value={assetState.armatureValid ? 'VALID' : 'INVALID'} />}

      <div className="text-white/30 text-[10px] mt-2 mb-1">PoseMapper</div>
      <M label="Confidence" value={poseMapperResultRef?.current ? poseMapperResultRef.current.confidence.toFixed(2) : '-'} />
      <M label="Bones" value={poseMapperResultRef?.current ? poseMapperResultRef.current.boneRotations.size : '-'} />
      <M label="Root Y" value={poseMapperResultRef?.current ? poseMapperResultRef.current.rootPosition.y.toFixed(3) : '-'} />

      {props.errorMessage && (
        <div className="mt-2 p-2 bg-red-500/20 rounded text-red-300 text-[10px]">{props.errorMessage}</div>
      )}
      {assetState?.error && (
        <div className="mt-2 p-2 bg-red-500/20 rounded text-red-300 text-[10px]">{assetState.error}</div>
      )}
    </div>
  )
}

// ─── Gate Tab ───

function GateTab(props: DebugFabProps) {
  const qs = props.qualityGateSnapshot
  if (!qs) return <p className="text-white/30">QualityGate idle</p>

  return (
    <div className="space-y-1">
      <M label="State" value={qs.gateState} />
      <M label="Verdict" value={qs.lastVerdict?.passed ? 'PASS' : 'REJECT'} />
      <M label="Grade" value={qs.lastVerdict?.grade || '-'} />
      <M label="Grade cap" value={qs.lastVerdict?.gradeCap || '-'} />
      <M label="Confidence" value={typeof qs.lastVerdict?.confidence === 'number' ? qs.lastVerdict.confidence.toFixed(2) : '-'} />
      <M label="Stable pass" value={qs.stablePassCount} />
      <M label="Consecutive reject" value={qs.consecutiveRejectCount} />
      <M label="User input rec." value={qs.userInputRecommended ? 'YES' : 'no'} />
      <M label="Action" value={qs.recommendedAction || 'none'} />
      <M label="Reject reasons" value={qs.lastVerdict?.rejectReasons?.join(', ') || '-'} />
      <M label="Warnings" value={qs.lastVerdict?.warnings?.join(', ') || '-'} />
    </div>
  )
}

// ─── Measure Tab ───

function MeasureTab(props: DebugFabProps) {
  const {
    userHeightCm, userWeightKg, updateUserHeightCm, updateUserWeightKg,
    measurementResult, measurementSmoothed, measurementStable,
    measurementSmoothingInfo, measurementProvenance, measurementUserInputRequired,
  } = props

  const FIELDS = [
    ['Shoulder', 'shoulder_width_cm'],
    ['Chest', 'chest_circumference_cm'],
    ['Waist', 'waist_circumference_cm'],
    ['Hip', 'hip_circumference_cm'],
    ['Height', 'height_cm'],
    ['Arm L', 'arm_length_left_cm'],
    ['Arm R', 'arm_length_right_cm'],
    ['Inseam L', 'inseam_left_cm'],
    ['Inseam R', 'inseam_right_cm'],
    ['Torso', 'torso_length_cm'],
    ['Neck-Hip', 'neck_to_hip_cm'],
  ] as const

  return (
    <div className="space-y-2">
      {/* User input */}
      <div className="flex gap-2">
        <label className="flex-1">
          <span className="text-white/40 text-[10px]">Height (cm) *</span>
          <input
            type="number"
            step="0.1"
            min={USER_INPUT_VALIDATION.heightCm.min}
            max={USER_INPUT_VALIDATION.heightCm.max}
            placeholder="170.0"
            value={userHeightCm ?? ''}
            onChange={(e) => updateUserHeightCm(e.target.value)}
            className="w-full mt-0.5 bg-white/10 border border-white/20 rounded px-2 py-1 text-white text-[11px] focus:outline-none focus:border-emerald-400"
          />
        </label>
        <label className="flex-1">
          <span className="text-white/40 text-[10px]">Weight (kg)</span>
          <input
            type="number"
            step="0.1"
            min={USER_INPUT_VALIDATION.weightKg.min}
            max={USER_INPUT_VALIDATION.weightKg.max}
            placeholder="optional"
            value={userWeightKg ?? ''}
            onChange={(e) => updateUserWeightKg(e.target.value)}
            className="w-full mt-0.5 bg-white/10 border border-white/20 rounded px-2 py-1 text-white text-[11px] focus:outline-none focus:border-emerald-400"
          />
        </label>
      </div>

      {measurementUserInputRequired && (
        <div className="p-2 bg-amber-500/20 rounded text-amber-300 text-[10px]">
          Auto measurement unavailable. Please enter height/weight or adjust your pose.
        </div>
      )}

      {/* Meta */}
      <M label="Method" value={measurementResult?.measurement_method || '-'} />
      <M label="Grade" value={measurementResult?.accuracy_grade || '-'} />
      <M label="Confidence" value={typeof measurementResult?.confidence_score === 'number' ? measurementResult.confidence_score.toFixed(2) : '-'} />
      <M label="Provenance" value={measurementProvenance || '-'} />
      <M label="Stable" value={measurementStable ? 'YES' : 'no'} />
      {measurementSmoothingInfo && (
        <M label="Smoothing" value={`${measurementSmoothingInfo.currentSize}/${measurementSmoothingInfo.windowSize}`} />
      )}

      {/* Results table */}
      {(measurementResult || measurementSmoothed) && (
        <div className="mt-2">
          <div className="flex text-white/40 text-[10px] border-b border-white/10 pb-1 mb-1">
            <span className="flex-1">Field</span>
            <span className="w-16 text-right">Raw</span>
            <span className="w-16 text-right">Smooth</span>
          </div>
          {FIELDS.map(([label, field]) => (
            <div key={field} className="flex py-0.5">
              <span className="flex-1 text-white/50">{label}</span>
              <span className="w-16 text-right text-white/90">
                {typeof measurementResult?.[field] === 'number' ? (measurementResult[field] as number).toFixed(1) : '-'}
              </span>
              <span className="w-16 text-right text-emerald-300/80">
                {typeof measurementSmoothed?.[field] === 'number' ? (measurementSmoothed[field] as number).toFixed(1) : '-'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Events Tab ───

function EventsTab({ events }: { events: RuntimeEventEntry[] }) {
  if (events.length === 0) return <p className="text-white/30">No events yet</p>

  return (
    <div className="space-y-1">
      {events.map((entry, i) => (
        <div key={`${entry.event}-${entry.ts}-${i}`} className="border-b border-white/5 pb-1">
          <div className="flex justify-between">
            <span className="text-emerald-400/80 font-medium">{entry.event}</span>
            <span className="text-white/30">{entry.ts?.split('T')[1]?.slice(0, 8) || ''}</span>
          </div>
          <p className="text-white/60 text-[10px]">{summarizeEvent(entry)}</p>
        </div>
      ))}
    </div>
  )
}

// ─── Export Tab ───

function ExportTab(props: DebugFabProps) {
  return (
    <TaskLogExporter
      events={props.events}
      metrics={props.metrics}
      performanceDiagnostics={props.performanceDiagnostics}
      loopSnapshot={props.loopSnapshot}
      latestFrameContract={props.latestFrameContract}
      overlayEnabled={props.overlayEnabled}
      overlayStats={props.overlayStats}
      qualityGate={props.qualityGateTaskLog}
      trackingProfile={
        props.performanceDiagnostics?.trackingProfile || {
          id: props.trackingProfile.id,
          label: props.trackingProfile.label,
          overlayLandmarkSource: props.trackingProfile.overlayLandmarkSource,
          landmarkFilterEnabled: props.trackingProfile.landmarkFilter.enabled,
        }
      }
      defaultTaskId={props.defaultTaskLogId}
      sessionRecovery={props.sessionRecovery}
      bodyMeasurement={props.bodyMeasurementTaskLog}
    />
  )
}
