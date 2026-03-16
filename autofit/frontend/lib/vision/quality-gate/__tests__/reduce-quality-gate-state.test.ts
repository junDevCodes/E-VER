import { describe, expect, it } from 'vitest'

import {
  reduceQualityGateState,
  createQualityGateState,
  createQualityGateVerdict,
  QUALITY_GATE_ACTION_TYPES,
  QUALITY_GATE_GRADES,
  QUALITY_GATE_STATES,
  QUALITY_GATE_RECOMMENDED_ACTIONS,
  STABLE_PASS_THRESHOLD,
  CONSECUTIVE_REJECT_LIMIT,
} from '../index'
import type { QualityGateVerdict } from '../contracts'

function makePassVerdict(timestampMs: number = 1000, warnings: string[] = []): QualityGateVerdict {
  return createQualityGateVerdict({
    passed: true,
    grade: QUALITY_GATE_GRADES.standard,
    gradeCap: QUALITY_GATE_GRADES.standard,
    rejectReasons: [],
    warnings,
    recommendedAction: warnings.length > 0
      ? QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody
      : QUALITY_GATE_RECOMMENDED_ACTIONS.none,
    confidence: 1,
    timestampMs,
  })
}

function makeRejectVerdict(timestampMs: number = 1000): QualityGateVerdict {
  return createQualityGateVerdict({
    passed: false,
    grade: QUALITY_GATE_GRADES.reject,
    gradeCap: QUALITY_GATE_GRADES.standard,
    rejectReasons: ['SEVERE_OCCLUSION'],
    warnings: [],
    recommendedAction: QUALITY_GATE_RECOMMENDED_ACTIONS.recenterBody,
    confidence: 0,
    timestampMs,
  })
}

describe('reduceQualityGateState', () => {
  describe('VERDICT action', () => {
    it('pending + 9 passes -> stays pending (stablePassCount=9)', () => {
      let state = createQualityGateState({ gateState: QUALITY_GATE_STATES.pending })
      for (let i = 1; i <= 9; i++) {
        state = reduceQualityGateState(state, {
          type: QUALITY_GATE_ACTION_TYPES.VERDICT,
          verdict: makePassVerdict(i * 100),
        })
      }
      expect(state.gateState).toBe(QUALITY_GATE_STATES.pending)
      expect(state.stablePassCount).toBe(9)
    })

    it('pending + 10 passes -> pass (stablePassCount=10)', () => {
      let state = createQualityGateState({ gateState: QUALITY_GATE_STATES.pending })
      for (let i = 1; i <= STABLE_PASS_THRESHOLD; i++) {
        state = reduceQualityGateState(state, {
          type: QUALITY_GATE_ACTION_TYPES.VERDICT,
          verdict: makePassVerdict(i * 100),
        })
      }
      expect(state.gateState).toBe(QUALITY_GATE_STATES.pass)
      expect(state.stablePassCount).toBe(STABLE_PASS_THRESHOLD)
    })

    it('pending + 10 passes with warnings -> warn', () => {
      let state = createQualityGateState({ gateState: QUALITY_GATE_STATES.pending })
      for (let i = 1; i <= STABLE_PASS_THRESHOLD; i++) {
        state = reduceQualityGateState(state, {
          type: QUALITY_GATE_ACTION_TYPES.VERDICT,
          verdict: makePassVerdict(i * 100, ['PARTIAL_OCCLUSION']),
        })
      }
      expect(state.gateState).toBe(QUALITY_GATE_STATES.warn)
    })

    it('pass + reject verdict -> reject, stablePassCount=0', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.pass,
        stablePassCount: 15,
        lastVerdictMs: 500,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makeRejectVerdict(1000),
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.reject)
      expect(next.stablePassCount).toBe(0)
    })

    it('reject + pass verdict -> pending, stablePassCount=1', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.reject,
        stablePassCount: 0,
        lastVerdictMs: 500,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(1000),
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.pending)
      expect(next.stablePassCount).toBe(1)
    })

    it('reject + reject verdict -> stays reject', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.reject,
        stablePassCount: 0,
        lastVerdictMs: 500,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makeRejectVerdict(1000),
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.reject)
      expect(next.stablePassCount).toBe(0)
    })

    it('pass + warning verdict -> warn', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.pass,
        stablePassCount: 15,
        lastVerdictMs: 500,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(1000, ['WEAK_BACKLIGHT']),
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.warn)
    })

    it('warn + pass (no warnings) with stablePassCount >= 10 -> pass', () => {
      let state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.pending,
        stablePassCount: 0,
      })
      // Build up 9 passes with warning
      for (let i = 1; i <= 9; i++) {
        state = reduceQualityGateState(state, {
          type: QUALITY_GATE_ACTION_TYPES.VERDICT,
          verdict: makePassVerdict(i * 100, ['PARTIAL_OCCLUSION']),
        })
      }
      // 10th pass with warning -> warn
      state = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(1000, ['PARTIAL_OCCLUSION']),
      })
      expect(state.gateState).toBe(QUALITY_GATE_STATES.warn)
      expect(state.stablePassCount).toBe(10)

      // 11th pass without warning -> pass (stablePassCount=11 >= 10)
      state = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(1100),
      })
      expect(state.gateState).toBe(QUALITY_GATE_STATES.pass)
      expect(state.stablePassCount).toBe(11)
    })

    it('stale + new verdict -> pending, all counters 0', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.stale,
        stablePassCount: 5,
        consecutiveRejectCount: 2,
        lastVerdictMs: 500,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(2000),
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.pending)
      expect(next.stablePassCount).toBe(0)
      expect(next.consecutiveRejectCount).toBe(0)
    })

    it('VERDICT does NOT modify consecutiveRejectCount', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.pending,
        consecutiveRejectCount: 2,
        lastVerdictMs: 500,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makeRejectVerdict(1000),
      })
      expect(next.consecutiveRejectCount).toBe(2)
    })

    it('lastVerdictMs is updated with verdict timestampMs', () => {
      const state = createQualityGateState({ gateState: QUALITY_GATE_STATES.pending })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(5000),
      })
      expect(next.lastVerdictMs).toBe(5000)
    })
  })

  describe('TICK action', () => {
    it('reject state, not stale -> consecutiveRejectCount +1', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.reject,
        consecutiveRejectCount: 0,
        lastVerdictMs: 1000,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.TICK,
        timestampMs: 1500,
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.reject)
      expect(next.consecutiveRejectCount).toBe(1)
    })

    it('reject state, 3 consecutive TICKs -> consecutiveRejectCount=3, userInputRecommended=true', () => {
      let state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.reject,
        consecutiveRejectCount: 0,
        lastVerdictMs: 1000,
      })
      // Use small intervals to avoid stale threshold (1000ms)
      for (let i = 1; i <= CONSECUTIVE_REJECT_LIMIT; i++) {
        state = reduceQualityGateState(state, {
          type: QUALITY_GATE_ACTION_TYPES.TICK,
          timestampMs: 1000 + i * 100,
        })
      }
      expect(state.consecutiveRejectCount).toBe(CONSECUTIVE_REJECT_LIMIT)
      expect(state.userInputRecommended).toBe(true)
      expect(state.recommendedAction).toBe(QUALITY_GATE_RECOMMENDED_ACTIONS.promptUserInput)
    })

    it('pass state, not stale -> consecutiveRejectCount reset to 0', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.pass,
        consecutiveRejectCount: 2,
        lastVerdictMs: 1000,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.TICK,
        timestampMs: 1500,
      })
      expect(next.consecutiveRejectCount).toBe(0)
      expect(next.userInputRecommended).toBe(false)
    })

    it('pass state, lastVerdictMs > 1000ms -> stale transition', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.pass,
        stablePassCount: 15,
        lastVerdictMs: 1000,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.TICK,
        timestampMs: 2100,
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.stale)
      expect(next.stablePassCount).toBe(0)
    })

    it('reject state, lastVerdictMs > 1000ms -> stale, consecutiveRejectCount=0', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.reject,
        consecutiveRejectCount: 2,
        lastVerdictMs: 1000,
      })
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.TICK,
        timestampMs: 2100,
      })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.stale)
      expect(next.consecutiveRejectCount).toBe(0)
    })

    it('2 TICK rejects + VERDICT pass + TICK -> consecutiveRejectCount=0', () => {
      let state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.reject,
        consecutiveRejectCount: 0,
        lastVerdictMs: 1000,
      })
      // 2 TICKs in reject state
      state = reduceQualityGateState(state, { type: QUALITY_GATE_ACTION_TYPES.TICK, timestampMs: 1500 })
      state = reduceQualityGateState(state, { type: QUALITY_GATE_ACTION_TYPES.TICK, timestampMs: 1900 })
      expect(state.consecutiveRejectCount).toBe(2)

      // VERDICT pass -> transitions to pending
      state = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(1950),
      })
      expect(state.gateState).toBe(QUALITY_GATE_STATES.pending)
      // consecutiveRejectCount preserved by VERDICT
      expect(state.consecutiveRejectCount).toBe(2)

      // TICK in pending state -> reset to 0
      state = reduceQualityGateState(state, { type: QUALITY_GATE_ACTION_TYPES.TICK, timestampMs: 2400 })
      expect(state.consecutiveRejectCount).toBe(0)
    })
  })

  describe('PAUSE action', () => {
    it('any state -> paused, all counters 0', () => {
      const states = [
        QUALITY_GATE_STATES.pending,
        QUALITY_GATE_STATES.pass,
        QUALITY_GATE_STATES.warn,
        QUALITY_GATE_STATES.reject,
        QUALITY_GATE_STATES.stale,
      ]
      for (const gs of states) {
        const state = createQualityGateState({
          gateState: gs,
          stablePassCount: 5,
          consecutiveRejectCount: 2,
          userInputRecommended: true,
        })
        const next = reduceQualityGateState(state, { type: QUALITY_GATE_ACTION_TYPES.PAUSE })
        expect(next.gateState).toBe(QUALITY_GATE_STATES.paused)
        expect(next.stablePassCount).toBe(0)
        expect(next.consecutiveRejectCount).toBe(0)
        expect(next.userInputRecommended).toBe(false)
      }
    })
  })

  describe('RESUME action', () => {
    it('paused -> pending, all counters 0', () => {
      const state = createQualityGateState({
        gateState: QUALITY_GATE_STATES.paused,
        stablePassCount: 5,
        consecutiveRejectCount: 2,
      })
      const next = reduceQualityGateState(state, { type: QUALITY_GATE_ACTION_TYPES.RESUME })
      expect(next.gateState).toBe(QUALITY_GATE_STATES.pending)
      expect(next.stablePassCount).toBe(0)
      expect(next.consecutiveRejectCount).toBe(0)
    })
  })

  describe('state shape', () => {
    it('result includes all required fields', () => {
      const state = createQualityGateState()
      const next = reduceQualityGateState(state, {
        type: QUALITY_GATE_ACTION_TYPES.VERDICT,
        verdict: makePassVerdict(1000),
      })
      expect(next).toHaveProperty('gateState')
      expect(next).toHaveProperty('stablePassCount')
      expect(next).toHaveProperty('consecutiveRejectCount')
      expect(next).toHaveProperty('userInputRecommended')
      expect(next).toHaveProperty('recommendedAction')
      expect(next).toHaveProperty('lastVerdictMs')
      expect(next).toHaveProperty('lastTickMs')
      expect(next).toHaveProperty('lastVerdict')
    })
  })
})
