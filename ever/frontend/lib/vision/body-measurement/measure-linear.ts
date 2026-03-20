import {
  LANDMARK,
  ARM_CHAIN_LEFT,
  ARM_CHAIN_RIGHT,
  INSEAM_CHAIN_LEFT,
  INSEAM_CHAIN_RIGHT,
  NECK_PROXY_LANDMARK,
} from './constants'
import type { Landmark } from './constants'
import { computeLinearDistance, computeSegmentChainLength } from './scale-utils'

export interface Point2D {
  x: number
  y: number
}

/**
 * 어깨 너비 (landmark 11 ↔ 12)
 * @param filteredLandmarks
 * @param scale - pixel-to-cm 스케일 팩터
 * @returns shoulder_width_cm
 */
export function measureShoulderWidth(filteredLandmarks: Landmark[] | null | undefined, scale: number): number | null {
  const dist = computeLinearDistance(filteredLandmarks, LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER)
  if (dist === null || !Number.isFinite(scale) || scale <= 0) return null
  return dist * scale
}

/**
 * 팔 길이 (어깨 → 팔꿈치 → 손목 segment 합산)
 * @param filteredLandmarks
 * @param scale
 * @param side
 * @returns arm_length_cm
 */
export function measureArmLength(filteredLandmarks: Landmark[] | null | undefined, scale: number, side: 'left' | 'right'): number | null {
  const chain = side === 'left' ? ARM_CHAIN_LEFT : ARM_CHAIN_RIGHT
  const dist = computeSegmentChainLength(filteredLandmarks, chain as number[])
  if (dist === null || !Number.isFinite(scale) || scale <= 0) return null
  return dist * scale
}

/**
 * 인심 (힙 → 무릎 → 발목 segment 합산)
 * @param filteredLandmarks
 * @param scale
 * @param side
 * @returns inseam_cm
 */
export function measureInseam(filteredLandmarks: Landmark[] | null | undefined, scale: number, side: 'left' | 'right'): number | null {
  const chain = side === 'left' ? INSEAM_CHAIN_LEFT : INSEAM_CHAIN_RIGHT
  const dist = computeSegmentChainLength(filteredLandmarks, chain as number[])
  if (dist === null || !Number.isFinite(scale) || scale <= 0) return null
  return dist * scale
}

/**
 * 두 랜드마크 인덱스의 중간점을 계산한다.
 * @param landmarks
 * @param idxA
 * @param idxB
 * @returns 중간점 좌표 또는 null
 */
export function computeMidpoint(landmarks: Landmark[] | null | undefined, idxA: number, idxB: number): Point2D | null {
  if (!landmarks || !landmarks[idxA] || !landmarks[idxB]) return null
  return {
    x: (landmarks[idxA].x + landmarks[idxB].x) / 2,
    y: (landmarks[idxA].y + landmarks[idxB].y) / 2,
  }
}

/**
 * 몸통 길이: 어깨 중간점(11,12) → 힙 중간점(23,24) 거리
 * @param filteredLandmarks
 * @param scale
 * @returns torso_length_cm
 */
export function measureTorsoLength(filteredLandmarks: Landmark[] | null | undefined, scale: number): number | null {
  const shoulderMid = computeMidpoint(filteredLandmarks, LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER)
  const hipMid = computeMidpoint(filteredLandmarks, LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP)

  if (!shoulderMid || !hipMid || !Number.isFinite(scale) || scale <= 0) return null

  const dx = shoulderMid.x - hipMid.x
  const dy = shoulderMid.y - hipMid.y
  const dist = Math.sqrt(dx * dx + dy * dy)

  return Number.isFinite(dist) ? dist * scale : null
}

/**
 * 목-힙 길이: 코(landmark 0, 목 대용) → 힙 중간점(23,24) 거리
 * @param filteredLandmarks
 * @param scale
 * @returns neck_to_hip_cm
 */
export function measureNeckToHip(filteredLandmarks: Landmark[] | null | undefined, scale: number): number | null {
  if (!filteredLandmarks || !filteredLandmarks[NECK_PROXY_LANDMARK]) return null

  const hipMid = computeMidpoint(filteredLandmarks, LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP)
  if (!hipMid || !Number.isFinite(scale) || scale <= 0) return null

  const nose = filteredLandmarks[NECK_PROXY_LANDMARK]
  const dx = nose.x - hipMid.x
  const dy = nose.y - hipMid.y
  const dist = Math.sqrt(dx * dx + dy * dy)

  return Number.isFinite(dist) ? dist * scale : null
}

/**
 * E3-03: 어깨 기울기 (정면 keypoint 기반)
 * 왼쪽 어깨 → 오른쪽 어깨 사이의 y차이로 기울기(deg)를 산출한다.
 * 완전 수평이면 0도, 기울어질수록 값이 커진다.
 *
 * @param filteredLandmarks
 * @returns shoulder_slope_deg (0~90), 계산 불가 시 null
 */
export function measureShoulderSlope(filteredLandmarks: Landmark[] | null | undefined): number | null {
  if (!filteredLandmarks) return null

  const lShoulder = filteredLandmarks[LANDMARK.LEFT_SHOULDER]
  const rShoulder = filteredLandmarks[LANDMARK.RIGHT_SHOULDER]
  if (!lShoulder || !rShoulder) return null

  const dx = Math.abs(lShoulder.x - rShoulder.x)
  const dy = Math.abs(lShoulder.y - rShoulder.y)

  if (dx < 1e-6 && dy < 1e-6) return null

  const rad = Math.atan2(dy, dx)
  const deg = rad * (180 / Math.PI)

  return Number.isFinite(deg) ? deg : null
}
