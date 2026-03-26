'use client'

import { useCallback, useRef, useState } from 'react'

import { detectSidePose, extractSideDepths } from '@/lib/vision/body-measurement/side-pose-detector'
import type { SidePoseSignals, SideDepthResult } from '@/lib/vision/body-measurement/side-pose-detector'
import type { SideMeasurementData } from '@/lib/vision/body-measurement/contracts'
import type { Landmark } from '@/lib/vision/body-measurement/constants'
import { computePixelScale } from '@/lib/vision/body-measurement/scale-utils'

// ─── Constants ───

/** 측면 판정 연속 프레임 수 (안정성 확보) */
const SIDE_STABLE_FRAMES_REQUIRED = 8

/** 측면 데이터 유효 시간 (ms) — 이 시간 이내 재캡처 안 함 */
const SIDE_DATA_FRESHNESS_MS = 30_000

/** 정면 복귀 판정 연속 프레임 수 */
const FRONTAL_STABLE_FRAMES_REQUIRED = 5

// ─── Types ───

export type SideCapturePhase =
  | 'idle'         // 정면 측정 중, 측면 미감지
  | 'detecting'    // 측면 감지 중 (연속 프레임 쌓이는 중)
  | 'captured'     // 측면 depth 캡처 완료
  | 'returning'    // 정면 복귀 감지 중

export interface SideCaptureState {
  phase: SideCapturePhase
  /** 현재 연속 측면 감지 프레임 수 */
  sideFrameCount: number
  /** 측면 감지 시그널 (최신) */
  lastSignals: SidePoseSignals | null
  /** 캡처된 depth 데이터 */
  capturedDepths: SideDepthResult | null
  /** 캡처 시각 */
  capturedAtMs: number | null
  /** 측면 방향 */
  facingDirection: 'left' | 'right' | null
  /** 정면 복귀 연속 프레임 수 */
  frontalFrameCount: number
}

export interface UseSideCaptureReturn {
  /** 매 프레임 호출: 측면 감지 + depth 추출 진행 */
  processSideFrame: (params: SideFrameParams) => void
  /** 현재 상태 (UI 표시용) */
  state: SideCaptureState
  /** measureBody()에 전달할 SideMeasurementData (captured 상태에서만 non-null) */
  sideMeasurementData: SideMeasurementData | null
  /** 동기적 ref 읽기 — 같은 프레임 내 setState 반영 전에도 최신 값 반환 */
  getSideMeasurementData: () => SideMeasurementData | null
  /** 상태 리셋 (세션 종료/재시작 시 호출) */
  reset: () => void
}

export interface SideFrameParams {
  landmarks: Landmark[] | null
  segmentationMask: ArrayLike<number> | null
  maskWidth: number
  maskHeight: number
  userHeightCm: number | null
  /** 정면 기준 어깨 너비 (normalized), 정면 측정 중 저장 */
  frontalShoulderWidth: number | null
}

// ─── Initial state ───

function createInitialState(): SideCaptureState {
  return {
    phase: 'idle',
    sideFrameCount: 0,
    lastSignals: null,
    capturedDepths: null,
    capturedAtMs: null,
    facingDirection: null,
    frontalFrameCount: 0,
  }
}

// ─── Hook ───

export function useSideCapture(): UseSideCaptureReturn {
  const [state, setState] = useState<SideCaptureState>(createInitialState)
  const stateRef = useRef<SideCaptureState>(createInitialState())
  const sideMeasurementDataRef = useRef<SideMeasurementData | null>(null)
  const [sideMeasurementData, setSideMeasurementData] = useState<SideMeasurementData | null>(null)

  const processSideFrame = useCallback((params: SideFrameParams) => {
    const { landmarks, segmentationMask, maskWidth, maskHeight, userHeightCm, frontalShoulderWidth } = params
    let current = stateRef.current

    // 이미 캡처됨 → freshness 확인
    if (current.phase === 'captured' && current.capturedAtMs) {
      const age = performance.now() - current.capturedAtMs
      if (age >= SIDE_DATA_FRESHNESS_MS) {
        // 만료 → ref/state 명시적 클리어, 재캡처 허용
        sideMeasurementDataRef.current = null
        setSideMeasurementData(null)
        const expired: SideCaptureState = {
          ...createInitialState(),
          lastSignals: current.lastSignals,
        }
        stateRef.current = expired
        setState(expired)
        current = expired
      } else {
        // 아직 fresh → 재캡처 불필요, 정면 복귀 감지만 수행
        const signals = detectSidePose({ landmarks, frontalShoulderWidth })
        if (!signals.isSide) {
          const nextFrontalCount = current.frontalFrameCount + 1
          if (nextFrontalCount >= FRONTAL_STABLE_FRAMES_REQUIRED) {
            const next: SideCaptureState = {
              ...current,
              phase: 'returning',
              lastSignals: signals,
              frontalFrameCount: nextFrontalCount,
            }
            stateRef.current = next
            setState(next)
          } else {
            stateRef.current = { ...current, frontalFrameCount: nextFrontalCount, lastSignals: signals }
          }
        } else {
          stateRef.current = { ...current, frontalFrameCount: 0, lastSignals: signals }
        }
        return
      }
    }

    // 측면 감지
    const signals = detectSidePose({ landmarks, frontalShoulderWidth })

    if (signals.isSide) {
      const nextSideCount = current.sideFrameCount + 1

      if (nextSideCount >= SIDE_STABLE_FRAMES_REQUIRED && current.phase !== 'captured') {
        // 안정적 측면 → depth 캡처 시도
        const scaleResult = computePixelScale(landmarks, userHeightCm)
        if (scaleResult && segmentationMask && maskWidth > 0 && maskHeight > 0) {
          const depths = extractSideDepths({
            segmentationMask,
            maskWidth,
            maskHeight,
            landmarks,
            scale: scaleResult.scale,
          })

          // depth 값이 하나라도 유효하면 캡처 완료
          const hasAnyDepth =
            (depths.chest_depth_cm !== null && depths.chest_depth_cm > 0) ||
            (depths.waist_depth_cm !== null && depths.waist_depth_cm > 0) ||
            (depths.hip_depth_cm !== null && depths.hip_depth_cm > 0)

          if (hasAnyDepth) {
            const capturedAtMs = performance.now()
            const smd: SideMeasurementData = {
              chest_depth_cm: depths.chest_depth_cm,
              waist_depth_cm: depths.waist_depth_cm,
              hip_depth_cm: depths.hip_depth_cm,
              timestamp_ms: Date.now(), // epoch ms — frameTimestampMs와 동일 시간 기준
            }
            sideMeasurementDataRef.current = smd
            setSideMeasurementData(smd)

            const next: SideCaptureState = {
              phase: 'captured',
              sideFrameCount: nextSideCount,
              lastSignals: signals,
              capturedDepths: depths,
              capturedAtMs,
              facingDirection: signals.facingDirection,
              frontalFrameCount: 0,
            }
            stateRef.current = next
            setState(next)
            return
          }
        }
      }

      // 아직 프레임 누적 중
      const next: SideCaptureState = {
        ...current,
        phase: 'detecting',
        sideFrameCount: nextSideCount,
        lastSignals: signals,
        facingDirection: signals.facingDirection,
        frontalFrameCount: 0,
      }
      stateRef.current = next
      setState(next)
    } else {
      // 정면 또는 불확실
      const next: SideCaptureState = {
        ...current,
        phase: current.phase === 'captured' ? 'captured' : 'idle',
        sideFrameCount: 0,
        lastSignals: signals,
        frontalFrameCount: current.frontalFrameCount + 1,
      }
      stateRef.current = next
      setState(next)
    }
  }, [])

  const reset = useCallback(() => {
    const initial = createInitialState()
    stateRef.current = initial
    setState(initial)
    sideMeasurementDataRef.current = null
    setSideMeasurementData(null)
  }, [])

  const getSideMeasurementData = useCallback((): SideMeasurementData | null => {
    const current = stateRef.current
    // 만료된 side data → null (측정 경로에 stale 데이터 유입 차단)
    if (current.capturedAtMs !== null) {
      const age = performance.now() - current.capturedAtMs
      if (age >= SIDE_DATA_FRESHNESS_MS) {
        sideMeasurementDataRef.current = null
        return null
      }
    }
    return sideMeasurementDataRef.current
  }, [])

  return {
    processSideFrame,
    state,
    sideMeasurementData,
    getSideMeasurementData,
    reset,
  }
}
