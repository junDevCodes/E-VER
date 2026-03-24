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
