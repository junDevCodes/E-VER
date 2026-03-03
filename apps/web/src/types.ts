import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

/** Adapter interface for pluggable VTON processing */
export interface VtonProcessor {
  /**
   * Process a single video frame with garment overlay.
   * Returns the composited frame as ImageData or null if passthrough.
   */
  processFrame(
    videoFrame: HTMLCanvasElement,
    garmentImage: HTMLImageElement | null,
  ): Promise<ImageData | null>;

  dispose(): void;
}

/** Stats exposed to the debug overlay */
export interface FrameStats {
  captureFps: number;
  renderFps: number;
  sendFps: number;
  roundTripMs: number;
  poseMs?: number;
  boneMs?: number;
  gpuTier?: number;
}

/** Single pose landmark with visibility */
export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** Result from MediaPipe pose detection */
export interface PoseResult {
  landmarks: NormalizedLandmark[];
  worldLandmarks: NormalizedLandmark[];
  timestamp: number;
}

/** Garment asset metadata */
export interface GarmentAssetMeta {
  /** Original image URL (for 2D fallback) */
  imageUrl: string | null;
  /** 3D model URL (rigged GLB) */
  glbUrl: string | null;
  /** Whether this is a converted 3D garment */
  is3D: boolean;
  /** Conversion status */
  conversionStatus: "idle" | "converting" | "done" | "error";
  /** Error message if conversion failed */
  error?: string;
}

/** Render mode */
export type RenderMode = "legacy" | "ar3d";

/** VRM bone name mapping */
export type VRMBoneName =
  | "hips"
  | "spine"
  | "chest"
  | "upperChest"
  | "neck"
  | "head"
  | "leftUpperArm"
  | "leftLowerArm"
  | "leftHand"
  | "rightUpperArm"
  | "rightLowerArm"
  | "rightHand"
  | "leftUpperLeg"
  | "leftLowerLeg"
  | "leftFoot"
  | "rightUpperLeg"
  | "rightLowerLeg"
  | "rightFoot";
