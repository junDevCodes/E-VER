import { describe, it, expect } from 'vitest'
import {
  computeScreenTransform,
  createScaleSmoother,
  GLB_SHOULDER_DISTANCE_CM,
  GLB_ROOT_REST_Y_CM,
  MIN_SCALE,
  MAX_SCALE,
} from '../screen-mapper'

describe('computeScreenTransform', () => {
  const VP = { viewportWidth: 1280, viewportHeight: 720 }

  it('center position + standard shoulder → correct screen coords + scale', () => {
    const result = computeScreenTransform({
      rootPosition: { x: 0, y: 0, z: 0 },
      shoulderWidthNorm: 0.25,
      ...VP,
    })

    const expectedScale = (0.25 * 1280) / GLB_SHOULDER_DISTANCE_CM
    expect(result.scale).toBeCloseTo(expectedScale, 1)
    expect(result.position.x).toBeCloseTo(0, 1)
    expect(result.position.y).toBeCloseTo(-GLB_ROOT_REST_Y_CM * expectedScale, 1)
    expect(result.position.z).toBe(0)
  })

  it('wide shoulders → larger scale', () => {
    const narrow = computeScreenTransform({
      rootPosition: { x: 0, y: 0, z: 0 },
      shoulderWidthNorm: 0.15,
      ...VP,
    })
    const wide = computeScreenTransform({
      rootPosition: { x: 0, y: 0, z: 0 },
      shoulderWidthNorm: 0.35,
      ...VP,
    })

    expect(wide.scale).toBeGreaterThan(narrow.scale)
  })

  it('left-side position → negative x', () => {
    const result = computeScreenTransform({
      rootPosition: { x: -0.3, y: 0, z: 0 },
      shoulderWidthNorm: 0.25,
      ...VP,
    })

    expect(result.position.x).toBeCloseTo(-0.3 * 1280, 1)
  })

  it('applies GLB origin correction to y', () => {
    const result = computeScreenTransform({
      rootPosition: { x: 0, y: -0.1, z: 0 },
      shoulderWidthNorm: 0.25,
      ...VP,
    })

    const expectedScale = (0.25 * 1280) / GLB_SHOULDER_DISTANCE_CM
    const expectedY = -0.1 * 720 - GLB_ROOT_REST_Y_CM * expectedScale
    expect(result.position.y).toBeCloseTo(expectedY, 1)
  })

  it('clamps scale to MIN_SCALE', () => {
    const result = computeScreenTransform({
      rootPosition: { x: 0, y: 0, z: 0 },
      shoulderWidthNorm: 0.001,
      ...VP,
    })

    expect(result.scale).toBeGreaterThanOrEqual(MIN_SCALE)
  })

  it('clamps scale to MAX_SCALE', () => {
    const result = computeScreenTransform({
      rootPosition: { x: 0, y: 0, z: 0 },
      shoulderWidthNorm: 100,
      ...VP,
    })

    expect(result.scale).toBeLessThanOrEqual(MAX_SCALE)
  })

  it('shoulderWidthNorm=0 → fallback scale of 1.0', () => {
    const result = computeScreenTransform({
      rootPosition: { x: 0, y: 0, z: 0 },
      shoulderWidthNorm: 0,
      ...VP,
    })

    expect(result.scale).toBe(1.0)
  })

  it('accepts custom GLB constants', () => {
    const result = computeScreenTransform({
      rootPosition: { x: 0, y: 0, z: 0 },
      shoulderWidthNorm: 0.25,
      ...VP,
      glbShoulderDistance: 40,
      glbRootRestY: 100,
    })

    const expectedScale = (0.25 * 1280) / 40
    expect(result.scale).toBeCloseTo(expectedScale, 1)
    expect(result.position.y).toBeCloseTo(-100 * expectedScale, 1)
  })
})

describe('createScaleSmoother', () => {
  it('first call returns raw value', () => {
    const { smooth } = createScaleSmoother()
    expect(smooth(5.0)).toBe(5.0)
  })

  it('subsequent calls smooth toward target', () => {
    const { smooth } = createScaleSmoother()
    smooth(5.0) // init

    const s2 = smooth(10.0)
    // EMA: 5 + (10 - 5) * 0.1 = 5.5
    expect(s2).toBeCloseTo(5.5, 2)

    const s3 = smooth(10.0)
    // 5.5 + (10 - 5.5) * 0.1 = 5.95
    expect(s3).toBeCloseTo(5.95, 2)
  })

  it('reset clears state', () => {
    const { smooth, reset } = createScaleSmoother()
    smooth(5.0)
    smooth(10.0)

    reset()
    expect(smooth(7.0)).toBe(7.0)
  })
})
