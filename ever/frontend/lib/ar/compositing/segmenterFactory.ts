import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

import { WASM_FILES_URL } from '@/lib/ar/pose/landmarkerFactory';

export const IMAGE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

/** MediaPipe ImageSegmenter를 생성한다. */
export async function createImageSegmenter(): Promise<ImageSegmenter> {
  const vision = await FilesetResolver.forVisionTasks(WASM_FILES_URL);

  const sharedOptions = {
    baseOptions: {
      modelAssetPath: IMAGE_SEGMENTER_MODEL_URL,
    },
    runningMode: 'VIDEO' as const,
    outputCategoryMask: true,
    outputConfidenceMasks: false,
  };

  try {
    return await ImageSegmenter.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: {
        ...sharedOptions.baseOptions,
        delegate: 'GPU',
      },
    });
  } catch {
    return ImageSegmenter.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: {
        ...sharedOptions.baseOptions,
        delegate: 'CPU',
      },
    });
  }
}
