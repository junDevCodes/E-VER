'use client'

import type { SideCaptureState } from '../hooks/useSideCapture'

interface SideCaptureGuideProps {
  state: SideCaptureState
}

export default function SideCaptureGuide({ state }: SideCaptureGuideProps) {
  const { phase, sideFrameCount, facingDirection, capturedDepths } = state

  // idle 또는 returning 시 간단한 안내
  if (phase === 'idle') {
    return (
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-black/60 backdrop-blur-sm text-white text-base px-4 py-2 rounded-full border border-white/20 font-mono">
        정면 측정 중 — 옆으로 돌면 측면 측정 시작
      </div>
    )
  }

  if (phase === 'detecting') {
    const progress = Math.min(100, Math.round((sideFrameCount / 8) * 100))
    const direction = facingDirection === 'left' ? '← 왼쪽' : facingDirection === 'right' ? '오른쪽 →' : ''
    return (
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-amber-500/80 backdrop-blur-sm text-white text-base px-4 py-2 rounded-full border border-amber-300/40 font-mono animate-pulse">
        측면 감지 중 {direction} ({progress}%)
        <div className="mt-1 h-1 bg-amber-900/40 rounded-full overflow-hidden">
          <div className="h-full bg-white rounded-full transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>
    )
  }

  if (phase === 'captured') {
    const hasChest = capturedDepths?.chest_depth_cm != null
    const hasWaist = capturedDepths?.waist_depth_cm != null
    const hasHip = capturedDepths?.hip_depth_cm != null
    const depthCount = [hasChest, hasWaist, hasHip].filter(Boolean).length

    return (
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-emerald-500/80 backdrop-blur-sm text-white text-base px-4 py-2 rounded-full border border-emerald-300/40 font-mono">
        측면 캡처 완료 ({depthCount}/3) — 정면으로 돌아오세요
      </div>
    )
  }

  if (phase === 'returning') {
    return (
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-emerald-500/80 backdrop-blur-sm text-white text-base px-4 py-2 rounded-full border border-emerald-300/40 font-mono">
        정면 복귀 감지 — premium 측정 활성화
      </div>
    )
  }

  return null
}
