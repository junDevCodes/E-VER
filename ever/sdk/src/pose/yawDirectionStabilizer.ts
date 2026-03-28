export type YawDirection = "positive" | "negative" | "unknown";

export interface StabilizedYawState {
  rawYawDirection: YawDirection;
  yawDirection: YawDirection;
  committedYawDirection: YawDirection;
  pendingYawDirection: YawDirection;
  pendingCount: number;
  stableYaw: number;
}

type FacingZoneLike = "front" | "side" | "back";

const YAW_DIRECTION_COMMIT_THRESHOLD = (50 * Math.PI) / 180;
const YAW_DIRECTION_RELEASE_THRESHOLD = (30 * Math.PI) / 180;
const YAW_DIRECTION_COMMIT_FRAMES = 3;

function toYawDirection(yaw: number): YawDirection {
  if (Math.abs(yaw) < YAW_DIRECTION_COMMIT_THRESHOLD) {
    return "unknown";
  }

  return yaw >= 0 ? "positive" : "negative";
}

function directionToSign(direction: YawDirection): 1 | -1 | 0 {
  if (direction === "positive") {
    return 1;
  }

  if (direction === "negative") {
    return -1;
  }

  return 0;
}

export class YawDirectionStabilizer {
  private _committedYawDirection: YawDirection = "unknown";
  private _pendingYawDirection: YawDirection = "unknown";
  private _pendingCount = 0;

  update(zone: FacingZoneLike, yaw: number): StabilizedYawState {
    const absYaw = Math.abs(yaw);
    const rawYawDirection = toYawDirection(yaw);

    if (zone === "back") {
      this.reset();
      return this._buildState(rawYawDirection, "unknown", yaw);
    }

    if (absYaw < YAW_DIRECTION_RELEASE_THRESHOLD) {
      this.reset();
      return this._buildState(rawYawDirection, "unknown", yaw);
    }

    if (this._committedYawDirection !== "unknown") {
      return this._buildState(
        rawYawDirection,
        this._committedYawDirection,
        absYaw * directionToSign(this._committedYawDirection),
      );
    }

    if (rawYawDirection === "unknown") {
      this._clearPending();
      return this._buildState(rawYawDirection, "unknown", yaw);
    }

    if (this._pendingYawDirection === rawYawDirection) {
      this._pendingCount += 1;
    } else {
      this._pendingYawDirection = rawYawDirection;
      this._pendingCount = 1;
    }

    if (this._pendingCount >= YAW_DIRECTION_COMMIT_FRAMES) {
      this._committedYawDirection = this._pendingYawDirection;
      this._clearPending();
      return this._buildState(
        rawYawDirection,
        this._committedYawDirection,
        absYaw * directionToSign(this._committedYawDirection),
      );
    }

    return this._buildState(rawYawDirection, rawYawDirection, yaw);
  }

  reset(): void {
    this._committedYawDirection = "unknown";
    this._clearPending();
  }

  private _buildState(
    rawYawDirection: YawDirection,
    yawDirection: YawDirection,
    stableYaw: number,
  ): StabilizedYawState {
    return {
      rawYawDirection,
      yawDirection,
      committedYawDirection: this._committedYawDirection,
      pendingYawDirection: this._pendingYawDirection,
      pendingCount: this._pendingCount,
      stableYaw,
    };
  }

  private _clearPending(): void {
    this._pendingYawDirection = "unknown";
    this._pendingCount = 0;
  }
}
