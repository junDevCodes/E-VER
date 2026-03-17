'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  CAMERA_LABELS,
  OVERLAY_EVENT_THROTTLE_MS,
  OVERLAY_MIN_VISIBILITY,
  OVERLAY_STATS_INITIAL,
  POSE_LABELS,
  POSE_OVERLAY_EVENTS,
  POSE_OVERLAY_SEGMENTS,
} from '../constants'
import type { OverlayStats, TrackingProfile } from '../constants'
import styles from '../page.module.css'

interface Landmark {
  x: number
  y: number
  z?: number
  visibility?: number
  presence?: number
}

interface CoverTransform {
  renderWidth: number
  renderHeight: number
  offsetX: number
  offsetY: number
}

interface ProjectedPoint {
  x: number
  y: number
  visibility: number
}

interface CanvasState {
  context: CanvasRenderingContext2D
  width: number
  height: number
}

interface FrameContract {
  rawLandmarks?: { normalized?: Landmark[] }
  filteredLandmarks?: { normalized?: Landmark[] }
  normalizedLandmarks?: Landmark[]
  frameIndex: number
  [key: string]: any
}

interface LoopSnapshot {
  isPaused?: boolean
  isRunning?: boolean
  [key: string]: any
}

interface QualityHint {
  passed: boolean
  warnings?: string[]
}

interface SilhouettePart {
  label: string
  yNorm: number
  xLeftNorm: number
  xRightNorm: number
  widthPx: number
}

interface OverlayEvent {
  type: string
  event: string
  ts: string
  [key: string]: any
}

interface OverlayStateChangePayload {
  overlayEnabled: boolean
  overlayStats: OverlayStats
}

interface ClearOverlayOptions {
  reason?: string
  emitEvent?: boolean
  renderSkippedWhenOff?: boolean
  overlayEnabledValue?: boolean
  stateBefore?: string
  stateAfter?: string
  loopState?: string
  toggleSeq?: number
}

/**
 * dev/debug overlay 제어 인터페이스.
 * useVisionHarness가 overlay 전부 off일 때 drawFrame/setMaskPixels/setSilhouetteData 호출을
 * 생략하므로, 이 인터페이스의 메서드는 overlay가 활성 상태에서만 호출된다.
 */
export interface OverlayController {
  syncCanvas: () => CanvasState | null
  clearOverlay: (options?: ClearOverlayOptions) => boolean
  drawFrame: (frameContract: FrameContract, loopStateSnapshot: LoopSnapshot, overlayLandmarkSource?: string) => void
  resetSessionState: () => void
  setQualityHint: (verdict: QualityHint | null) => void
  setSilhouetteData: (data: SilhouettePart[] | null) => void
  setMaskPixels: (pixels: Float32Array | Uint8Array | null, w: number, h: number) => void
  getState: () => {
    overlayEnabled: boolean
    silhouetteEnabled: boolean
    maskOverlayEnabled: boolean
    overlayStats: OverlayStats
  }
}

interface OverlayRendererProps {
  previewFrameRef: React.RefObject<HTMLDivElement | null>
  videoRef: React.RefObject<HTMLVideoElement | null>
  cameraState: string
  posePhase: string
  loopSnapshot: LoopSnapshot | null
  trackingProfile: TrackingProfile
  resolution: string | undefined
  errorMessage: string
  onEvent: ((event: OverlayEvent) => void) | undefined
  onStateChange: ((state: OverlayStateChangePayload) => void) | undefined
  onRegisterController: ((controller: OverlayController | null) => void) | undefined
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

function resolveLandmarkVisibility(landmark: Landmark | null | undefined): number {
  if (Number.isFinite(landmark?.visibility)) {
    return landmark!.visibility as number
  }

  if (Number.isFinite(landmark?.presence)) {
    return landmark!.presence as number
  }

  return 1
}

function createCoverTransform(
  viewportWidth: number,
  viewportHeight: number,
  sourceWidth: number,
  sourceHeight: number,
): CoverTransform {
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

function projectLandmarkToViewport(
  landmark: Landmark | null | undefined,
  transform: CoverTransform,
): ProjectedPoint | null {
  if (!Number.isFinite(landmark?.x) || !Number.isFinite(landmark?.y)) {
    return null
  }

  return {
    x: landmark!.x * transform.renderWidth + transform.offsetX,
    y: landmark!.y * transform.renderHeight + transform.offsetY,
    visibility: resolveLandmarkVisibility(landmark),
  }
}

function resolveOverlayLandmarks(
  frameContract: FrameContract | null,
  overlayLandmarkSource: string = 'filtered',
): Landmark[] {
  if (overlayLandmarkSource === 'raw') {
    return Array.isArray(frameContract?.rawLandmarks?.normalized) ? frameContract!.rawLandmarks!.normalized! : []
  }

  if (Array.isArray(frameContract?.filteredLandmarks?.normalized)) {
    return frameContract!.filteredLandmarks!.normalized!
  }

  return Array.isArray(frameContract?.normalizedLandmarks) ? frameContract!.normalizedLandmarks! : []
}

const SILHOUETTE_COLORS: Readonly<Record<string, string>> = Object.freeze({
  chest: 'rgba(255, 120, 180, 0.85)',
  waist: 'rgba(120, 200, 255, 0.85)',
  hip: 'rgba(255, 200, 80, 0.85)',
})

const SILHOUETTE_LABEL_MAP: Readonly<Record<string, string>> = Object.freeze({
  chest: 'Chest',
  waist: 'Waist',
  hip: 'Hip',
})

/**
 * 비전 검증 하네스(/vision-bootstrap) 전용 dev/debug 오버레이 렌더러.
 *
 * 서비스 기능이 아니라 개발 검증 도구이며, 프로덕션 서비스 UI에서는 사용하지 않는다.
 * - Skeleton overlay: 포즈 랜드마크/세그먼트 시각화
 * - Mask overlay: 세그멘테이션 마스크 시각화 (초록 반투명)
 * - Width overlay: chest/waist/hip 실루엣 너비 바
 * - Quality hint: QualityGate verdict 기반 빨강/노랑 테두리
 *
 * overlay가 전부 off이면 useVisionHarness에서 drawFrame 호출 자체를 생략하여
 * syncCanvas, clearRect, overlay data 계산 비용이 모두 제거된다.
 */
export default function OverlayRenderer({
  previewFrameRef,
  videoRef,
  cameraState,
  posePhase,
  loopSnapshot,
  trackingProfile,
  resolution,
  errorMessage,
  onEvent,
  onStateChange,
  onRegisterController,
}: OverlayRendererProps) {
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const overlayUiUpdatedAtRef = useRef<number>(0)
  const overlayRenderEventAtRef = useRef<number>(0)
  const overlayEnabledRef = useRef<boolean>(false)
  const overlayToggleSeqRef = useRef<number>(0)
  const overlayStatsRef = useRef<OverlayStats>({ ...OVERLAY_STATS_INITIAL })
  const qualityHintRef = useRef<QualityHint | null>(null)
  const silhouetteEnabledRef = useRef<boolean>(false)
  const silhouetteDataRef = useRef<SilhouettePart[] | null>(null)
  const maskOverlayEnabledRef = useRef<boolean>(false)
  const maskOffscreenRef = useRef<HTMLCanvasElement | null>(null)
  const maskPixelsRef = useRef<Float32Array | Uint8Array | null>(null)
  const maskPixelsWidthRef = useRef<number>(0)
  const maskPixelsHeightRef = useRef<number>(0)

  const [overlayEnabled, setOverlayEnabled] = useState<boolean>(false)
  const [silhouetteEnabled, setSilhouetteEnabled] = useState<boolean>(false)
  const [maskOverlayEnabled, setMaskOverlayEnabled] = useState<boolean>(false)
  const [overlayStats, setOverlayStats] = useState<OverlayStats>({ ...OVERLAY_STATS_INITIAL })

  const notifyStateChange = useCallback(
    (nextOverlayEnabled: boolean = overlayEnabledRef.current, nextOverlayStats: OverlayStats = overlayStatsRef.current) => {
      onStateChange?.({
        overlayEnabled: nextOverlayEnabled,
        overlayStats: { ...nextOverlayStats },
      })
    },
    [onStateChange],
  )

  const syncOverlayCanvas = useCallback((): CanvasState | null => {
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
  }, [previewFrameRef])

  const clearOverlay = useCallback(
    ({
      reason = 'MANUAL_CLEAR',
      emitEvent = false,
      renderSkippedWhenOff = false,
      overlayEnabledValue = overlayEnabledRef.current,
      stateBefore,
      stateAfter,
      loopState,
      toggleSeq,
    }: ClearOverlayOptions = {}): boolean => {
      const canvasState = syncOverlayCanvas()
      if (!canvasState) {
        return false
      }

      canvasState.context.clearRect(0, 0, canvasState.width, canvasState.height)

      if (emitEvent) {
        onEvent?.({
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
    [onEvent, syncOverlayCanvas],
  )

  const drawFrame = useCallback(
    (frameContract: FrameContract, loopStateSnapshot: LoopSnapshot, overlayLandmarkSource: string = 'filtered') => {
      const canvasState = syncOverlayCanvas()
      if (!canvasState) {
        return
      }

      const { context, width, height } = canvasState
      context.clearRect(0, 0, width, height)

      const anyOverlayActive = overlayEnabledRef.current || silhouetteEnabledRef.current || maskOverlayEnabledRef.current
      if (!anyOverlayActive) {
        return
      }

      const renderStartedAt = performance.now()
      const videoElement = videoRef.current
      const sourceWidth = Math.max(1, videoElement?.videoWidth || width)
      const sourceHeight = Math.max(1, videoElement?.videoHeight || height)
      const coverTransform = createCoverTransform(width, height, sourceWidth, sourceHeight)

      // Mask overlay
      if (maskOverlayEnabledRef.current && maskPixelsRef.current) {
        const mask = maskPixelsRef.current
        const maskW = maskPixelsWidthRef.current
        const maskH = maskPixelsHeightRef.current

        if (maskW && maskH && mask.length >= maskW * maskH) {
          let offscreen = maskOffscreenRef.current
          if (!offscreen || offscreen.width !== maskW || offscreen.height !== maskH) {
            offscreen = document.createElement('canvas')
            offscreen.width = maskW
            offscreen.height = maskH
            maskOffscreenRef.current = offscreen
          }

          const offCtx = offscreen.getContext('2d')!
          const imageData = offCtx.createImageData(maskW, maskH)
          const pixels = imageData.data

          const isFloat = mask instanceof Float32Array
          const threshold = isFloat ? 0.3 : 76

          for (let i = 0; i < maskW * maskH; i++) {
            if (mask[i] > threshold) {
              const idx = i * 4
              const confidence = isFloat ? mask[i] : mask[i] / 255
              pixels[idx] = 40
              pixels[idx + 1] = 200
              pixels[idx + 2] = 120
              pixels[idx + 3] = Math.round(confidence * 120)
            }
          }

          offCtx.putImageData(imageData, 0, 0)

          context.drawImage(
            offscreen,
            0, 0, maskW, maskH,
            coverTransform.offsetX, coverTransform.offsetY,
            coverTransform.renderWidth, coverTransform.renderHeight,
          )
        }
      }

      // Skeleton overlay
      let renderedSegmentCount = 0
      let renderedLandmarkCount = 0

      if (overlayEnabledRef.current) {
        const landmarks = resolveOverlayLandmarks(frameContract, overlayLandmarkSource)
        if (landmarks.length > 0) {
          const points = landmarks.map((landmark) => projectLandmarkToViewport(landmark, coverTransform))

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
        }
      }

      // Draw quality hint border
      const hint = qualityHintRef.current
      if (hint) {
        if (!hint.passed) {
          context.strokeStyle = 'rgba(239, 68, 68, 0.8)'
          context.lineWidth = 4
          context.strokeRect(2, 2, width - 4, height - 4)
        } else if (hint.warnings && hint.warnings.length > 0) {
          context.strokeStyle = 'rgba(234, 179, 8, 0.7)'
          context.lineWidth = 3
          context.strokeRect(2, 2, width - 4, height - 4)
        }
      }

      // Silhouette overlay
      if (silhouetteEnabledRef.current && silhouetteDataRef.current) {
        const silhouetteParts = silhouetteDataRef.current
        for (const part of silhouetteParts) {
          const color = SILHOUETTE_COLORS[part.label] || 'rgba(255, 255, 255, 0.8)'
          const yViewport = part.yNorm * coverTransform.renderHeight + coverTransform.offsetY
          const xLeft = part.xLeftNorm * coverTransform.renderWidth + coverTransform.offsetX
          const xRight = part.xRightNorm * coverTransform.renderWidth + coverTransform.offsetX

          context.strokeStyle = color
          context.lineWidth = 2.5
          context.lineCap = 'round'
          context.beginPath()
          context.moveTo(xLeft, yViewport)
          context.lineTo(xRight, yViewport)
          context.stroke()

          const tickHeight = 6
          context.beginPath()
          context.moveTo(xLeft, yViewport - tickHeight)
          context.lineTo(xLeft, yViewport + tickHeight)
          context.stroke()
          context.beginPath()
          context.moveTo(xRight, yViewport - tickHeight)
          context.lineTo(xRight, yViewport + tickHeight)
          context.stroke()

          const label = SILHOUETTE_LABEL_MAP[part.label] || part.label
          context.font = '600 11px sans-serif'
          context.fillStyle = color
          context.textAlign = 'left'
          context.textBaseline = 'bottom'
          context.fillText(label, xLeft, yViewport - 4)
        }
      }

      const renderDurationMs = performance.now() - renderStartedAt
      const now = performance.now()

      if (now - overlayUiUpdatedAtRef.current >= 120) {
        overlayUiUpdatedAtRef.current = now
        const nextOverlayStats: OverlayStats = {
          frameIndex: frameContract.frameIndex,
          renderedLandmarkCount,
          renderedSegmentCount,
          renderDurationMs,
        }
        overlayStatsRef.current = nextOverlayStats
        setOverlayStats(nextOverlayStats)
        notifyStateChange(overlayEnabledRef.current, nextOverlayStats)
      }

      if (
        overlayRenderEventAtRef.current === 0 ||
        now - overlayRenderEventAtRef.current >= OVERLAY_EVENT_THROTTLE_MS
      ) {
        overlayRenderEventAtRef.current = now
        onEvent?.({
          type: 'event',
          event: POSE_OVERLAY_EVENTS.frameRendered,
          ts: new Date().toISOString(),
          overlayEnabled: overlayEnabledRef.current,
          silhouetteEnabled: silhouetteEnabledRef.current,
          maskOverlayEnabled: maskOverlayEnabledRef.current,
          renderedLandmarkCount,
          renderedSegmentCount,
          renderDurationMs: Number(renderDurationMs.toFixed(2)),
          frameIndex: frameContract.frameIndex,
          loopState: resolveLoopState(loopStateSnapshot),
          landmarkSource: overlayLandmarkSource,
        })
      }
    },
    [notifyStateChange, onEvent, syncOverlayCanvas, videoRef],
  )

  const toggleOverlay = useCallback(() => {
    const previousOverlayEnabled = overlayEnabledRef.current
    const nextOverlayEnabled = !previousOverlayEnabled
    const stateBefore = previousOverlayEnabled ? 'on' : 'off'
    const stateAfter = nextOverlayEnabled ? 'on' : 'off'
    const loopStateSnapshot = loopSnapshot
    const loopState = resolveLoopState(loopStateSnapshot)
    const toggleSeq = overlayToggleSeqRef.current + 1

    overlayToggleSeqRef.current = toggleSeq
    overlayEnabledRef.current = nextOverlayEnabled
    setOverlayEnabled(nextOverlayEnabled)
    overlayRenderEventAtRef.current = 0

    onEvent?.({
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
      notifyStateChange(nextOverlayEnabled, overlayStatsRef.current)
      return
    }

    clearOverlay({
      reason: 'TOGGLE_OFF',
      emitEvent: true,
      renderSkippedWhenOff: true,
      overlayEnabledValue: false,
      stateBefore,
      stateAfter,
      loopState,
      toggleSeq,
    })

    const resetOverlayStats: OverlayStats = { ...OVERLAY_STATS_INITIAL }
    overlayStatsRef.current = resetOverlayStats
    setOverlayStats(resetOverlayStats)
    notifyStateChange(nextOverlayEnabled, resetOverlayStats)
  }, [clearOverlay, loopSnapshot, notifyStateChange, onEvent, syncOverlayCanvas])

  const toggleSilhouette = useCallback(() => {
    const next = !silhouetteEnabledRef.current
    silhouetteEnabledRef.current = next
    setSilhouetteEnabled(next)

    if (!next) {
      silhouetteDataRef.current = null
    }
  }, [])

  const toggleMaskOverlay = useCallback(() => {
    const next = !maskOverlayEnabledRef.current
    maskOverlayEnabledRef.current = next
    setMaskOverlayEnabled(next)
  }, [])

  const resetSessionState = useCallback(() => {
    overlayUiUpdatedAtRef.current = 0
    overlayRenderEventAtRef.current = 0
    overlayToggleSeqRef.current = 0

    const resetOverlayStats: OverlayStats = { ...OVERLAY_STATS_INITIAL }
    overlayStatsRef.current = resetOverlayStats
    setOverlayStats(resetOverlayStats)
    notifyStateChange(overlayEnabledRef.current, resetOverlayStats)
  }, [notifyStateChange])

  useEffect(() => {
    onRegisterController?.({
      syncCanvas: syncOverlayCanvas,
      clearOverlay,
      drawFrame,
      resetSessionState,
      setQualityHint: (verdict: QualityHint | null) => {
        qualityHintRef.current = verdict
          ? { passed: verdict.passed, warnings: verdict.warnings }
          : null
      },
      setSilhouetteData: (data: SilhouettePart[] | null) => {
        silhouetteDataRef.current = data
      },
      setMaskPixels: (pixels: Float32Array | Uint8Array | null, w: number, h: number) => {
        maskPixelsRef.current = pixels
        maskPixelsWidthRef.current = w || 0
        maskPixelsHeightRef.current = h || 0
      },
      getState: () => ({
        overlayEnabled: overlayEnabledRef.current,
        silhouetteEnabled: silhouetteEnabledRef.current,
        maskOverlayEnabled: maskOverlayEnabledRef.current,
        overlayStats: { ...overlayStatsRef.current },
      }),
    })

    return () => {
      onRegisterController?.(null)
    }
  }, [clearOverlay, drawFrame, onRegisterController, resetSessionState, syncOverlayCanvas])

  useEffect(() => {
    const handleResize = () => {
      syncOverlayCanvas()

      if (!overlayEnabledRef.current) {
        clearOverlay({ reason: 'LAYOUT_RESIZE' })
      }
    }

    handleResize()

    const frameElement = previewFrameRef.current
    let resizeObserver: ResizeObserver | null = null

    if (typeof ResizeObserver === 'function' && frameElement) {
      resizeObserver = new ResizeObserver(handleResize)
      resizeObserver.observe(frameElement)
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      resizeObserver?.disconnect()
    }
  }, [clearOverlay, previewFrameRef, syncOverlayCanvas])

  return (
    <article className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2>Preview</h2>
        <span className={styles.badge}>{resolution || 'idle'}</span>
      </div>
      <div className={styles.previewFrame} ref={previewFrameRef}>
        <video ref={videoRef} className={styles.video} autoPlay muted playsInline />
        <canvas ref={overlayCanvasRef} className={styles.overlayCanvas} aria-label="Skeleton overlay canvas" />
        <div className={styles.previewOverlay}>
          <span>{CAMERA_LABELS[cameraState]}</span>
          <strong>{POSE_LABELS[posePhase]}</strong>
        </div>
      </div>
      <div className={styles.overlayControls}>
        <div className={styles.overlayToggleRow}>
          <button
            type="button"
            className={`${styles.overlayToggle} ${overlayEnabled ? styles.overlayToggleActive : ''}`.trim()}
            onClick={toggleOverlay}
            aria-pressed={overlayEnabled}
          >
            Skeleton {overlayEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`${styles.overlayToggle} ${maskOverlayEnabled ? styles.maskToggleActive : ''}`.trim()}
            onClick={toggleMaskOverlay}
            aria-pressed={maskOverlayEnabled}
          >
            Mask {maskOverlayEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`${styles.overlayToggle} ${silhouetteEnabled ? styles.silhouetteToggleActive : ''}`.trim()}
            onClick={toggleSilhouette}
            aria-pressed={silhouetteEnabled}
          >
            Width {silhouetteEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
        <p className={styles.overlayHint}>
          Skeleton: 관절+뼈대 | Mask: 세그멘테이션 마스크(초록) | Width: chest/waist/hip 너비 바
        </p>
      </div>
      {errorMessage ? <p className={styles.error}>{errorMessage}</p> : null}
    </article>
  )
}
