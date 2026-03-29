const DEFAULT_DELTA_SECONDS = 1 / 60
const MIN_DELTA_SECONDS = 1 / 240
const MAX_DELTA_SECONDS = 1 / 12

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function resolveSmoothingDeltaSeconds(deltaSeconds?: number): number {
  if (!Number.isFinite(deltaSeconds)) {
    return DEFAULT_DELTA_SECONDS
  }

  return clamp(deltaSeconds as number, MIN_DELTA_SECONDS, MAX_DELTA_SECONDS)
}

export function computeFrameRateIndependentBlendFactor(
  blendFactorAt60Fps: number,
  deltaSeconds?: number,
): number {
  const normalizedBlendFactor = clamp(blendFactorAt60Fps, 0, 1)

  if (normalizedBlendFactor === 0 || normalizedBlendFactor === 1) {
    return normalizedBlendFactor
  }

  const normalizedDeltaSeconds = resolveSmoothingDeltaSeconds(deltaSeconds)
  const frameScale = normalizedDeltaSeconds / DEFAULT_DELTA_SECONDS

  return 1 - Math.pow(1 - normalizedBlendFactor, frameScale)
}
