import { LANDMARK, DEFAULT_HEIGHT_CM } from './constants'
import type { Landmark } from './constants'

export interface PixelScaleResult {
  scale: number
  heightCm: number
  usedDefaultHeight: boolean
}

/**
 * 두 랜드마크 간 pixel 거리를 계산한다.
 * @param landmarks - filteredLandmarks 배열 (MediaPipe Pose Lite 33-landmark)
 * @param indexA - 시작 랜드마크 인덱스
 * @param indexB - 종료 랜드마크 인덱스
 * @returns pixel 거리, 유효하지 않으면 null
 */
export function computeLinearDistance(landmarks: Landmark[] | null | undefined, indexA: number, indexB: number): number | null {
  if (!landmarks || !landmarks[indexA] || !landmarks[indexB]) return null

  const a = landmarks[indexA]
  const b = landmarks[indexB]

  const dx = a.x - b.x
  const dy = a.y - b.y
  const dist = Math.sqrt(dx * dx + dy * dy)

  return Number.isFinite(dist) ? dist : null
}

/**
 * 연결된 segment chain의 총 pixel 길이를 합산한다.
 * 예: [11, 13, 15] → dist(11→13) + dist(13→15)
 * @param landmarks - filteredLandmarks 배열
 * @param indices - 순서대로 연결할 랜드마크 인덱스 배열
 * @returns 합산 pixel 거리, 하나라도 유효하지 않으면 null
 */
export function computeSegmentChainLength(landmarks: Landmark[] | null | undefined, indices: number[] | null | undefined): number | null {
  if (!landmarks || !Array.isArray(indices) || indices.length < 2) return null

  let total = 0
  for (let i = 0; i < indices.length - 1; i++) {
    const dist = computeLinearDistance(landmarks, indices[i], indices[i + 1])
    if (dist === null) return null
    total += dist
  }

  return total
}

/**
 * 사용자 입력 키를 기준으로 pixel-to-cm 스케일 팩터를 계산한다.
 *
 * 기준: 머리 꼭대기(landmark 0) ~ 발(landmark 27,28 평균) 수직 pixel 거리
 * scale = height_cm / referencePixelHeight
 *
 * @param filteredLandmarks - 1-Euro filtered 랜드마크 배열
 * @param userHeightCm - 사용자 입력 키 (cm). null이면 DEFAULT_HEIGHT_CM 사용
 * @returns scale이 계산 불가능하면 null 반환
 */
export function computePixelScale(filteredLandmarks: Landmark[] | null | undefined, userHeightCm: number | null | undefined): PixelScaleResult | null {
  if (!filteredLandmarks) return null

  const head = filteredLandmarks[LANDMARK.NOSE]
  const leftAnkle = filteredLandmarks[LANDMARK.LEFT_ANKLE]
  const rightAnkle = filteredLandmarks[LANDMARK.RIGHT_ANKLE]

  if (!head || (!leftAnkle && !rightAnkle)) return null

  // 발 y좌표: 양발 평균, 한쪽만 있으면 그 쪽 사용
  let footY: number
  if (leftAnkle && rightAnkle) {
    footY = (leftAnkle.y + rightAnkle.y) / 2
  } else {
    footY = (leftAnkle || rightAnkle)!.y
  }

  const referencePixelHeight = Math.abs(footY - head.y)

  // pixel height가 0 이하이면 계산 불가
  if (!Number.isFinite(referencePixelHeight) || referencePixelHeight <= 0) return null

  const usedDefaultHeight = userHeightCm === null || userHeightCm === undefined || !Number.isFinite(userHeightCm) || userHeightCm <= 0
  const heightCm = usedDefaultHeight ? DEFAULT_HEIGHT_CM : userHeightCm
  const scale = heightCm / referencePixelHeight

  return { scale, heightCm, usedDefaultHeight }
}
