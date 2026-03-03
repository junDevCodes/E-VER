import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

/** Re-export for convenience within ar/ components */
export type { PoseEstimationResult };

/** Return type of usePoseEstimation hook, consumed by AR components */
export interface UsePoseEstimationReturn {
  detect: (video: HTMLVideoElement) => PoseEstimationResult | null;
  ready: boolean;
  error: string | null;
  lastPoseMs: number;
}
