import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import { WASM_FILES_URL } from '@ssafy-mhk/e-ver';

export const IMAGE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

function createVisionTaskCanvas(): HTMLCanvasElement | OffscreenCanvas | undefined {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(1, 1);
  }

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    return canvas;
  }

  return undefined;
}

/** MediaPipe ImageSegmenter를 생성한다. */
export async function createImageSegmenter(): Promise<ImageSegmenter> {
  const vision = await FilesetResolver.forVisionTasks(WASM_FILES_URL);

  const sharedOptions = {
    baseOptions: {
      modelAssetPath: IMAGE_SEGMENTER_MODEL_URL,
    },
    runningMode: 'VIDEO' as const,
    canvas: createVisionTaskCanvas(),
    outputCategoryMask: true,
    outputConfidenceMasks: false,
  };

  return ImageSegmenter.createFromOptions(vision, {
    ...sharedOptions,
    baseOptions: {
      ...sharedOptions.baseOptions,
      delegate: 'GPU',
    },
  });
}
