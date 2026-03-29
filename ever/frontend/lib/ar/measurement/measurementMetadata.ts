import type { AccuracyGrade, MeasurementMethod } from '@/types/ar-measurement';

const ACCURACY_GRADE_LABELS: Record<AccuracyGrade, string> = {
  premium: '프리미엄',
  standard: '표준',
  estimate: '추정',
};

const MEASUREMENT_METHOD_LABELS: Record<MeasurementMethod, string> = {
  silhouette_depth: '실루엣 + Depth',
  silhouette_bmi: '실루엣 + BMI',
  keypoint: '키포인트',
  user_input: '사용자 입력',
};

const FIT_DESCRIPTION_LABELS: Record<string, string> = {
  regular: '정사이즈 권장',
  'true-to-size': '정사이즈 권장',
  slim: '타이트할 수 있음',
  relaxed: '약간 여유',
  '정사이즈': '정사이즈 권장',
  '정사이즈 권장': '정사이즈 권장',
  '타이트할 수 있음': '타이트할 수 있음',
  '약간 여유': '약간 여유',
};

export function formatAccuracyGrade(
  accuracyGrade: AccuracyGrade | null | undefined,
): string {
  if (!accuracyGrade) {
    return '-';
  }

  return ACCURACY_GRADE_LABELS[accuracyGrade] ?? '-';
}

export function formatConfidenceScore(
  confidenceScore: number | null | undefined,
): string {
  if (confidenceScore === null || confidenceScore === undefined || !Number.isFinite(confidenceScore)) {
    return '-';
  }

  return `${Math.round(confidenceScore * 100)}%`;
}

export function formatMeasurementMethod(
  measurementMethod: MeasurementMethod | null | undefined,
): string {
  if (!measurementMethod) {
    return '-';
  }

  return MEASUREMENT_METHOD_LABELS[measurementMethod] ?? '-';
}

export function formatFitDescription(
  fitDescription: string | null | undefined,
): string {
  if (!fitDescription) {
    return '-';
  }

  return FIT_DESCRIPTION_LABELS[fitDescription] ?? fitDescription;
}

export function formatMeasuredAt(
  measuredAt: string | null | undefined,
): string {
  if (!measuredAt) {
    return '-';
  }

  const date = new Date(measuredAt);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }

  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  const hour = `${date.getHours()}`.padStart(2, '0');
  const minute = `${date.getMinutes()}`.padStart(2, '0');

  return `${year}-${month}-${day} ${hour}:${minute}`;
}
