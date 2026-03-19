import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

import type { SilhouetteWidths } from '@/types/measurement';
import { LANDMARK } from '@/types/pose';

const DEFAULT_BAND_HEIGHT = 5;
const DEFAULT_MASK_THRESHOLD = 0.5;

/** 지정한 Y축 위치의 실루엣 너비를 추출한다. */
function extractSilhouetteWidthAtY(
  maskData: Float32Array,
  maskWidth: number,
  maskHeight: number,
  targetY: number,
  bandHeight: number = DEFAULT_BAND_HEIGHT,
  threshold: number = DEFAULT_MASK_THRESHOLD,
): number | null {
  if (maskWidth <= 0 || maskHeight <= 0 || maskData.length !== maskWidth * maskHeight) {
    return null;
  }

  const yCenter = Math.round(targetY);
  const halfBand = Math.floor(bandHeight / 2);
  const yStart = Math.max(0, yCenter - halfBand);
  const yEnd = Math.min(maskHeight - 1, yCenter + halfBand);

  let leftSum = 0;
  let rightSum = 0;
  let rowCount = 0;

  for (let y = yStart; y <= yEnd; y += 1) {
    let rowLeft = -1;
    let rowRight = -1;
    const rowOffset = y * maskWidth;

    for (let x = 0; x < maskWidth; x += 1) {
      if (maskData[rowOffset + x] >= threshold) {
        if (rowLeft < 0) {
          rowLeft = x;
        }
        rowRight = x;
      }
    }

    if (rowLeft >= 0 && rowRight > rowLeft) {
      leftSum += rowLeft;
      rightSum += rowRight;
      rowCount += 1;
    }
  }

  if (rowCount === 0) {
    return null;
  }

  const averageLeft = leftSum / rowCount;
  const averageRight = rightSum / rowCount;
  return averageRight - averageLeft;
}

/** 세그멘테이션 마스크에서 어깨/가슴/허리/엉덩이 너비를 추출한다. */
export function extractSilhouetteWidths(
  maskData: Float32Array,
  maskWidth: number,
  maskHeight: number,
  landmarks: NormalizedLandmark[],
): SilhouetteWidths | null {
  if (landmarks.length < 33) {
    return null;
  }

  const leftShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
  const rightShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];
  const leftHip = landmarks[LANDMARK.LEFT_HIP];
  const rightHip = landmarks[LANDMARK.RIGHT_HIP];
  const leftKnee = landmarks[LANDMARK.LEFT_KNEE];
  const rightKnee = landmarks[LANDMARK.RIGHT_KNEE];

  if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) {
    return null;
  }

  const shoulderY = ((leftShoulder.y + rightShoulder.y) / 2) * maskHeight;
  const waistY = ((leftHip.y + rightHip.y) / 2) * maskHeight;
  const chestY = shoulderY + (waistY - shoulderY) * 0.4;
  const hipY =
    leftKnee && rightKnee
      ? waistY + ((((leftKnee.y + rightKnee.y) / 2) * maskHeight - waistY) * 0.2)
      : waistY;

  const shoulderWidthPx = extractSilhouetteWidthAtY(
    maskData,
    maskWidth,
    maskHeight,
    shoulderY,
  );
  const chestWidthPx = extractSilhouetteWidthAtY(
    maskData,
    maskWidth,
    maskHeight,
    chestY,
  );
  const waistWidthPx = extractSilhouetteWidthAtY(
    maskData,
    maskWidth,
    maskHeight,
    waistY,
  );
  const hipWidthPx = extractSilhouetteWidthAtY(
    maskData,
    maskWidth,
    maskHeight,
    hipY,
  );

  if (
    shoulderWidthPx === null ||
    chestWidthPx === null ||
    waistWidthPx === null ||
    hipWidthPx === null
  ) {
    return null;
  }

  return {
    shoulderWidthPx,
    chestWidthPx,
    waistWidthPx,
    hipWidthPx,
  };
}
