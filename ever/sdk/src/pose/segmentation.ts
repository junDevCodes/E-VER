import type { SilhouetteWidths } from "../types/measurement";

export interface SegmentationMaskLike {
  width: number;
  height: number;
  getAsFloat32Array: () => Float32Array;
}

interface ClosableSegmentationMask {
  close: () => void;
}

export function getSegmentationMaskData(mask: unknown): SegmentationMaskLike | null {
  if (!mask || typeof mask !== "object") {
    return null;
  }

  const candidate = mask as Partial<SegmentationMaskLike>;
  if (
    typeof candidate.width !== "number" ||
    typeof candidate.height !== "number" ||
    typeof candidate.getAsFloat32Array !== "function"
  ) {
    return null;
  }

  return candidate as SegmentationMaskLike;
}

export function closeSegmentationMasks(masks: readonly unknown[] | undefined): void {
  if (!masks) {
    return;
  }

  for (const mask of masks) {
    if (
      mask &&
      typeof mask === "object" &&
      "close" in mask &&
      typeof (mask as ClosableSegmentationMask).close === "function"
    ) {
      (mask as ClosableSegmentationMask).close();
    }
  }
}

export function scaleSilhouetteWidths(
  silhouetteWidths: SilhouetteWidths,
  frameWidth: number,
  maskWidth: number,
): SilhouetteWidths {
  const scaleX = frameWidth / maskWidth;

  return {
    shoulderWidthPx: silhouetteWidths.shoulderWidthPx * scaleX,
    chestWidthPx: silhouetteWidths.chestWidthPx * scaleX,
    waistWidthPx: silhouetteWidths.waistWidthPx * scaleX,
    hipWidthPx: silhouetteWidths.hipWidthPx * scaleX,
  };
}
