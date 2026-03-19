import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import type {
  AccuracyGrade,
  BodyMeasurements,
  MeasurementMethod,
  SilhouetteWidths,
} from '@/types/measurement';
import { LANDMARK } from '@/types/pose';

const MIN_LANDMARK_VISIBILITY = 0.5;

function isReliableLandmark(
  landmark: NormalizedLandmark | undefined,
): landmark is NormalizedLandmark {
  if (!landmark) {
    return false;
  }

  return (landmark.visibility ?? 1) >= MIN_LANDMARK_VISIBILITY;
}

/** 머리 꼭대기부터 발목까지의 픽셀 높이를 추정한다. */
function getBodyHeightPx(
  landmarks: NormalizedLandmark[],
  imageHeight: number,
): number {
  const nose = landmarks[LANDMARK.NOSE];
  const leftEye = landmarks[LANDMARK.LEFT_EYE];
  const leftAnkle = landmarks[LANDMARK.LEFT_ANKLE];
  const rightAnkle = landmarks[LANDMARK.RIGHT_ANKLE];

  if (
    !isReliableLandmark(nose) ||
    !isReliableLandmark(leftEye) ||
    !isReliableLandmark(leftAnkle) ||
    !isReliableLandmark(rightAnkle)
  ) {
    return 0;
  }

  const headTopY = nose.y - (leftEye.y - nose.y) * 2;
  const footY = Math.max(leftAnkle.y, rightAnkle.y);
  const bodyHeightPx = (footY - headTopY) * imageHeight;

  return Number.isFinite(bodyHeightPx) && bodyHeightPx > 0 ? bodyHeightPx : 0;
}

/** 픽셀-센티미터 스케일을 계산한다. */
export function computeScale(
  landmarks: NormalizedLandmark[],
  referenceHeightCm: number,
  imageHeight: number = 720,
): number {
  const bodyHeightPx = getBodyHeightPx(landmarks, imageHeight);
  if (bodyHeightPx <= 0 || referenceHeightCm <= 0) {
    return 0;
  }

  return referenceHeightCm / bodyHeightPx;
}

/** BMI 기반 둘레 보정 계수를 계산한다. */
export function computeBmiCorrectionFactor(bmi: number): number {
  const breakpoints: Array<[number, number]> = [
    [15.0, 0.8],
    [18.5, 0.84],
    [22.0, 0.88],
    [25.0, 0.91],
    [30.0, 0.94],
    [40.0, 0.96],
  ];

  if (bmi <= breakpoints[0][0]) {
    return breakpoints[0][1];
  }

  if (bmi >= breakpoints[breakpoints.length - 1][0]) {
    return breakpoints[breakpoints.length - 1][1];
  }

  for (let index = 0; index < breakpoints.length - 1; index += 1) {
    const [bmi0, factor0] = breakpoints[index];
    const [bmi1, factor1] = breakpoints[index + 1];

    if (bmi >= bmi0 && bmi <= bmi1) {
      const ratio = (bmi - bmi0) / (bmi1 - bmi0);
      return factor0 + ratio * (factor1 - factor0);
    }
  }

  return 0.88;
}

/** 두 랜드마크 사이의 픽셀 거리를 계산한다. */
function landmarkDistancePx(
  first: NormalizedLandmark | undefined,
  second: NormalizedLandmark | undefined,
  imageWidth: number,
  imageHeight: number,
): number | null {
  if (!isReliableLandmark(first) || !isReliableLandmark(second)) {
    return null;
  }

  const dx = (first.x - second.x) * imageWidth;
  const dy = (first.y - second.y) * imageHeight;
  const distance = Math.hypot(dx, dy);

  return Number.isFinite(distance) && distance > 0 ? distance : null;
}

/** 측정값을 소수 첫째 자리로 반올림한다. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** 값이 유효하면 소수 첫째 자리까지 변환한다. */
function toRoundedValue(value: number | null): number | null {
  if (value === null || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  return round1(value);
}

/** 신뢰 가능한 거리만 평균낸다. */
function averageValues(values: Array<number | null>): number | null {
  const validValues = values.filter((value): value is number => value !== null);

  if (validValues.length === 0) {
    return null;
  }

  return validValues.reduce((sum, value) => sum + value, 0) / validValues.length;
}

function deriveMeasurementMethod(
  silhouetteWidths: SilhouetteWidths | null,
  weightKg: number | null,
): MeasurementMethod {
  if (silhouetteWidths && weightKg !== null && weightKg > 0) {
    return 'silhouette_bmi';
  }

  return 'keypoint';
}

function deriveAccuracyGrade(
  completedMeasurementCount: number,
  totalMeasurementCount: number,
  silhouetteWidths: SilhouetteWidths | null,
): AccuracyGrade {
  if (
    silhouetteWidths &&
    totalMeasurementCount > 0 &&
    completedMeasurementCount / totalMeasurementCount >= 0.85
  ) {
    return 'standard';
  }

  return 'estimate';
}

function deriveConfidenceScore(
  completedMeasurementCount: number,
  totalMeasurementCount: number,
  silhouetteWidths: SilhouetteWidths | null,
  weightKg: number | null,
): number {
  if (totalMeasurementCount <= 0 || completedMeasurementCount <= 0) {
    return 0;
  }

  const completenessScore = (completedMeasurementCount / totalMeasurementCount) * 0.8;
  const silhouetteBonus = silhouetteWidths ? 0.15 : 0;
  const bmiBonus = weightKg !== null && weightKg > 0 ? 0.05 : 0;

  return Math.min(0.99, round1((completenessScore + silhouetteBonus + bmiBonus) * 10) / 10);
}

/** Ramanujan 타원 둘레 근사식을 적용한다. */
function ramanujanEllipse(semiMajor: number, semiMinor: number): number {
  if (semiMajor <= 0 || semiMinor <= 0) {
    return 0;
  }

  const h = ((semiMajor - semiMinor) ** 2) / ((semiMajor + semiMinor) ** 2);
  return Math.PI * (semiMajor + semiMinor) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

/** 전체 신체 측정을 수행한다. */
export function measureBody(
  landmarks: NormalizedLandmark[],
  referenceHeightCm: number,
  weightKg: number | null = null,
  silhouetteWidths: SilhouetteWidths | null = null,
  imageWidth: number = 1280,
  imageHeight: number = 720,
): BodyMeasurements {
  const scale = computeScale(landmarks, referenceHeightCm, imageHeight);
  const measurementMethod = deriveMeasurementMethod(silhouetteWidths, weightKg);

  if (scale <= 0) {
    return {
      heightCm: referenceHeightCm,
      shoulderWidthCm: null,
      chestCircumferenceCm: null,
      waistCircumferenceCm: null,
      hipWidthCm: null,
      armLengthCm: null,
      legLengthCm: null,
      torsoLengthCm: null,
      accuracyGrade: 'estimate',
      confidenceScore: 0,
      measurementMethod,
      measuredAt: null,
    };
  }

  const shoulderWidthPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_SHOULDER],
    landmarks[LANDMARK.RIGHT_SHOULDER],
    imageWidth,
    imageHeight,
  );
  const hipWidthPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_HIP],
    landmarks[LANDMARK.RIGHT_HIP],
    imageWidth,
    imageHeight,
  );

  const leftUpperArmPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_SHOULDER],
    landmarks[LANDMARK.LEFT_ELBOW],
    imageWidth,
    imageHeight,
  );
  const leftLowerArmPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_ELBOW],
    landmarks[LANDMARK.LEFT_WRIST],
    imageWidth,
    imageHeight,
  );
  const rightUpperArmPx = landmarkDistancePx(
    landmarks[LANDMARK.RIGHT_SHOULDER],
    landmarks[LANDMARK.RIGHT_ELBOW],
    imageWidth,
    imageHeight,
  );
  const rightLowerArmPx = landmarkDistancePx(
    landmarks[LANDMARK.RIGHT_ELBOW],
    landmarks[LANDMARK.RIGHT_WRIST],
    imageWidth,
    imageHeight,
  );

  const leftArmPx =
    leftUpperArmPx !== null && leftLowerArmPx !== null
      ? leftUpperArmPx + leftLowerArmPx
      : null;
  const rightArmPx =
    rightUpperArmPx !== null && rightLowerArmPx !== null
      ? rightUpperArmPx + rightLowerArmPx
      : null;
  const averageArmPx = averageValues([leftArmPx, rightArmPx]);

  const leftShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
  const rightShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];
  const leftHip = landmarks[LANDMARK.LEFT_HIP];
  const rightHip = landmarks[LANDMARK.RIGHT_HIP];

  const torsoPx =
    isReliableLandmark(leftShoulder) &&
    isReliableLandmark(rightShoulder) &&
    isReliableLandmark(leftHip) &&
    isReliableLandmark(rightHip)
      ? Math.abs(
          ((leftHip.y + rightHip.y) * 0.5 - (leftShoulder.y + rightShoulder.y) * 0.5) *
            imageHeight,
        )
      : null;

  const leftUpperLegPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_HIP],
    landmarks[LANDMARK.LEFT_KNEE],
    imageWidth,
    imageHeight,
  );
  const leftLowerLegPx = landmarkDistancePx(
    landmarks[LANDMARK.LEFT_KNEE],
    landmarks[LANDMARK.LEFT_ANKLE],
    imageWidth,
    imageHeight,
  );
  const rightUpperLegPx = landmarkDistancePx(
    landmarks[LANDMARK.RIGHT_HIP],
    landmarks[LANDMARK.RIGHT_KNEE],
    imageWidth,
    imageHeight,
  );
  const rightLowerLegPx = landmarkDistancePx(
    landmarks[LANDMARK.RIGHT_KNEE],
    landmarks[LANDMARK.RIGHT_ANKLE],
    imageWidth,
    imageHeight,
  );

  const leftLegPx =
    leftUpperLegPx !== null && leftLowerLegPx !== null
      ? leftUpperLegPx + leftLowerLegPx
      : null;
  const rightLegPx =
    rightUpperLegPx !== null && rightLowerLegPx !== null
      ? rightUpperLegPx + rightLowerLegPx
      : null;
  const averageLegPx = averageValues([leftLegPx, rightLegPx]);

  const finalShoulderPx = silhouetteWidths?.shoulderWidthPx ?? shoulderWidthPx;
  const finalHipPx = silhouetteWidths?.hipWidthPx ?? hipWidthPx;
  const shoulderWidthCm = finalShoulderPx !== null ? finalShoulderPx * scale : null;
  const hipWidthCm = finalHipPx !== null ? finalHipPx * scale : null;
  const armLengthCm = averageArmPx !== null ? averageArmPx * scale : null;
  const legLengthCm = averageLegPx !== null ? averageLegPx * scale : null;
  const torsoLengthCm = torsoPx !== null ? torsoPx * scale : null;

  const depthRatio = 0.7;
  const chestWidthPx =
    silhouetteWidths?.chestWidthPx ??
    (shoulderWidthPx !== null ? shoulderWidthPx * 0.9 : null);
  const waistWidthPx =
    silhouetteWidths?.waistWidthPx ??
    (shoulderWidthPx !== null ? shoulderWidthPx * 0.7 : null);

  const chestSemiMajor = chestWidthPx !== null ? (chestWidthPx * scale) / 2 : null;
  const waistSemiMajor = waistWidthPx !== null ? (waistWidthPx * scale) / 2 : null;

  let bmiFactor = 0.88;
  if (weightKg !== null && weightKg > 0 && referenceHeightCm > 0) {
    const bmi = weightKg / (referenceHeightCm / 100) ** 2;
    bmiFactor = computeBmiCorrectionFactor(bmi);
  }

  const chestCircumferenceCm =
    chestSemiMajor !== null
      ? ramanujanEllipse(chestSemiMajor, chestSemiMajor * depthRatio) * bmiFactor
      : null;
  const waistCircumferenceCm =
    waistSemiMajor !== null
      ? ramanujanEllipse(waistSemiMajor, waistSemiMajor * depthRatio) * bmiFactor
      : null;
  const measurementValues = [
    shoulderWidthCm,
    chestCircumferenceCm,
    waistCircumferenceCm,
    hipWidthCm,
    armLengthCm,
    legLengthCm,
    torsoLengthCm,
  ];
  const completedMeasurementCount = measurementValues.filter((value) => value !== null).length;
  const totalMeasurementCount = measurementValues.length;
  const accuracyGrade = deriveAccuracyGrade(
    completedMeasurementCount,
    totalMeasurementCount,
    silhouetteWidths,
  );
  const confidenceScore = deriveConfidenceScore(
    completedMeasurementCount,
    totalMeasurementCount,
    silhouetteWidths,
    weightKg,
  );

  return {
    heightCm: round1(referenceHeightCm),
    shoulderWidthCm: toRoundedValue(shoulderWidthCm),
    chestCircumferenceCm: toRoundedValue(chestCircumferenceCm),
    waistCircumferenceCm: toRoundedValue(waistCircumferenceCm),
    hipWidthCm: toRoundedValue(hipWidthCm),
    armLengthCm: toRoundedValue(armLengthCm),
    legLengthCm: toRoundedValue(legLengthCm),
    torsoLengthCm: toRoundedValue(torsoLengthCm),
    accuracyGrade,
    confidenceScore,
    measurementMethod,
    measuredAt: null,
  };
}
