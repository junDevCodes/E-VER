import type { BodyMeasurements, ClothingSize } from "@/types/ar-measurement";

export type ShowcaseSupportedSize = "S" | "M" | "L" | "XL";

interface ShowcaseFitSummary {
  chestWidthCm: number;
  shoulderWidthCm: number;
  fitTone: string;
  silhouette: string;
  recommendation: string;
}

interface SizeSelectionComparison {
  badge: string;
  description: string;
  matchesRecommendation: boolean;
}

export const DEFAULT_SHOWCASE_REFERENCE_HEIGHT_CM = 170;
export const LIVE_FIT_STABLE_FRAME_COUNT = 12;
export const LIVE_FIT_REEVALUATION_INTERVAL_MS = 2400;
export const LIVE_FIT_MOTION_THRESHOLD = 0.012;

export const SHOWCASE_SIZE_ORDER = ["S", "M", "L", "XL"] as const;

const SIZE_INDEX: Record<ShowcaseSupportedSize, number> = {
  S: 0,
  M: 1,
  L: 2,
  XL: 3,
};

export const SHOWCASE_FIT_SUMMARY: Record<
  ShowcaseSupportedSize,
  ShowcaseFitSummary
> = {
  S: {
    chestWidthCm: 56.0,
    shoulderWidthCm: 45.0,
    fitTone: "슬림 핏",
    silhouette: "가볍게 여유로운 실루엣",
    recommendation: "몸에 가깝게 떨어지는 깔끔한 정사이즈 핏입니다.",
  },
  M: {
    chestWidthCm: 62.0,
    shoulderWidthCm: 48.5,
    fitTone: "표준 핏",
    silhouette: "여유로운 실루엣",
    recommendation: "일상 착용에서 가장 안정적인 밸런스로 추천됩니다.",
  },
  L: {
    chestWidthCm: 65.0,
    shoulderWidthCm: 51.0,
    fitTone: "세미 오버핏",
    silhouette: "어깨선이 살짝 내려오는 실루엣",
    recommendation: "레이어드와 스트리트 스타일링에 편안한 핏입니다.",
  },
  XL: {
    chestWidthCm: 68.0,
    shoulderWidthCm: 53.5,
    fitTone: "오버핏",
    silhouette: "볼륨감이 강조되는 루즈한 실루엣",
    recommendation: "더 강한 오버핏 무드를 원할 때 적합합니다.",
  },
};

export function isShowcaseSupportedSize(
  value: string,
): value is ShowcaseSupportedSize {
  return SHOWCASE_SIZE_ORDER.includes(value as ShowcaseSupportedSize);
}

/** 쇼케이스에 없는 2XL 추천은 최대 옵션인 XL로 보정한다. */
export function clampRecommendationSize(
  size: ClothingSize,
): ShowcaseSupportedSize {
  return size === "2XL" ? "XL" : size;
}

export function compareSelectedSizeToRecommendation(
  selectedSize: ShowcaseSupportedSize,
  recommendedSize: ShowcaseSupportedSize,
): SizeSelectionComparison {
  const diff = SIZE_INDEX[selectedSize] - SIZE_INDEX[recommendedSize];

  if (diff === 0) {
    return {
      badge: "추천과 일치",
      description:
        "현재 선택이 라이브 추천과 같습니다. 지금 실루엣이 가장 안정적으로 맞을 가능성이 높습니다.",
      matchesRecommendation: true,
    };
  }

  if (diff < 0) {
    return {
      badge: "현재 선택이 더 작음",
      description: `현재 선택은 추천보다 ${Math.abs(
        diff,
      )}단계 작아 상체가 타이트하게 느껴질 수 있습니다.`,
      matchesRecommendation: false,
    };
  }

  return {
    badge: "현재 선택이 더 큼",
    description: `현재 선택은 추천보다 ${diff}단계 커서 더 루즈한 오버핏으로 보일 수 있습니다.`,
    matchesRecommendation: false,
  };
}

export function formatMeasurementValue(value: number | null): string {
  return value !== null ? `${value.toFixed(1)} cm` : "-";
}

export function hasCoreMeasurements(
  measurements: BodyMeasurements | null,
): boolean {
  if (!measurements) {
    return false;
  }

  return (
    measurements.shoulderWidthCm !== null ||
    measurements.chestCircumferenceCm !== null ||
    measurements.waistCircumferenceCm !== null
  );
}
