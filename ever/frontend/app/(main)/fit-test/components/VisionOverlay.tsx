'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  OVERLAY_EVENT_THROTTLE_MS,
  OVERLAY_MIN_VISIBILITY,
  OVERLAY_STATS_INITIAL,
  POSE_OVERLAY_EVENTS,
  POSE_OVERLAY_SEGMENTS,
} from '@/app/vision-harness/constants'
import type { OverlayStats, TrackingProfile } from '@/app/vision-harness/constants'

// ─── Types ───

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

export interface OverlayController {
  syncCanvas: () => CanvasState | null
  clearOverlay: (options?: { reason?: string; emitEvent?: boolean }) => boolean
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

interface VisionOverlayProps {
  containerRef: React.RefObject<HTMLDivElement | null>
  videoRef: React.RefObject<HTMLVideoElement | null>
  loopSnapshot: LoopSnapshot | null
  trackingProfile: TrackingProfile
  onEvent?: (event: OverlayEvent) => void
  onStateChange?: (state: OverlayStateChangePayload) => void
  onRegisterController?: (controller: OverlayController | null) => void
}

// ─── Helpers ───

function resolveLoopState(loopSnapshot: LoopSnapshot | null): string {
  if (loopSnapshot?.isPaused) return 'paused'
  if (loopSnapshot?.isRunning) return 'running'
  return 'stopped'
}

function resolveLandmarkVisibility(landmark: Landmark | null | undefined): number {
  if (Number.isFinite(landmark?.visibility)) return landmark!.visibility as number
  if (Number.isFinite(landmark?.presence)) return landmark!.presence as number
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
  if (!Number.isFinite(landmark?.x) || !Number.isFinite(landmark?.y)) return null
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

// ─── Component ───

export default function VisionOverlay({
  containerRef,
  videoRef,
  loopSnapshot,
  trackingProfile,
  onEvent,
  onStateChange,
  onRegisterController,
}: VisionOverlayProps) {
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const overlayUiUpdatedAtRef = useRef<number>(0)
  const overlayRenderEventAtRef = useRef<number>(0)
  const overlayEnabledRef = useRef(false)
  const overlayToggleSeqRef = useRef(0)
  const overlayStatsRef = useRef<OverlayStats>({ ...OVERLAY_STATS_INITIAL })
  const qualityHintRef = useRef<QualityHint | null>(null)
  const silhouetteEnabledRef = useRef(false)
  const silhouetteDataRef = useRef<SilhouettePart[] | null>(null)
  const maskOverlayEnabledRef = useRef(false)
  const maskOffscreenRef = useRef<HTMLCanvasElement | null>(null)
  const maskPixelsRef = useRef<Float32Array | Uint8Array | null>(null)
  const maskPixelsWidthRef = useRef(0)
  const maskPixelsHeightRef = useRef(0)

  const [overlayEnabled, setOverlayEnabled] = useState(false)
  const [silhouetteEnabled, setSilhouetteEnabled] = useState(false)
  const [maskOverlayEnabled, setMaskOverlayEnabled] = useState(false)

  const notifyStateChange = useCallback(
    (nextEnabled: boolean = overlayEnabledRef.current, nextStats: OverlayStats = overlayStatsRef.current) => {
      onStateChange?.({ overlayEnabled: nextEnabled, overlayStats: { ...nextStats } })
    },
    [onStateChange],
  )

  const syncOverlayCanvas = useCallback((): CanvasState | null => {
    const container = containerRef.current
    const canvas = overlayCanvasRef.current
    if (!container || !canvas) return null

    const width = Math.max(1, Math.round(container.clientWidth))
    const height = Math.max(1, Math.round(container.clientHeight))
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
    if (!context) return null

    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    return { context, width, height }
  }, [containerRef])

  const clearOverlay = useCallback(
    ({ reason = 'MANUAL_CLEAR', emitEvent = false }: { reason?: string; emitEvent?: boolean } = {}): boolean => {
      const canvasState = syncOverlayCanvas()
      if (!canvasState) return false
      canvasState.context.clearRect(0, 0, canvasState.width, canvasState.height)

      if (emitEvent) {
        onEvent?.({
          type: 'event',
          event: POSE_OVERLAY_EVENTS.cleared,
          ts: new Date().toISOString(),
          overlayEnabled: overlayEnabledRef.current,
          reason,
        })
      }
      return true
    },
    [onEvent, syncOverlayCanvas],
  )

  const drawFrame = useCallback(
    (frameContract: FrameContract, loopStateSnapshot: LoopSnapshot, overlayLandmarkSource: string = 'filtered') => {
      const canvasState = syncOverlayCanvas()
      if (!canvasState) return

      const { context, width, height } = canvasState
      context.clearRect(0, 0, width, height)

      const anyActive = overlayEnabledRef.current || silhouetteEnabledRef.current || maskOverlayEnabledRef.current
      if (!anyActive) return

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
          const points = landmarks.map((lm) => projectLandmarkToViewport(lm, coverTransform))

          context.strokeStyle = 'rgba(127, 233, 197, 0.9)'
          context.lineWidth = 2
          context.lineCap = 'round'
          context.lineJoin = 'round'

          POSE_OVERLAY_SEGMENTS.forEach(([fromIdx, toIdx]) => {
            const from = points[fromIdx]
            const to = points[toIdx]
            if (!from || !to) return
            if (from.visibility < OVERLAY_MIN_VISIBILITY || to.visibility < OVERLAY_MIN_VISIBILITY) return

            renderedSegmentCount += 1
            context.beginPath()
            context.moveTo(from.x, from.y)
            context.lineTo(to.x, to.y)
            context.stroke()
          })

          points.forEach((point) => {
            if (!point || point.visibility < OVERLAY_MIN_VISIBILITY) return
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

      // Quality hint border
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

      // Silhouette width overlay
      if (silhouetteEnabledRef.current && silhouetteDataRef.current) {
        for (const part of silhouetteDataRef.current) {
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
        const nextStats: OverlayStats = { frameIndex: frameContract.frameIndex, renderedLandmarkCount, renderedSegmentCount, renderDurationMs }
        overlayStatsRef.current = nextStats
        notifyStateChange(overlayEnabledRef.current, nextStats)
      }

      if (overlayRenderEventAtRef.current === 0 || now - overlayRenderEventAtRef.current >= OVERLAY_EVENT_THROTTLE_MS) {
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

  // ─── Toggle handlers ───

  const toggleOverlay = useCallback(() => {
    const next = !overlayEnabledRef.current
    const toggleSeq = overlayToggleSeqRef.current + 1
    overlayToggleSeqRef.current = toggleSeq
    overlayEnabledRef.current = next
    setOverlayEnabled(next)
    overlayRenderEventAtRef.current = 0

    onEvent?.({
      type: 'event',
      event: POSE_OVERLAY_EVENTS.toggled,
      ts: new Date().toISOString(),
      overlayEnabled: next,
      trigger: 'USER_TOGGLE',
      toggleSeq,
    })

    if (next) {
      syncOverlayCanvas()
      notifyStateChange(next, overlayStatsRef.current)
    } else {
      clearOverlay({ reason: 'TOGGLE_OFF', emitEvent: true })
      const resetStats: OverlayStats = { ...OVERLAY_STATS_INITIAL }
      overlayStatsRef.current = resetStats
      notifyStateChange(next, resetStats)
    }
  }, [clearOverlay, notifyStateChange, onEvent, syncOverlayCanvas])

  const toggleSilhouette = useCallback(() => {
    const next = !silhouetteEnabledRef.current
    silhouetteEnabledRef.current = next
    setSilhouetteEnabled(next)
    if (!next) silhouetteDataRef.current = null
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
    const resetStats: OverlayStats = { ...OVERLAY_STATS_INITIAL }
    overlayStatsRef.current = resetStats
    notifyStateChange(overlayEnabledRef.current, resetStats)
  }, [notifyStateChange])

  // ─── Register controller ───

  useEffect(() => {
    onRegisterController?.({
      syncCanvas: syncOverlayCanvas,
      clearOverlay,
      drawFrame,
      resetSessionState,
      setQualityHint: (verdict) => {
        qualityHintRef.current = verdict ? { passed: verdict.passed, warnings: verdict.warnings } : null
      },
      setSilhouetteData: (data) => { silhouetteDataRef.current = data },
      setMaskPixels: (pixels, w, h) => {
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
    return () => { onRegisterController?.(null) }
  }, [clearOverlay, drawFrame, onRegisterController, resetSessionState, syncOverlayCanvas])

  // ─── Resize sync ───

  useEffect(() => {
    const handleResize = () => {
      syncOverlayCanvas()
      if (!overlayEnabledRef.current) clearOverlay({ reason: 'LAYOUT_RESIZE' })
    }
    handleResize()

    const container = containerRef.current
    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver === 'function' && container) {
      resizeObserver = new ResizeObserver(handleResize)
      resizeObserver.observe(container)
    }
    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      resizeObserver?.disconnect()
    }
  }, [clearOverlay, containerRef, syncOverlayCanvas])

  return (
    <>
      {/* Overlay canvas — positioned over webcam, mirrored for selfie mode */}
      <canvas
        ref={overlayCanvasRef}
        className="absolute inset-0 w-full h-full z-20 pointer-events-none"
        style={{ transform: 'scaleX(-1)' }}
        aria-label="Vision overlay canvas"
      />

      {/* Toggle buttons — top-right */}
      <div className="absolute top-3 right-3 z-30 flex gap-1.5">
        <button
          type="button"
          onClick={toggleOverlay}
          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
            overlayEnabled
              ? 'bg-emerald-500/80 text-white'
              : 'bg-black/40 text-white/60 hover:bg-black/60'
          }`}
        >
          Skeleton {overlayEnabled ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          onClick={toggleMaskOverlay}
          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
            maskOverlayEnabled
              ? 'bg-green-500/80 text-white'
              : 'bg-black/40 text-white/60 hover:bg-black/60'
          }`}
        >
          Mask {maskOverlayEnabled ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          onClick={toggleSilhouette}
          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
            silhouetteEnabled
              ? 'bg-pink-500/80 text-white'
              : 'bg-black/40 text-white/60 hover:bg-black/60'
          }`}
        >
          Width {silhouetteEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
    </>
  )
}
