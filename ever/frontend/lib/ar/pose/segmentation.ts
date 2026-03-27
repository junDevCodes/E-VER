/**
 * 세그먼테이션 마스크 처리 모듈.
 * MediaPipe 세그먼테이션 결과를 검증하고, 실루엣 너비를 프레임 크기에 맞게 스케일링한다.
 */
import type { SilhouetteWidths } from "@/types/ar-measurement";

/** 세그먼테이션 마스크 인터페이스. MediaPipe 마스크 객체의 필수 필드만 추출한다. */
export interface SegmentationMaskLike {
  width: number;
  height: number;
  getAsFloat32Array: () => Float32Array;
}

interface ClosableSegmentationMask {
  close: () => void;
}

/** 알 수 없는 객체가 유효한 세그먼테이션 마스크인지 검증하고 타입을 좁힌다. */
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

/** MediaPipe 세그먼테이션 마스크 배열을 안전하게 해제한다. */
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

/** 마스크 좌표계의 실루엣 너비를 프레임 좌표계로 스케일링한다. */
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
