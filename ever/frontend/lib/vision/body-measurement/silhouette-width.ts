import { LANDMARK, WAIST_Y_INTERPOLATION_RATIO, SILHOUETTE_MULTI_ROW_RADIUS } from './constants'
import type { Landmark } from './constants'

export interface SilhouetteBounds {
  left: number
  right: number
  width: number
  yNorm: number
}

/**
 * 단일 row에서 foreground 좌우 경계를 스캔한다.
 * extractSilhouetteBounds의 내부 헬퍼.
 */
function scanRowBounds(
  segmentationMask: ArrayLike<number>,
  maskWidth: number,
  row: number,
): { left: number; right: number } | null {
  const rowStart = row * maskWidth
  let leftMost = -1
  let rightMost = -1

  for (let x = 0; x < maskWidth; x++) {
    if (segmentationMask[rowStart + x] > 0) {
      if (leftMost === -1) leftMost = x
      rightMost = x
    }
  }

  if (leftMost === -1) return null
  return { left: leftMost, right: rightMost }
}

/**
 * 정렬된 숫자 배열에서 median을 반환한다.
 */
function median(values: number[]): number {
  values.sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  if (values.length % 2 === 0) {
    return Math.round((values[mid - 1] + values[mid]) / 2)
  }
  return values[mid]
}

/**
 * 특정 normalized y 좌표에서 mask의 좌우 foreground 경계를 반환한다.
 * overlay(시각화)와 측정 모듈이 동일한 row scan 로직을 공유한다.
 *
 * 프레임간 jitter를 줄이기 위해 대상 row ± SILHOUETTE_MULTI_ROW_RADIUS 범위에서
 * 각 row의 left/right를 수집하고 median을 취한다.
 *
 * @param segmentationMask - row-major 1D mask 배열
 * @param maskWidth  - mask 가로 해상도
 * @param maskHeight - mask 세로 해상도
 * @param yNormalized - 0~1 사이의 normalized y 좌표 (0=상단, 1=하단)
 * @returns foreground 경계 정보 또는 null
 */
export function extractSilhouetteBounds(
  segmentationMask: ArrayLike<number> | null | undefined,
  maskWidth: number,
  maskHeight: number,
  yNormalized: number,
): SilhouetteBounds | null {
  if (!segmentationMask || !maskWidth || !maskHeight) return null
  if (!Number.isFinite(yNormalized) || yNormalized < 0 || yNormalized > 1) return null

  const centerRow = Math.round(yNormalized * (maskHeight - 1))
  if (centerRow < 0 || centerRow >= maskHeight) return null

  const rowMin = Math.max(0, centerRow - SILHOUETTE_MULTI_ROW_RADIUS)
  const rowMax = Math.min(maskHeight - 1, centerRow + SILHOUETTE_MULTI_ROW_RADIUS)

  const lefts: number[] = []
  const rights: number[] = []

  for (let r = rowMin; r <= rowMax; r++) {
    const bounds = scanRowBounds(segmentationMask, maskWidth, r)
    if (bounds) {
      lefts.push(bounds.left)
      rights.push(bounds.right)
    }
  }

  if (lefts.length === 0) return null

  const medianLeft = median(lefts)
  const medianRight = median(rights)

  return {
    left: medianLeft,
    right: medianRight,
    width: medianRight - medianLeft + 1,
    yNorm: yNormalized,
  }
}

export function extractSilhouetteWidth(
  segmentationMask: ArrayLike<number> | null | undefined,
  maskWidth: number,
  maskHeight: number,
  yNormalized: number,
): number | null {
  const bounds = extractSilhouetteBounds(segmentationMask, maskWidth, maskHeight, yNormalized)
  return bounds ? bounds.width : null
}

/**
 * 랜드마크 y좌표를 기준으로 mask에서 체표면 수평 너비를 추출한다.
 * landmarkIndices에 여러 인덱스를 주면 그 평균 y좌표를 사용한다.
 *
 * @param segmentationMask
 * @param maskWidth
 * @param maskHeight
 * @param filteredLandmarks - normalized 좌표 (0~1)
 * @param landmarkIndices - 사용할 랜드마크 인덱스 배열
 * @returns foreground 너비(pixel) 또는 null
 */
export function extractWidthAtLandmarkY(
  segmentationMask: ArrayLike<number> | null | undefined,
  maskWidth: number,
  maskHeight: number,
  filteredLandmarks: Landmark[] | null | undefined,
  landmarkIndices: number[],
): number | null {
  if (!filteredLandmarks || !landmarkIndices || landmarkIndices.length === 0) return null

  let sumY = 0
  let count = 0

  for (const idx of landmarkIndices) {
    const lm = filteredLandmarks[idx]
    if (!lm || !Number.isFinite(lm.y)) continue
    sumY += lm.y
    count++
  }

  if (count === 0) return null

  const yNormalized = sumY / count
  return extractSilhouetteWidth(segmentationMask, maskWidth, maskHeight, yNormalized)
}

/**
 * 가슴 높이(landmark 11,12 중간점 y)에서 실루엣 너비를 추출한다.
 */
export function extractChestWidth(
  segmentationMask: ArrayLike<number> | null | undefined,
  maskWidth: number,
  maskHeight: number,
  filteredLandmarks: Landmark[] | null | undefined,
): number | null {
  return extractWidthAtLandmarkY(
    segmentationMask, maskWidth, maskHeight, filteredLandmarks,
    [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER]
  )
}

/**
 * 허리 높이(어깨 중간점에서 힙 중간점까지의 위로 30% 지점)에서 실루엣 너비를 추출한다.
 */
export function extractWaistWidth(
  segmentationMask: ArrayLike<number> | null | undefined,
  maskWidth: number,
  maskHeight: number,
  filteredLandmarks: Landmark[] | null | undefined,
): number | null {
  if (!filteredLandmarks) return null

  const lShoulder = filteredLandmarks[LANDMARK.LEFT_SHOULDER]
  const rShoulder = filteredLandmarks[LANDMARK.RIGHT_SHOULDER]
  const lHip = filteredLandmarks[LANDMARK.LEFT_HIP]
  const rHip = filteredLandmarks[LANDMARK.RIGHT_HIP]

  if (!lShoulder || !rShoulder || !lHip || !rHip) return null
  if (!Number.isFinite(lShoulder.y) || !Number.isFinite(rShoulder.y) ||
      !Number.isFinite(lHip.y) || !Number.isFinite(rHip.y)) return null

  const shoulderMidY = (lShoulder.y + rShoulder.y) / 2
  const hipMidY = (lHip.y + rHip.y) / 2

  // 허리 y = 힙 중간점에서 위로 30% 지점
  // hipMidY > shoulderMidY (아래가 더 큰 y값) 이므로:
  // waistY = hipMidY - (hipMidY - shoulderMidY) * WAIST_Y_INTERPOLATION_RATIO
  const waistY = hipMidY - (hipMidY - shoulderMidY) * WAIST_Y_INTERPOLATION_RATIO

  return extractSilhouetteWidth(segmentationMask, maskWidth, maskHeight, waistY)
}

/**
 * 힙 높이(landmark 23,24 y 좌표)에서 실루엣 너비를 추출한다.
 */
export function extractHipWidth(
  segmentationMask: ArrayLike<number> | null | undefined,
  maskWidth: number,
  maskHeight: number,
  filteredLandmarks: Landmark[] | null | undefined,
): number | null {
  return extractWidthAtLandmarkY(
    segmentationMask, maskWidth, maskHeight, filteredLandmarks,
    [LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP]
  )
}
