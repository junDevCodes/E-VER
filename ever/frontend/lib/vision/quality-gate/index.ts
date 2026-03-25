import {
  CONFIDENCE_PENALTY_FRAMING_SUBOPTIMAL,
  CONFIDENCE_PENALTY_PARTIAL_OCCLUSION,
  CONFIDENCE_PENALTY_WEAK_BACKLIGHT,
  CONSECUTIVE_REJECT_LIMIT,
  FRAMING_SUBOPTIMAL,
  MULTI_PERSON_DETECTED,
  OUT_OF_FRAME,
  PARTIAL_OCCLUSION,
  QUALITY_GATE_ACTION_TYPES,
  QUALITY_GATE_GRADES,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  QUALITY_GATE_STATES,
  RESOLUTION_REJECT,
  SEVERE_OCCLUSION,
  STABLE_PASS_THRESHOLD,
  STALE_VERDICT_THRESHOLD_MS,
  STRONG_BACKLIGHT,
  WEAK_BACKLIGHT,
} from './constants'
import type { QualityGateGrade, QualityGateRecommendedAction, QualityGateState } from './constants'
import {
  createQualityGateInput,
  createQualityGateReducerAction,
  createQualityGateState,
  createQualityGateVerdict,
  pickLowerQualityGrade,
} from './contracts'
import type {
  QualityGateInput,
  QualityGateVerdict,
  QualityGateStateData,
  QualityGateReducerAction,
  QualityGateChecks,
  ResolutionCheckResult,
  OcclusionCheckResult,
  BacklightCheckResult,
  FramingCheckResult,
  MultiPersonCheckResult,
  PartialQualityGateInput,
  PartialQualityGateReducerAction,
  PartialQualityGateState,
} from './contracts'
import { checkResolution } from './check-resolution'
import { checkOcclusion } from './check-occlusion'
import { checkBacklight, classifyBacklightResult } from './check-backlight'
import { checkFraming } from './check-framing'
import { checkMultiPerson } from './check-multi-person'

export * from './constants'
export * from './contracts'
export { checkResolution } from './check-resolution'
export { checkOcclusion } from './check-occlusion'
export { checkBacklight, classifyBacklightResult } from './check-backlight'
export { checkFraming } from './check-framing'
export { checkMultiPerson } from './check-multi-person'

/**
 * evaluateFrame -- per-frame integrated quality check
 *
 * Check order: resolution -> occlusion -> backlight -> framing -> multiPerson
 * First hard reject short-circuits subsequent checks (performance protection).
 * Final grade = min(gradeCap, individual check recommendedGrade).
 * confidence = 1.0 - warning penalty sum, hard reject -> 0.
 */
export function evaluateFrame(input: PartialQualityGateInput = {}): QualityGateVerdict {
  const normalizedInput = createQualityGateInput(input)
  const { gradeCap } = normalizedInput

  const rejectReasons: string[] = []
  const warnings: string[] = []
  let confidence = 1.0
  let currentGrade: QualityGateGrade = gradeCap
  let recommendedAction: QualityGateRecommendedAction = QUALITY_GATE_RECOMMENDED_ACTIONS.none
  let hasHardReject = false

  // 1. Resolution
  const resolutionResult = checkResolution(gradeCap)
  if (!resolutionResult.passed) {
    rejectReasons.push(RESOLUTION_REJECT)
    hasHardReject = true
    currentGrade = QUALITY_GATE_GRADES.reject
    recommendedAction = resolutionResult.recommendedAction
  }

  // 2. Occlusion (skip if already rejected)
  let occlusionResult: ReturnType<typeof checkOcclusion> | null = null
  if (!hasHardReject) {
    occlusionResult = checkOcclusion(normalizedInput.rawLandmarks)
    if (!occlusionResult.passed) {
      rejectReasons.push(SEVERE_OCCLUSION)
      hasHardReject = true
      currentGrade = QUALITY_GATE_GRADES.reject
      recommendedAction = occlusionResult.recommendedAction
    } else if (occlusionResult.reason === PARTIAL_OCCLUSION) {
      warnings.push(PARTIAL_OCCLUSION)
      confidence -= CONFIDENCE_PENALTY_PARTIAL_OCCLUSION
      currentGrade = pickLowerQualityGrade(currentGrade, QUALITY_GATE_GRADES.estimate)
      if (recommendedAction === QUALITY_GATE_RECOMMENDED_ACTIONS.none) {
        recommendedAction = occlusionResult.recommendedAction
      }
    }
  }

  // 3. Backlight (skip if already rejected)
  let backlightResult: ReturnType<typeof checkBacklight> | null = null
  if (!hasHardReject) {
    backlightResult = checkBacklight({
      videoElement: normalizedInput.videoElement,
      filteredLandmarks: normalizedInput.filteredLandmarks,
      segmentationMask: normalizedInput.segmentationMask,
      maskTimestampMs: normalizedInput.maskTimestampMs,
      frameTimestampMs: normalizedInput.frameTimestampMs,
      videoWidth: normalizedInput.videoWidth as number,
      videoHeight: normalizedInput.videoHeight as number,
      gradeCap,
    })
    const { rejectReason, warning } = classifyBacklightResult(backlightResult)
    if (rejectReason) {
      rejectReasons.push(rejectReason)
      hasHardReject = true
      currentGrade = QUALITY_GATE_GRADES.reject
      recommendedAction = QUALITY_GATE_RECOMMENDED_ACTIONS.adjustLighting
    } else if (warning) {
      warnings.push(warning)
      confidence -= CONFIDENCE_PENALTY_WEAK_BACKLIGHT
      currentGrade = pickLowerQualityGrade(currentGrade, QUALITY_GATE_GRADES.estimate)
      if (recommendedAction === QUALITY_GATE_RECOMMENDED_ACTIONS.none) {
        recommendedAction = QUALITY_GATE_RECOMMENDED_ACTIONS.adjustLighting
      }
    }
  }

  // 4. Framing (skip if already rejected)
  let framingResult: ReturnType<typeof checkFraming> | null = null
  if (!hasHardReject) {
    framingResult = checkFraming(
      normalizedInput.filteredLandmarks,
      normalizedInput.videoWidth as number,
      normalizedInput.videoHeight as number,
    )
    if (!framingResult.passed) {
      rejectReasons.push(OUT_OF_FRAME)
      hasHardReject = true
      currentGrade = QUALITY_GATE_GRADES.reject
      recommendedAction = framingResult.recommendedAction
    } else if (framingResult.reason === FRAMING_SUBOPTIMAL) {
      warnings.push(FRAMING_SUBOPTIMAL)
      confidence -= CONFIDENCE_PENALTY_FRAMING_SUBOPTIMAL
      currentGrade = pickLowerQualityGrade(currentGrade, QUALITY_GATE_GRADES.estimate)
      if (recommendedAction === QUALITY_GATE_RECOMMENDED_ACTIONS.none) {
        recommendedAction = framingResult.recommendedAction
      }
    }
  }

  // 5. Multi-person (skip if already rejected)
  let multiPersonResult: ReturnType<typeof checkMultiPerson> | null = null
  if (!hasHardReject) {
    multiPersonResult = checkMultiPerson({
      segmentationMask: normalizedInput.segmentationMask,
      maskTimestampMs: normalizedInput.maskTimestampMs,
      frameTimestampMs: normalizedInput.frameTimestampMs,
      segmentationMaskWidth: normalizedInput.segmentationMaskWidth as number,
      segmentationMaskHeight: normalizedInput.segmentationMaskHeight as number,
      gradeCap,
    })
    if (!multiPersonResult.passed) {
      rejectReasons.push(MULTI_PERSON_DETECTED)
      hasHardReject = true
      currentGrade = QUALITY_GATE_GRADES.reject
      recommendedAction = multiPersonResult.recommendedAction
    }
  }

  if (hasHardReject) {
    confidence = 0
  }

  const passed = rejectReasons.length === 0

  return createQualityGateVerdict({
    passed,
    grade: currentGrade,
    gradeCap,
    gateState: QUALITY_GATE_STATES.pending,
    rejectReasons,
    warnings,
    recommendedAction,
    checks: {
      resolution: resolutionResult,
      occlusion: occlusionResult ?? undefined,
      backlight: backlightResult ?? undefined,
      framing: framingResult ?? undefined,
      multiPerson: multiPersonResult ?? undefined,
    },
    confidence: Math.max(0, Math.min(1, confidence)),
    stablePassCount: 0,
    consecutiveRejectCount: 0,
    userInputRecommended: false,
    timestampMs: normalizedInput.frameTimestampMs,
  })
}

/**
 * reduceQualityGateState -- action-based 6-state QualityGate state reducer
 *
 * action types:
 *   VERDICT -- evaluateFrame result, stablePassCount/gateState transition
 *   TICK    -- 1Hz stale check + consecutiveRejectCount update
 *   PAUSE   -- any state -> paused, all counters 0
 *   RESUME  -- paused -> pending, counter 0
 */
export function reduceQualityGateState(
  previousState: PartialQualityGateState = {},
  action: PartialQualityGateReducerAction = {},
): QualityGateStateData {
  const state = createQualityGateState(previousState)
  const normalizedAction = createQualityGateReducerAction(action)

  switch (normalizedAction.type) {
    case QUALITY_GATE_ACTION_TYPES.PAUSE:
      return createQualityGateState({
        ...state,
        gateState: QUALITY_GATE_STATES.paused,
        stablePassCount: 0,
        consecutiveRejectCount: 0,
        userInputRecommended: false,
        recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
      })

    case QUALITY_GATE_ACTION_TYPES.RESUME:
      return createQualityGateState({
        ...state,
        gateState: QUALITY_GATE_STATES.pending,
        stablePassCount: 0,
        consecutiveRejectCount: 0,
        userInputRecommended: false,
        recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
      })

    case QUALITY_GATE_ACTION_TYPES.VERDICT: {
      const verdict = normalizedAction.verdict
      const prevGateState = state.gateState

      // From stale: reset all counters, go to pending
      if (prevGateState === QUALITY_GATE_STATES.stale) {
        return createQualityGateState({
          ...state,
          gateState: QUALITY_GATE_STATES.pending,
          stablePassCount: 0,
          consecutiveRejectCount: 0,
          userInputRecommended: false,
          recommendedAction: verdict.recommendedAction,
          lastVerdictMs: verdict.timestampMs,
          lastVerdict: verdict,
        })
      }

      // From paused: should not receive VERDICT, but handle gracefully
      if (prevGateState === QUALITY_GATE_STATES.paused) {
        return state
      }

      // Compute next stablePassCount
      let nextStablePassCount: number
      if (!verdict.passed) {
        nextStablePassCount = 0
      } else if (prevGateState === QUALITY_GATE_STATES.reject) {
        // Transitioning from reject to pending on pass: start at 1
        nextStablePassCount = 1
      } else {
        nextStablePassCount = state.stablePassCount + 1
      }

      // Determine next gate state
      let nextGateState: QualityGateState
      if (!verdict.passed) {
        nextGateState = QUALITY_GATE_STATES.reject
      } else if (prevGateState === QUALITY_GATE_STATES.reject) {
        nextGateState = QUALITY_GATE_STATES.pending
      } else if (nextStablePassCount >= STABLE_PASS_THRESHOLD) {
        nextGateState =
          verdict.warnings && verdict.warnings.length > 0
            ? QUALITY_GATE_STATES.warn
            : QUALITY_GATE_STATES.pass
      } else if (prevGateState === QUALITY_GATE_STATES.pass && verdict.warnings && verdict.warnings.length > 0) {
        nextGateState = QUALITY_GATE_STATES.warn
      } else if (prevGateState === QUALITY_GATE_STATES.warn && (!verdict.warnings || verdict.warnings.length === 0) && nextStablePassCount >= STABLE_PASS_THRESHOLD) {
        nextGateState = QUALITY_GATE_STATES.pass
      } else {
        nextGateState = prevGateState
      }

      // consecutiveRejectCount is only modified by TICK, keep current value
      const nextConsecutiveRejectCount = state.consecutiveRejectCount
      const nextUserInputRecommended =
        state.userInputRecommended || nextConsecutiveRejectCount >= CONSECUTIVE_REJECT_LIMIT

      return createQualityGateState({
        ...state,
        gateState: nextGateState,
        stablePassCount: nextStablePassCount,
        consecutiveRejectCount: nextConsecutiveRejectCount,
        userInputRecommended: nextUserInputRecommended,
        recommendedAction: verdict.recommendedAction,
        lastVerdictMs: verdict.timestampMs,
        lastVerdict: verdict,
      })
    }

    case QUALITY_GATE_ACTION_TYPES.TICK: {
      const { timestampMs } = normalizedAction

      // Check stale: lastVerdictMs + threshold < current tick
      const isStale =
        Number.isFinite(state.lastVerdictMs) &&
        timestampMs - (state.lastVerdictMs as number) > STALE_VERDICT_THRESHOLD_MS

      if (isStale) {
        return createQualityGateState({
          ...state,
          gateState: QUALITY_GATE_STATES.stale,
          stablePassCount: 0,
          consecutiveRejectCount: 0,
          userInputRecommended: false,
          recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.none,
          lastTickMs: timestampMs,
        })
      }

      // Not stale: update consecutiveRejectCount based on current gateState
      if (state.gateState === QUALITY_GATE_STATES.reject) {
        const nextRejectCount = state.consecutiveRejectCount + 1
        const nextUserInputRecommended = nextRejectCount >= CONSECUTIVE_REJECT_LIMIT

        return createQualityGateState({
          ...state,
          consecutiveRejectCount: nextRejectCount,
          userInputRecommended: nextUserInputRecommended,
          recommendedAction: nextUserInputRecommended
            ? QUALITY_GATE_RECOMMENDED_ACTIONS.promptUserInput
            : state.recommendedAction,
          lastTickMs: timestampMs,
        })
      }

      // pass/warn/pending: reset reject count
      return createQualityGateState({
        ...state,
        consecutiveRejectCount: 0,
        userInputRecommended: false,
        lastTickMs: timestampMs,
      })
    }

    default:
      return state
  }
}
