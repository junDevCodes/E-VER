/**
 * 3상태 Facing 감지 모듈 (front / side / back).
 *
 * 설계 결정:
 *  D1: pitch와 zone은 독립 상태로 분리한다 (pitch가 zone에 영향 없음).
 *  D2: bodyYaw가 제공되면 yaw-only 판정. 미제공 시 2D 신호 fallback.
 *
 * zone 판정 (yaw-only, D2):
 *   |yaw| < 80°    → front
 *   80° ≤ |yaw| < 100° → side
 *   |yaw| ≥ 100°   → back
 *
 * yaw collapse 보정:
 *   2D landmark yaw는 ~80°에서 0°로 붕괴 (어깨 X좌표 수렴).
 *   side/back 상태에서 yaw가 front를 가리키면 2D 신호로 교차 검증.
 *
 * pitchClamped (D1, zone과 독립):
 *   |pitch| > 25° → true (몸통만 rest 블렌딩, 팔 추적 유지)
 *
 * 히스테리시스 (zone 전환만):
 *   front → side:  8프레임 연속
 *   side → back:   5프레임 연속
 *   back → side:   5프레임 연속
 *   side → front:  5프레임 연속
 *
 * 하위 호환: bodyYaw 미제공 시 기존 2D 3신호(어깨순서, 코, 귀) fallback → front or back.
 */
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LANDMARK } from '@/types/pose';
import {
  YawDirectionStabilizer,
  type YawDirection,
} from './yaw-direction-stabilizer';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** front ↔ side 경계 (라디안). 80° */
const YAW_FRONT_LIMIT = (80 * Math.PI) / 180;

/** side ↔ back(freeze) 경계 (라디안). 100° */
const YAW_BACK_LIMIT = (100 * Math.PI) / 180;

/** 몸통 클램핑 한계 (라디안). 25° */
const PITCH_CLAMP_LIMIT = (25 * Math.PI) / 180;

/** front → side 히스테리시스 (프레임) */
const FRAMES_FRONT_TO_SIDE = 8;

/** side → back 히스테리시스 (프레임) */
const FRAMES_SIDE_TO_BACK = 5;

/** back → side 히스테리시스 (프레임) */
const FRAMES_BACK_TO_SIDE = 5;

/** side → front 히스테리시스 (프레임) */
const FRAMES_SIDE_TO_FRONT = 5;

// 2D fallback 상수 (하위 호환)
const NOSE_VIS_THRESHOLD = 0.5;
const EAR_SYMMETRY_DIFF_THRESHOLD = 0.3;
const EAR_MIN_VIS_THRESHOLD = 0.2;
const BACK_FRAMES_THRESHOLD_2D = 5;
const FRONT_FRAMES_THRESHOLD_2D = 8;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type FacingZone = 'front' | 'side' | 'back';

export interface FacingState {
  /** 히스테리시스 적용 후 zone */
  zone: FacingZone;
  /** 현재 프레임 raw zone */
  rawZone: FacingZone;
  /** zone === 'front' (하위 호환) */
  isFrontFacing: boolean;
  /** |pitch| > PITCH_CLAMP_LIMIT (zone과 독립) */
  pitchClamped: boolean;
  /** 방향 안정화가 적용된 bodyYaw */
  bodyYaw: number;
  /** tilt magnitude (0=직립, π/2=수평) */
  bodyPitch: number;
  /** 현재 프레임 raw yaw 부호 방향 */
  rawYawDirection: YawDirection;
  /** 화면 적용용 안정화 yaw 부호 방향 */
  yawDirection: YawDirection;
  /** 확정된 yaw 부호 방향 */
  committedYawDirection: YawDirection;
}

export interface FacingSignals {
  shoulderOrder: boolean;
  noseVisible: boolean;
  earSymmetry: boolean;
}

// ---------------------------------------------------------------------------
// 2D Signal extraction (하위 호환 fallback)
// ---------------------------------------------------------------------------

function vis(lm: NormalizedLandmark | undefined): number {
  return lm?.visibility ?? 0;
}

export function extractFacingSignals(
  landmarks: NormalizedLandmark[] | null,
): FacingSignals {
  if (!landmarks || landmarks.length < 33) {
    return { shoulderOrder: false, noseVisible: false, earSymmetry: false };
  }

  const leftShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
  const rightShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];
  const nose = landmarks[LANDMARK.NOSE];
  const leftEar = landmarks[LANDMARK.LEFT_EAR];
  const rightEar = landmarks[LANDMARK.RIGHT_EAR];

  const shoulderOrder = leftShoulder.x < rightShoulder.x;
  const noseVisible = vis(nose) > NOSE_VIS_THRESHOLD;

  const leftEarVis = vis(leftEar);
  const rightEarVis = vis(rightEar);
  const earDiff = Math.abs(leftEarVis - rightEarVis);
  const earMaxVis = Math.max(leftEarVis, rightEarVis);
  const earSymmetry =
    earDiff < EAR_SYMMETRY_DIFF_THRESHOLD &&
    earMaxVis > EAR_MIN_VIS_THRESHOLD;

  return { shoulderOrder, noseVisible, earSymmetry };
}

export function isRawFrontFacing(signals: FacingSignals): boolean {
  let votes = 0;
  if (signals.shoulderOrder) votes++;
  if (signals.noseVisible) votes++;
  if (signals.earSymmetry) votes++;
  return votes >= 2;
}

// ---------------------------------------------------------------------------
// Zone computation
// ---------------------------------------------------------------------------

function yawToRawZone(absYaw: number): FacingZone {
  if (absYaw < YAW_FRONT_LIMIT) return 'front';
  if (absYaw < YAW_BACK_LIMIT) return 'side';
  return 'back';
}

// ---------------------------------------------------------------------------
// Stateful detector
// ---------------------------------------------------------------------------

export class FacingDetector {
  private _zone: FacingZone = 'front';
  private _consecutiveCount = 0;
  private _lastRawZone: FacingZone = 'front';

  // 2D fallback 상태
  private _2dFrontCount = 0;
  private _2dBackCount = 0;
  private _2dIsFront = true;
  private _yawDirectionStabilizer = new YawDirectionStabilizer();

  get zone(): FacingZone {
    return this._zone;
  }

  /** 하위 호환 */
  get isFrontFacing(): boolean {
    return this._zone === 'front';
  }

  get frontCount(): number {
    return this._lastRawZone === 'front' ? this._consecutiveCount : 0;
  }

  get backCount(): number {
    return this._lastRawZone === 'back' ? this._consecutiveCount : 0;
  }

  /**
   * 매 프레임 호출.
   * bodyYaw 제공 시 yaw-only 판정 (주 경로).
   * bodyYaw 미제공 시 2D 신호 fallback.
   */
  update(
    landmarks: NormalizedLandmark[] | null,
    bodyYaw?: number,
    bodyPitch?: number,
  ): FacingState {
    const rawYaw = bodyYaw ?? 0;
    const pitch = bodyPitch ?? 0;
    const pitchClamped = Math.abs(pitch) > PITCH_CLAMP_LIMIT;

    let rawZone: FacingZone;

    if (bodyYaw !== undefined) {
      // 주 경로: yaw 기반
      rawZone = yawToRawZone(Math.abs(bodyYaw));

      // Yaw collapse 보정: 2D landmark 기반 yaw는 ~80°에서 0°로 붕괴한다.
      // (어깨 X좌표 수렴 → quaternion이 정면으로 회귀)
      // 이미 side/back이었는데 yaw가 갑자기 front를 가리키면,
      // 2D 신호(코/귀/어깨)로 실제 뒤돌았는지 교차 검증한다.
      if (rawZone === 'front' && this._zone !== 'front') {
        const signals = extractFacingSignals(landmarks);
        if (!isRawFrontFacing(signals)) {
          rawZone = 'back'; // 2D 신호가 "뒤돌았음" 확인 → back 유지
        }
      }
    } else {
      // 하위 호환 fallback: 2D 신호 → front or back (side 없음)
      rawZone = this._resolve2dFallback(landmarks);
    }

    // 히스테리시스
    this._applyHysteresis(rawZone);

    const stabilizedYaw = bodyYaw !== undefined
      ? this._yawDirectionStabilizer.update(this._zone, rawYaw)
      : null;

    if (bodyYaw === undefined) {
      this._yawDirectionStabilizer.reset();
    }

    return {
      zone: this._zone,
      rawZone,
      isFrontFacing: this._zone === 'front',
      pitchClamped,
      bodyYaw: stabilizedYaw?.stableYaw ?? rawYaw,
      bodyPitch: pitch,
      rawYawDirection: stabilizedYaw?.rawYawDirection ?? 'unknown',
      yawDirection: stabilizedYaw?.yawDirection ?? 'unknown',
      committedYawDirection: stabilizedYaw?.committedYawDirection ?? 'unknown',
    };
  }

  reset(): void {
    this._zone = 'front';
    this._consecutiveCount = 0;
    this._lastRawZone = 'front';
    this._2dFrontCount = 0;
    this._2dBackCount = 0;
    this._2dIsFront = true;
    this._yawDirectionStabilizer.reset();
  }

  // ── 2D fallback ──

  private _resolve2dFallback(landmarks: NormalizedLandmark[] | null): FacingZone {
    const signals = extractFacingSignals(landmarks);
    const rawFront = isRawFrontFacing(signals);

    if (rawFront) {
      this._2dFrontCount++;
      this._2dBackCount = 0;
    } else {
      this._2dBackCount++;
      this._2dFrontCount = 0;
    }

    if (this._2dIsFront) {
      if (this._2dBackCount >= BACK_FRAMES_THRESHOLD_2D) {
        this._2dIsFront = false;
      }
    } else {
      if (this._2dFrontCount >= FRONT_FRAMES_THRESHOLD_2D) {
        this._2dIsFront = true;
      }
    }

    return this._2dIsFront ? 'front' : 'back';
  }

  // ── 히스테리시스 ──

  private _applyHysteresis(rawZone: FacingZone): void {
    if (rawZone === this._lastRawZone) {
      this._consecutiveCount++;
    } else {
      this._lastRawZone = rawZone;
      this._consecutiveCount = 1;
    }

    const threshold = this._getTransitionThreshold(this._zone, rawZone);
    if (threshold !== null && this._consecutiveCount >= threshold) {
      this._zone = rawZone;
    }
  }

  private _getTransitionThreshold(
    current: FacingZone,
    target: FacingZone,
  ): number | null {
    if (current === target) return null; // 같은 zone이면 전환 불필요

    if (current === 'front' && target === 'side') return FRAMES_FRONT_TO_SIDE;
    if (current === 'front' && target === 'back') return FRAMES_FRONT_TO_SIDE; // front→back도 side 거쳐야 하지만, 급격 전환 시 직접
    if (current === 'side' && target === 'back') return FRAMES_SIDE_TO_BACK;
    if (current === 'back' && target === 'side') return FRAMES_BACK_TO_SIDE;
    if (current === 'side' && target === 'front') return FRAMES_SIDE_TO_FRONT;
    if (current === 'back' && target === 'front') return FRAMES_BACK_TO_SIDE; // back→front도 side 거쳐야 하지만, 급격 복귀 시 직접

    return FRAMES_FRONT_TO_SIDE; // fallback
  }
}
