const DEFAULT_DELTA_SECONDS = 1 / 60;
const MIN_DELTA_SECONDS = 1 / 240;
const MAX_DELTA_SECONDS = 1 / 12;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

/**
 * 프레임 간 경과 시간을 안전한 범위로 정규화한다.
 *
 * 탭 비활성화나 일시 정지 직후에는 비정상적으로 큰 delta가 들어올 수 있으므로
 * 스무딩 계산에 사용할 값을 제한해 과도한 snap을 방지한다.
 */
export function resolveSmoothingDeltaSeconds(
  deltaSeconds?: number,
): number {
  if (!Number.isFinite(deltaSeconds)) {
    return DEFAULT_DELTA_SECONDS;
  }

  return clamp(deltaSeconds as number, MIN_DELTA_SECONDS, MAX_DELTA_SECONDS);
}

/**
 * 60fps 기준 블렌딩 계수를 임의의 프레임 간격에서도 동일한 시간 응답으로 변환한다.
 *
 * 예를 들어 60fps에서 alpha=0.35를 쓰던 스무딩은 30fps에서
 * 1 - (1 - 0.35)^2 만큼 보정되어 같은 실제 시간 동안 동일하게 수렴한다.
 */
export function computeFrameRateIndependentBlendFactor(
  blendFactorAt60Fps: number,
  deltaSeconds?: number,
): number {
  const normalizedBlendFactor = clamp(blendFactorAt60Fps, 0, 1);

  if (normalizedBlendFactor === 0 || normalizedBlendFactor === 1) {
    return normalizedBlendFactor;
  }

  const normalizedDeltaSeconds = resolveSmoothingDeltaSeconds(deltaSeconds);
  const frameScale = normalizedDeltaSeconds / DEFAULT_DELTA_SECONDS;

  return 1 - Math.pow(1 - normalizedBlendFactor, frameScale);
}
