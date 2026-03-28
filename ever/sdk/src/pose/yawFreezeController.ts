import type { FacingZone } from "./facingDetector";

export interface YawFreezeState {
  isFrozen: boolean;
  frozenYaw: number | null;
}

const YAW_FREEZE_LIMIT = Math.PI / 2;

function clampFrozenYaw(yaw: number): number {
  return yaw >= 0 ? YAW_FREEZE_LIMIT : -YAW_FREEZE_LIMIT;
}

export class YawFreezeController {
  private _isFrozen = false;
  private _frozenYaw: number | null = null;

  update(zone: FacingZone, yaw: number, _displayYaw: number): YawFreezeState {
    const absYaw = Math.abs(yaw);

    if (!this._isFrozen) {
      if (zone !== "front" && absYaw >= YAW_FREEZE_LIMIT) {
        this._isFrozen = true;
        this._frozenYaw = clampFrozenYaw(yaw);
      }
    } else if (zone !== "back" && absYaw < YAW_FREEZE_LIMIT) {
      this.reset();
    }

    return {
      isFrozen: this._isFrozen,
      frozenYaw: this._frozenYaw,
    };
  }

  reset(): void {
    this._isFrozen = false;
    this._frozenYaw = null;
  }
}
