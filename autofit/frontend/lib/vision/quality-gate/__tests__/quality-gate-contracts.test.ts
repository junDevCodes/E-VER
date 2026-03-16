import { describe, expect, it } from 'vitest'

import {
  QUALITY_GATE_ACTION_TYPES,
  QUALITY_GATE_CHECK_PRIORITY,
  QUALITY_GATE_GRADES,
  QUALITY_GATE_STATES,
  RESOLUTION_REJECT,
  createQualityGateInput,
  createQualityGateState,
  createQualityGateVerdict,
  evaluateFrame,
  reduceQualityGateState,
} from '../index'
import type { Landmark } from '../contracts'

describe('quality-gate contracts baseline', () => {
  it('keeps check priority contract order', () => {
    expect(QUALITY_GATE_CHECK_PRIORITY).toEqual([
      'resolution',
      'occlusion',
      'backlight',
      'framing',
      'multiPerson',
    ])
  })

  it('builds frame verdict with contract fields', () => {
    // Provide valid landmarks so occlusion/framing checks pass
    const landmarks: Landmark[] = Array.from({ length: 33 }, (_, i) => ({
      x: 0.5,
      y: i === 0 ? 0.1 : i === 27 || i === 28 ? 0.85 : 0.5,
      z: 0,
      visibility: 0.9,
    }))
    const input = createQualityGateInput({
      gradeCap: QUALITY_GATE_GRADES.standard,
      frameTimestampMs: 1000,
      rawLandmarks: landmarks,
      filteredLandmarks: landmarks,
    })
    const verdict = evaluateFrame(input)

    expect(verdict.passed).toBe(true)
    expect(verdict.grade).toBe(QUALITY_GATE_GRADES.standard)
    expect(verdict.gradeCap).toBe(QUALITY_GATE_GRADES.standard)
    expect(verdict.gateState).toBe(QUALITY_GATE_STATES.pending)
    expect(Array.isArray(verdict.rejectReasons)).toBe(true)
    expect(Array.isArray(verdict.warnings)).toBe(true)
    expect(verdict.checks.backlight).toHaveProperty('maskFresh')
    expect(verdict.checks.backlight).toHaveProperty('dataSource')
    expect(verdict.checks.multiPerson).toHaveProperty('evaluated')
    expect(verdict).toHaveProperty('stablePassCount')
    expect(verdict).toHaveProperty('consecutiveRejectCount')
    expect(verdict).toHaveProperty('userInputRecommended')
    expect(verdict).toHaveProperty('timestampMs')
  })

  it('supports action-based reducer shape', () => {
    const initial = createQualityGateState()
    const rejectVerdict = createQualityGateVerdict({
      passed: false,
      grade: QUALITY_GATE_GRADES.reject,
      gradeCap: QUALITY_GATE_GRADES.reject,
      rejectReasons: [RESOLUTION_REJECT],
      timestampMs: 5000,
    })

    const rejected = reduceQualityGateState(initial, {
      type: QUALITY_GATE_ACTION_TYPES.VERDICT,
      verdict: rejectVerdict,
    })

    const paused = reduceQualityGateState(rejected, {
      type: QUALITY_GATE_ACTION_TYPES.PAUSE,
    })

    const resumed = reduceQualityGateState(paused, {
      type: QUALITY_GATE_ACTION_TYPES.RESUME,
    })

    expect(rejected.lastVerdictMs).toBe(5000)
    expect(paused.gateState).toBe(QUALITY_GATE_STATES.paused)
    expect(resumed.gateState).toBe(QUALITY_GATE_STATES.pending)
  })
})
