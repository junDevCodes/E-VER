/**
 * SDK 전역에서 사용하는 기본 수학 유틸리티.
 *
 * Three.js `MathUtils.clamp`과 동일하지만, Three.js를 임포트하지 않는
 * 순수 연산 모듈에서도 사용할 수 있도록 별도 제공한다.
 */
export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function normalizeAngle(angle: number): number {
  let normalized = angle;

  while (normalized <= -Math.PI) {
    normalized += Math.PI * 2;
  }

  while (normalized > Math.PI) {
    normalized -= Math.PI * 2;
  }

  return normalized;
}
