import type {
  AccuracyGrade,
  BodyMeasurements,
  MeasurementMethod,
  SilhouetteWidths,
} from "../types/measurement";
import { LANDMARK, type PoseLandmarkLike } from "../types/pose";

const MIN_LANDMARK_VISIBILITY = 0.5;

function isReliableLandmark(
  landmark: PoseLandmarkLike | undefined,
): landmark is PoseLandmarkLike {
  if (!landmark) {
    return false;
  }

  return (landmark.visibility ?? 1) >= MIN_LANDMARK_VISIBILITY;
}

function getBodyHeightPx(
  landmarks: PoseLandmarkLike[],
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

export function computeScale(
  landmarks: PoseLandmarkLike[],
  referenceHeightCm: number,
  imageHeight: number = 720,
): number {
  const bodyHeightPx = getBodyHeightPx(landmarks, imageHeight);
  if (bodyHeightPx <= 0 || referenceHeightCm <= 0) {
    return 0;
  }

  return referenceHeightCm / bodyHeightPx;
}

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

function landmarkDistancePx(
  first: PoseLandmarkLike | undefined,
  second: PoseLandmarkLike | undefined,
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

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function toRoundedValue(value: number | null): number | null {
  if (value === null || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  return round1(value);
}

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
    return "silhouette_bmi";
  }

  return "keypoint";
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
    return "standard";
  }

  return "estimate";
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

function ramanujanEllipse(semiMajor: number, semiMinor: number): number {
  if (semiMajor <= 0 || semiMinor <= 0) {
    return 0;
  }

  const h = ((semiMajor - semiMinor) ** 2) / ((semiMajor + semiMinor) ** 2);
  return Math.PI * (semiMajor + semiMinor) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

export function measureBody(
  landmarks: PoseLandmarkLike[],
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
      accuracyGrade: "estimate",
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

  const torsoPx = averageValues([
    landmarkDistancePx(
      landmarks[LANDMARK.LEFT_SHOULDER],
      landmarks[LANDMARK.LEFT_HIP],
      imageWidth,
      imageHeight,
    ),
    landmarkDistancePx(
      landmarks[LANDMARK.RIGHT_SHOULDER],
      landmarks[LANDMARK.RIGHT_HIP],
      imageWidth,
      imageHeight,
    ),
  ]);

  const shoulderWidthCm = toRoundedValue(
    shoulderWidthPx !== null ? shoulderWidthPx * scale : null,
  );
  const hipWidthCm = toRoundedValue(
    hipWidthPx !== null ? hipWidthPx * scale : null,
  );
  const armLengthCm = toRoundedValue(
    averageValues([
      leftArmPx !== null ? leftArmPx * scale : null,
      rightArmPx !== null ? rightArmPx * scale : null,
    ]),
  );
  const legLengthCm = toRoundedValue(
    averageValues([
      leftLegPx !== null ? leftLegPx * scale : null,
      rightLegPx !== null ? rightLegPx * scale : null,
    ]),
  );
  const torsoLengthCm = toRoundedValue(
    torsoPx !== null ? torsoPx * scale : null,
  );

  let chestCircumferenceCm = shoulderWidthCm !== null ? shoulderWidthCm * 2.2 : null;
  let waistCircumferenceCm = hipWidthCm !== null ? hipWidthCm * 2.1 : null;

  if (silhouetteWidths) {
    const shoulderWidthFromMaskCm = silhouetteWidths.shoulderWidthPx * scale;
    chestCircumferenceCm = toRoundedValue(
      ramanujanEllipse(
        Math.max((silhouetteWidths.chestWidthPx * scale) / 2, 0),
        Math.max((shoulderWidthFromMaskCm * 0.28) / 2, 0),
      ),
    );
    waistCircumferenceCm = toRoundedValue(
      ramanujanEllipse(
        Math.max((silhouetteWidths.waistWidthPx * scale) / 2, 0),
        Math.max((silhouetteWidths.hipWidthPx * scale * 0.26) / 2, 0),
      ),
    );

    if (weightKg !== null && weightKg > 0) {
      const bmi = weightKg / ((referenceHeightCm / 100) ** 2);
      const correctionFactor = computeBmiCorrectionFactor(bmi);

      chestCircumferenceCm = toRoundedValue(
        chestCircumferenceCm !== null ? chestCircumferenceCm / correctionFactor : null,
      );
      waistCircumferenceCm = toRoundedValue(
        waistCircumferenceCm !== null ? waistCircumferenceCm / correctionFactor : null,
      );
    }
  } else {
    chestCircumferenceCm = toRoundedValue(chestCircumferenceCm);
    waistCircumferenceCm = toRoundedValue(waistCircumferenceCm);
  }

  const completedMeasurementCount = [
    shoulderWidthCm,
    chestCircumferenceCm,
    waistCircumferenceCm,
    hipWidthCm,
    armLengthCm,
    legLengthCm,
    torsoLengthCm,
  ].filter((value) => value !== null).length;
  const totalMeasurementCount = 7;

  return {
    heightCm: round1(referenceHeightCm),
    shoulderWidthCm,
    chestCircumferenceCm,
    waistCircumferenceCm,
    hipWidthCm,
    armLengthCm,
    legLengthCm,
    torsoLengthCm,
    accuracyGrade: deriveAccuracyGrade(
      completedMeasurementCount,
      totalMeasurementCount,
      silhouetteWidths,
    ),
    confidenceScore: deriveConfidenceScore(
      completedMeasurementCount,
      totalMeasurementCount,
      silhouetteWidths,
      weightKg,
    ),
    measurementMethod,
    measuredAt: null,
  };
}
