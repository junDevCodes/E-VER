export interface VisibleNormalizedRegion {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface CoverRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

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
    const visibleFraction = sourceAspect / viewportAspect;
    const offset = (1 - visibleFraction) / 2;
    return { xMin: 0, xMax: 1, yMin: offset, yMax: 1 - offset };
  }

  const visibleFraction = viewportAspect / sourceAspect;
  const offset = (1 - visibleFraction) / 2;
  return { xMin: offset, xMax: 1 - offset, yMin: 0, yMax: 1 };
}
