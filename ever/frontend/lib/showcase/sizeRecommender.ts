import type {
  BodyMeasurements,
  ClothingSize,
  SizeRecommendation,
} from '@/types/ar-measurement';
import { recommendSize } from '@ssafy-mhk/e-ver';

interface SizeRange {
  shoulder: [number, number];
  chest: [number, number];
  waist: [number, number];
}

const SIZE_CHART: Record<ClothingSize, SizeRange> = {
  S: { shoulder: [40, 42], chest: [86, 92], waist: [72, 78] },
  M: { shoulder: [42, 44], chest: [92, 98], waist: [78, 84] },
  L: { shoulder: [44, 46], chest: [98, 104], waist: [84, 90] },
  XL: { shoulder: [46, 48], chest: [104, 110], waist: [90, 96] },
  '2XL': { shoulder: [48, 50], chest: [110, 118], waist: [96, 104] },
};

/**
 * 쇼케이스 라이브 추천은 SDK 배포본 버전 차이의 영향을 받지 않도록
 * 저장소에서 검증된 추천 규칙을 직접 사용한다.
 */
export function recommendShowcaseSize(
  measurements: BodyMeasurements,
): SizeRecommendation | null {
  const sizes: ClothingSize[] = ['S', 'M', 'L', 'XL', '2XL'];
  let bestSize: ClothingSize = 'M';
  let bestScore = Number.NEGATIVE_INFINITY;
  let hasComparableMeasurement = false;

  for (const size of sizes) {
    const range = SIZE_CHART[size];
    let score = 0;
    let checks = 0;

    if (measurements.shoulderWidthCm !== null) {
      const midpoint = (range.shoulder[0] + range.shoulder[1]) / 2;
      score -= Math.abs(measurements.shoulderWidthCm - midpoint);
      checks += 1;
      hasComparableMeasurement = true;
    }

    if (measurements.chestCircumferenceCm !== null) {
      const midpoint = (range.chest[0] + range.chest[1]) / 2;
      score -= Math.abs(measurements.chestCircumferenceCm - midpoint);
      checks += 1;
      hasComparableMeasurement = true;
    }

    if (measurements.waistCircumferenceCm !== null) {
      const midpoint = (range.waist[0] + range.waist[1]) / 2;
      score -= Math.abs(measurements.waistCircumferenceCm - midpoint);
      checks += 1;
      hasComparableMeasurement = true;
    }

    if (checks > 0) {
      score /= checks;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSize = size;
    }
  }

  if (!hasComparableMeasurement) {
    return null;
  }

  const bestRange = SIZE_CHART[bestSize];
  let fitDescription = '정사이즈 권장';

  if (measurements.chestCircumferenceCm !== null) {
    const chestMidpoint = (bestRange.chest[0] + bestRange.chest[1]) / 2;
    if (measurements.chestCircumferenceCm > chestMidpoint + 3) {
      fitDescription = '타이트할 수 있음';
    } else if (measurements.chestCircumferenceCm < chestMidpoint - 3) {
      fitDescription = '약간 여유';
    }
  }

  return {
    size: bestSize,
    confidence: Math.min(1, Math.max(0, 1 + bestScore / 10)),
    fitDescription,
  };
}

/**
 * 기존 SDK 추천이 정상 동작하면 우선 사용하고,
 * 추천이 비어 있거나 예외가 나면 쇼케이스 전용 fallback 규칙으로 안전하게 내려간다.
 */
export function resolveShowcaseSizeRecommendation(
  measurements: BodyMeasurements,
  sdkRecommender: (measurements: BodyMeasurements) => SizeRecommendation | null = recommendSize,
): SizeRecommendation | null {
  try {
    const sdkRecommendation = sdkRecommender(measurements);

    if (sdkRecommendation) {
      return sdkRecommendation;
    }
  } catch {
    // SDK 추천 실패 시에는 로컬 fallback으로 이어진다.
  }

  return recommendShowcaseSize(measurements);
}
