/**
 * MediaPipe PoseLandmarker 팩토리 모듈.
 * Landmarker 초기화에 필요한 상수와 생성 함수를 제공한다.
 */
import {
  FilesetResolver,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";

/** MediaPipe Vision WASM 파일 CDN URL. */
export const MEDIAPIPE_TASKS_VISION_VERSION = '0.10.33';
export const WASM_FILES_URL =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_TASKS_VISION_VERSION}/wasm`;

/** 프레임 스킵 주기. 이 값만큼 프레임을 건너뛴 뒤 감지를 수행한다. */
export const POSE_DETECTION_INTERVAL = 2;

/** Person Lock 후보 수집용 최대 포즈 개수. */
export const DEFAULT_NUM_POSES = 3;

/** 보간 알파값. 감지 프레임 사이의 전환 부드러움을 제어한다. */
export const INTERPOLATION_ALPHA = 0.5;

/** 모델 복잡도별 에셋 다운로드 경로. */
export const MODEL_ASSET_PATHS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
  heavy:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task",
} as const;

/** 모델 복잡도 키 타입. */
export type ModelComplexity = keyof typeof MODEL_ASSET_PATHS;

/**
 * PoseLandmarker 인스턴스를 생성한다.
 * GPU 가속을 먼저 시도하고, 실패하면 CPU 폴백으로 전환한다.
 */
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
