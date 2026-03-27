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

/** cover 배치 시 뷰포트에서 실제로 보이는 비디오 영역 (정규화 좌표 0-1). */
export interface VisibleNormalizedRegion {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/**
 * cover 방식으로 배치된 비디오에서 뷰포트에 실제로 보이는 영역을
 * 비디오 정규화 좌표(0-1)로 반환한다.
 *
 * 뷰포트가 비디오보다 좁으면 좌우가 잘리고,
 * 뷰포트가 비디오보다 넓으면 위아래가 잘린다.
 */
export function computeVisibleNormalizedRegion(
  viewportWidth: number,
  viewportHeight: number,
  sourceWidth: number,
  sourceHeight: number,
): VisibleNormalizedRegion {
  if (
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    sourceWidth <= 0 ||
    sourceHeight <= 0
  ) {
    return { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
  }

  const viewportAspect = viewportWidth / viewportHeight;
  const sourceAspect = sourceWidth / sourceHeight;

  if (viewportAspect > sourceAspect) {
    // 뷰포트가 비디오보다 넓음 → 위아래가 잘림
    const visibleFraction = sourceAspect / viewportAspect;
    const offset = (1 - visibleFraction) / 2;
    return { xMin: 0, xMax: 1, yMin: offset, yMax: 1 - offset };
  }

  // 뷰포트가 비디오보다 좁음 → 좌우가 잘림
  const visibleFraction = viewportAspect / sourceAspect;
  const offset = (1 - visibleFraction) / 2;
  return { xMin: offset, xMax: 1 - offset, yMin: 0, yMax: 1 };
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
