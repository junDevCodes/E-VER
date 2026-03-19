/** 웹캠 및 포즈 추적 상태 슬라이스. */
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { StateCreator } from 'zustand';

import { createInitialTrackingRuntimeState } from '@/lib/tracking/trackingState';
import type { SilhouetteWidths } from '@/types/measurement';
import type { PoseRig } from '@/types/pose';
import type { TrackingQuality } from '@/types/tracking';

/** 포즈 추적 배치 업데이트용 부분 타입. */
export type PoseTrackingBatch = Partial<{
  landmarks: NormalizedLandmark[] | null;
  poseRig: PoseRig | null;
  poseConfidence: number;
  poseFps: number;
  isTracking: boolean;
  silhouetteWidths: SilhouetteWidths | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
  detectedPersonCount: number;
  lockedPersonId: string | null;
  trackingQuality: TrackingQuality;
}>;

export interface TrackingSlice {
  // 웹캠
  webcamReady: boolean;
  setWebcamReady: (ready: boolean) => void;
  webcamError: string | null;
  setWebcamError: (error: string | null) => void;

  // 포즈 추적
  landmarks: NormalizedLandmark[] | null;
  setLandmarks: (landmarks: NormalizedLandmark[] | null) => void;
  poseRig: PoseRig | null;
  setPoseRig: (rig: PoseRig | null) => void;
  poseConfidence: number;
  setPoseConfidence: (confidence: number) => void;
  poseFps: number;
  setPoseFps: (fps: number) => void;
  isTracking: boolean;
  setIsTracking: (tracking: boolean) => void;
  silhouetteWidths: SilhouetteWidths | null;
  setSilhouetteWidths: (silhouetteWidths: SilhouetteWidths | null) => void;
  poseFrameWidth: number;
  poseFrameHeight: number;
  setPoseFrameSize: (width: number, height: number) => void;
  detectedPersonCount: number;
  setDetectedPersonCount: (count: number) => void;
  lockedPersonId: string | null;
  setLockedPersonId: (personId: string | null) => void;
  trackingQuality: TrackingQuality;
  setTrackingQuality: (trackingQuality: TrackingQuality) => void;
  setPoseTrackingState: (state: PoseTrackingBatch) => void;
}

export const createTrackingSlice: StateCreator<TrackingSlice, [], [], TrackingSlice> = (
  set,
) => ({
  ...createInitialTrackingRuntimeState(),
  // 웹캠
  webcamReady: false,
  setWebcamReady: (ready) => set({ webcamReady: ready }),
  webcamError: null,
  setWebcamError: (error) => set({ webcamError: error }),

  // 포즈 추적
  landmarks: null,
  setLandmarks: (landmarks) => set({ landmarks }),
  poseRig: null,
  setPoseRig: (rig) => set({ poseRig: rig }),
  poseConfidence: 0,
  setPoseConfidence: (confidence) => set({ poseConfidence: confidence }),
  poseFps: 0,
  setPoseFps: (fps) => set({ poseFps: fps }),
  isTracking: false,
  setIsTracking: (tracking) => set({ isTracking: tracking }),
  silhouetteWidths: null,
  setSilhouetteWidths: (silhouetteWidths) => set({ silhouetteWidths }),
  poseFrameWidth: 0,
  poseFrameHeight: 0,
  setPoseFrameSize: (width, height) =>
    set({ poseFrameWidth: width, poseFrameHeight: height }),
  setDetectedPersonCount: (count) => set({ detectedPersonCount: count }),
  setLockedPersonId: (personId) => set({ lockedPersonId: personId }),
  setTrackingQuality: (trackingQuality) => set({ trackingQuality }),
  setPoseTrackingState: (state) => set(state),
});
