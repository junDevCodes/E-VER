import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface Point2D {
  x: number;
  y: number;
}

export interface CoverRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 비디오를 cover 방식으로 배치했을 때의 실제 표시 영역을 계산한다. */
export function computeCoverRect(
  viewportWidth: number,
  viewportHeight: number,
  sourceWidth: number,
  sourceHeight: number,
): CoverRect {
  if (
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    sourceWidth <= 0 ||
    sourceHeight <= 0
  ) {
    return {
      x: 0,
      y: 0,
      width: Math.max(0, viewportWidth),
      height: Math.max(0, viewportHeight),
    };
  }

  const viewportAspect = viewportWidth / viewportHeight;
  const sourceAspect = sourceWidth / sourceHeight;

  if (viewportAspect > sourceAspect) {
    const width = viewportWidth;
    const height = width / sourceAspect;

    return {
      x: 0,
      y: (viewportHeight - height) * 0.5,
      width,
      height,
    };
  }

  const height = viewportHeight;
  const width = height * sourceAspect;

  return {
    x: (viewportWidth - width) * 0.5,
    y: 0,
    width,
    height,
  };
}

/** 랜드마크를 cover 배치된 2D 화면 좌표로 변환한다. */
export function mapLandmarkToCoverPoint(
  landmark: Pick<NormalizedLandmark, 'x' | 'y'>,
  coverRect: CoverRect,
  mirrorX: boolean = false,
): Point2D {
  const normalizedX = mirrorX ? 1 - landmark.x : landmark.x;

  return {
    x: coverRect.x + normalizedX * coverRect.width,
    y: coverRect.y + landmark.y * coverRect.height,
  };
}
