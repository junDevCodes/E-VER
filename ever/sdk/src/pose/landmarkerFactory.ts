import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

export const MEDIAPIPE_TASKS_VISION_VERSION = "0.10.32";
export const WASM_FILES_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_TASKS_VISION_VERSION}/wasm`;

/** 기본 프레임 감지 주기. 기본값은 모든 비디오 프레임을 처리한다. */
export const POSE_DETECTION_INTERVAL = 1;
export const DEFAULT_NUM_POSES = 3;
export const INTERPOLATION_ALPHA = 0.5;

export const MODEL_ASSET_PATHS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
  heavy:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task",
} as const;

export type ModelComplexity = keyof typeof MODEL_ASSET_PATHS;

function createVisionTaskCanvas(): HTMLCanvasElement | OffscreenCanvas | undefined {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(1, 1);
  }

  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    return canvas;
  }

  return undefined;
}

export async function createPoseLandmarker(
  modelAssetPath: string,
  minDetectionConfidence: number,
  minTrackingConfidence: number,
  outputSegmentationMasks: boolean,
  numPoses: number = DEFAULT_NUM_POSES,
): Promise<PoseLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(WASM_FILES_URL);

  const sharedOptions = {
    baseOptions: {
      modelAssetPath,
    },
    runningMode: "VIDEO" as const,
    numPoses,
    outputSegmentationMasks,
    canvas: createVisionTaskCanvas(),
    minPoseDetectionConfidence: minDetectionConfidence,
    minPosePresenceConfidence: minTrackingConfidence,
    minTrackingConfidence,
  };

  try {
    return await PoseLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: {
        ...sharedOptions.baseOptions,
        delegate: "GPU",
      },
    });
  } catch {
    return PoseLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: {
        ...sharedOptions.baseOptions,
        delegate: "CPU",
      },
    });
  }
}
