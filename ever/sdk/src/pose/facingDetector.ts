import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

import { LANDMARK } from "../types/pose";
import {
  YawDirectionStabilizer,
  type YawDirection,
} from "./yawDirectionStabilizer";

const YAW_FRONT_LIMIT = (80 * Math.PI) / 180;
const YAW_BACK_LIMIT = (100 * Math.PI) / 180;
const PITCH_CLAMP_LIMIT = (25 * Math.PI) / 180;
const FRAMES_FRONT_TO_SIDE = 8;
const FRAMES_SIDE_TO_BACK = 5;
const FRAMES_BACK_TO_SIDE = 5;
const FRAMES_SIDE_TO_FRONT = 5;
const NOSE_VIS_THRESHOLD = 0.5;
const EAR_SYMMETRY_DIFF_THRESHOLD = 0.3;
const EAR_MIN_VIS_THRESHOLD = 0.2;
const BACK_FRAMES_THRESHOLD_2D = 5;
const FRONT_FRAMES_THRESHOLD_2D = 8;

export type FacingZone = "front" | "side" | "back";

export interface FacingState {
  zone: FacingZone;
  rawZone: FacingZone;
  isFrontFacing: boolean;
  pitchClamped: boolean;
  bodyYaw: number;
  bodyPitch: number;
  rawYawDirection: YawDirection;
  yawDirection: YawDirection;
  committedYawDirection: YawDirection;
}

export interface FacingSignals {
  shoulderOrder: boolean;
  noseVisible: boolean;
  earSymmetry: boolean;
}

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
  if (signals.shoulderOrder) votes += 1;
  if (signals.noseVisible) votes += 1;
  if (signals.earSymmetry) votes += 1;
  return votes >= 2;
}

function yawToRawZone(absYaw: number): FacingZone {
  if (absYaw < YAW_FRONT_LIMIT) return "front";
  if (absYaw < YAW_BACK_LIMIT) return "side";
  return "back";
}

export class FacingDetector {
  private _zone: FacingZone = "front";
  private _consecutiveCount = 0;
  private _lastRawZone: FacingZone = "front";
  private _2dFrontCount = 0;
  private _2dBackCount = 0;
  private _2dIsFront = true;
  private _yawDirectionStabilizer = new YawDirectionStabilizer();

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
      rawZone = yawToRawZone(Math.abs(bodyYaw));
      if (rawZone === "front" && this._zone !== "front") {
        const signals = extractFacingSignals(landmarks);
        if (!isRawFrontFacing(signals)) {
          rawZone = "back";
        }
      }
    } else {
      rawZone = this._resolve2dFallback(landmarks);
    }

    this._applyHysteresis(rawZone);

    const stabilizedYaw =
      bodyYaw !== undefined
        ? this._yawDirectionStabilizer.update(this._zone, rawYaw)
        : null;

    if (bodyYaw === undefined) {
      this._yawDirectionStabilizer.reset();
    }

    return {
      zone: this._zone,
      rawZone,
      isFrontFacing: this._zone === "front",
      pitchClamped,
      bodyYaw: stabilizedYaw?.stableYaw ?? rawYaw,
      bodyPitch: pitch,
      rawYawDirection: stabilizedYaw?.rawYawDirection ?? "unknown",
      yawDirection: stabilizedYaw?.yawDirection ?? "unknown",
      committedYawDirection: stabilizedYaw?.committedYawDirection ?? "unknown",
    };
  }

  reset(): void {
    this._zone = "front";
    this._consecutiveCount = 0;
    this._lastRawZone = "front";
    this._2dFrontCount = 0;
    this._2dBackCount = 0;
    this._2dIsFront = true;
    this._yawDirectionStabilizer.reset();
  }

  private _resolve2dFallback(landmarks: NormalizedLandmark[] | null): FacingZone {
    const signals = extractFacingSignals(landmarks);
    const rawFront = isRawFrontFacing(signals);

    if (rawFront) {
      this._2dFrontCount += 1;
      this._2dBackCount = 0;
    } else {
      this._2dBackCount += 1;
      this._2dFrontCount = 0;
    }

    if (this._2dIsFront) {
      if (this._2dBackCount >= BACK_FRAMES_THRESHOLD_2D) {
        this._2dIsFront = false;
      }
    } else if (this._2dFrontCount >= FRONT_FRAMES_THRESHOLD_2D) {
      this._2dIsFront = true;
    }

    return this._2dIsFront ? "front" : "back";
  }

  private _applyHysteresis(rawZone: FacingZone): void {
    if (rawZone === this._lastRawZone) {
      this._consecutiveCount += 1;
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
    if (current === target) return null;
    if (current === "front" && target === "side") return FRAMES_FRONT_TO_SIDE;
    if (current === "front" && target === "back") return FRAMES_FRONT_TO_SIDE;
    if (current === "side" && target === "back") return FRAMES_SIDE_TO_BACK;
    if (current === "back" && target === "side") return FRAMES_BACK_TO_SIDE;
    if (current === "side" && target === "front") return FRAMES_SIDE_TO_FRONT;
    if (current === "back" && target === "front") return FRAMES_BACK_TO_SIDE;
    return FRAMES_FRONT_TO_SIDE;
  }
}
