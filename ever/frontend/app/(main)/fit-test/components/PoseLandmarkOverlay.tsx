'use client'

import { useEffect, useRef } from 'react'
import { useAppStore } from '@/lib/ar/store'

// MediaPipe Pose 33-landmark skeleton connections
const SEGMENTS: readonly [number, number][] = [
  [0, 1], [0, 4], [1, 2], [2, 3], [4, 5], [5, 6],
  [9, 10],
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31],
  [24, 26], [26, 28], [28, 30], [30, 32],
  [15, 17], [15, 19], [15, 21],
  [16, 18], [16, 20], [16, 22],
]

const MIN_VIS = 0.3
const DOT_RADIUS = 4
const LINE_WIDTH = 2.5

interface PoseLandmarkOverlayProps {
  visible: boolean
}

export default function PoseLandmarkOverlay({ visible }: PoseLandmarkOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef = useRef(0)

  useEffect(() => {
    if (!visible) return

    function draw() {
      const canvas = canvasRef.current
      if (!canvas) return

      const parent = canvas.parentElement
      if (!parent) return

      const w = parent.clientWidth
      const h = parent.clientHeight
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, w, h)

      const landmarks = useAppStore.getState().landmarks
      if (!landmarks || landmarks.length < 33) return

      // Normalized landmarks (0~1) → canvas pixels (mirrored X for selfie)
      const pts = landmarks.map((lm) => ({
        x: (1 - lm.x) * w, // mirror
        y: lm.y * h,
        vis: lm.visibility ?? 0,
      }))

      // Draw segments
      ctx.strokeStyle = 'rgba(0, 255, 128, 0.85)'
      ctx.lineWidth = LINE_WIDTH
      ctx.lineCap = 'round'
      for (const [a, b] of SEGMENTS) {
        const pa = pts[a], pb = pts[b]
        if (pa.vis < MIN_VIS || pb.vis < MIN_VIS) continue
        ctx.beginPath()
        ctx.moveTo(pa.x, pa.y)
        ctx.lineTo(pb.x, pb.y)
        ctx.stroke()
      }

      // Draw dots
      for (const pt of pts) {
        if (pt.vis < MIN_VIS) continue
        ctx.beginPath()
        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
        ctx.strokeStyle = 'rgba(0, 80, 40, 0.9)'
        ctx.lineWidth = 1.5
        ctx.arc(pt.x, pt.y, DOT_RADIUS, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }

      rafRef.current = requestAnimationFrame(draw)
    }

    rafRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafRef.current)
  }, [visible])

  if (!visible) return null

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full z-30 pointer-events-none"
    />
  )
}
