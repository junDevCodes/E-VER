import type { VisibleNormalizedRegion } from "../compositing/videoCover";
import type { PoseLandmarkLike } from "../types/pose";

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PoseCandidate {
  poseIndex: number;
  personId: string;
  landmarks: PoseLandmarkLike[];
  worldLandmarks: PoseLandmarkLike[] | null;
  bounds: NormalizedRect;
  expandedBounds: NormalizedRect;
  meanVisibility: number;
  area: number;
}

export interface LockedPoseCandidate {
  poseIndex: number;
  personId: string;
  bounds: NormalizedRect;
  expandedBounds: NormalizedRect;
}

interface SelectLockedPoseCandidateOptions {
  previousCandidate: LockedPoseCandidate | null;
  allowRelock?: boolean;
  minIouToKeep?: number;
}

const DEFAULT_BOUNDS_EXPAND_RATIO = 0.12;
const DEFAULT_VISIBLE_LANDMARK_THRESHOLD = 0.35;
const DEFAULT_MIN_IOU_TO_KEEP = 0.05;
const PRIMARY_BOUNDS_INDICES = [0, 7, 8, 11, 12, 23, 24] as const;
const TORSO_CENTER_INDICES = [11, 12, 23, 24];
const MIN_TORSO_LANDMARKS_FOR_CHECK = 2;
const TORSO_VISIBILITY_THRESHOLD = 0.3;

function collectBoundsFromIndices(
  landmarks: PoseLandmarkLike[],
  indices: readonly number[] | null,
): NormalizedRect | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let visibleCount = 0;

  const targetIndices =
    indices ?? landmarks.map((_, index) => index);

  targetIndices.forEach((index) => {
    const landmark = landmarks[index];
    if (
      !landmark ||
      typeof landmark.x !== "number" ||
      typeof landmark.y !== "number" ||
      (landmark.visibility ?? 0) < DEFAULT_VISIBLE_LANDMARK_THRESHOLD
    ) {
      return;
    }

    minX = Math.min(minX, landmark.x);
    minY = Math.min(minY, landmark.y);
    maxX = Math.max(maxX, landmark.x);
    maxY = Math.max(maxY, landmark.y);
    visibleCount += 1;
  });

  if (
    visibleCount < 4 ||
    !Number.isFinite(minX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(maxY)
  ) {
    return null;
  }

  return clampNormalizedRect({
    x: minX,
    y: minY,
    w: Math.max(0.01, maxX - minX),
    h: Math.max(0.01, maxY - minY),
  });
}

export function clampNormalizedRect(rect: NormalizedRect | null): NormalizedRect | null {
  if (!rect) {
    return null;
  }

  const x = Math.max(0, Math.min(1, rect.x));
  const y = Math.max(0, Math.min(1, rect.y));
  const w = Math.max(0.01, Math.min(1 - x, rect.w));
  const h = Math.max(0.01, Math.min(1 - y, rect.h));

  return { x, y, w, h };
}

export function computeLandmarkBoundsNormalized(
  landmarks: PoseLandmarkLike[],
): NormalizedRect | null {
  if (!Array.isArray(landmarks) || landmarks.length === 0) {
    return null;
  }

  return (
    collectBoundsFromIndices(landmarks, PRIMARY_BOUNDS_INDICES) ??
    collectBoundsFromIndices(landmarks, null)
  );
}

export function expandNormalizedRect(
  rect: NormalizedRect | null,
  expandRatio: number = DEFAULT_BOUNDS_EXPAND_RATIO,
): NormalizedRect | null {
  if (!rect) {
    return null;
  }

  const growW = rect.w * expandRatio;
  const growH = rect.h * expandRatio;

  return clampNormalizedRect({
    x: rect.x - growW / 2,
    y: rect.y - growH / 2,
    w: rect.w + growW,
    h: rect.h + growH,
  });
}

export function calcRectIoU(a: NormalizedRect | null, b: NormalizedRect | null): number {
  if (!a || !b) {
    return 0;
  }

  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;

  if (interArea <= 0) {
    return 0;
  }

  const unionArea = a.w * a.h + b.w * b.h - interArea;
  if (unionArea <= 0) {
    return 0;
  }

  return interArea / unionArea;
}

function computeMeanVisibility(landmarks: PoseLandmarkLike[]): number {
  if (landmarks.length === 0) {
    return 0;
  }

  return (
    landmarks.reduce((sum, landmark) => sum + (landmark.visibility ?? 0), 0) / landmarks.length
  );
}

export function createPoseCandidates(
  landmarkSets: PoseLandmarkLike[][],
  worldLandmarkSets: PoseLandmarkLike[][] = [],
): PoseCandidate[] {
  return landmarkSets.flatMap((landmarks, poseIndex) => {
    const bounds = computeLandmarkBoundsNormalized(landmarks);
    const expandedBounds = expandNormalizedRect(bounds);

    if (!bounds || !expandedBounds) {
      return [];
    }

    return [{
      poseIndex,
      personId: `pose-${poseIndex}`,
      landmarks,
      worldLandmarks: worldLandmarkSets[poseIndex] ?? null,
      bounds,
      expandedBounds,
      meanVisibility: computeMeanVisibility(landmarks),
      area: expandedBounds.w * expandedBounds.h,
    }];
  });
}

function scoreCandidateAgainstPrevious(
  candidate: PoseCandidate,
  previousCandidate: LockedPoseCandidate,
): { iou: number; score: number } {
  const iou = calcRectIoU(candidate.expandedBounds, previousCandidate.expandedBounds);
  const score = iou * 0.75 + candidate.area * 0.25;
  return { iou, score };
}

export function selectLockedPoseCandidate(
  candidates: PoseCandidate[],
  {
    previousCandidate,
    allowRelock = false,
    minIouToKeep = DEFAULT_MIN_IOU_TO_KEEP,
  }: SelectLockedPoseCandidateOptions,
): PoseCandidate | null {
  if (candidates.length === 0) {
    return null;
  }

  const sortedByPriority = [...candidates].sort(
    (left, right) => right.area * right.meanVisibility - left.area * left.meanVisibility,
  );

  if (!previousCandidate) {
    return sortedByPriority[0];
  }

  let bestCandidate: PoseCandidate | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestIou = 0;

  candidates.forEach((candidate) => {
    const { iou, score } = scoreCandidateAgainstPrevious(candidate, previousCandidate);

    if (score > bestScore) {
      bestCandidate = candidate;
      bestScore = score;
      bestIou = iou;
    }
  });

  if (bestCandidate && bestIou >= minIouToKeep) {
    return bestCandidate;
  }

  return allowRelock ? sortedByPriority[0] : null;
}

export function isCandidateInVisibleRegion(
  candidate: PoseCandidate,
  visibleRegion: VisibleNormalizedRegion | null,
): boolean {
  if (!visibleRegion) {
    return true;
  }

  let sumX = 0;
  let sumY = 0;
  let count = 0;

  for (const idx of TORSO_CENTER_INDICES) {
    const landmark = candidate.landmarks[idx];
    if (landmark && (landmark.visibility ?? 0) > TORSO_VISIBILITY_THRESHOLD) {
      sumX += landmark.x;
      sumY += landmark.y;
      count += 1;
    }
  }

  if (count < MIN_TORSO_LANDMARKS_FOR_CHECK) {
    return true;
  }

  const centerX = sumX / count;
  const centerY = sumY / count;

  return (
    centerX >= visibleRegion.xMin &&
    centerX <= visibleRegion.xMax &&
    centerY >= visibleRegion.yMin &&
    centerY <= visibleRegion.yMax
  );
}

export function filterCandidatesByVisibleRegion(
  candidates: PoseCandidate[],
  visibleRegion: VisibleNormalizedRegion | null,
): PoseCandidate[] {
  if (!visibleRegion) {
    return candidates;
  }

  return candidates.filter((candidate) =>
    isCandidateInVisibleRegion(candidate, visibleRegion),
  );
}

export function toLockedPoseCandidate(
  candidate: PoseCandidate | null,
): LockedPoseCandidate | null {
  if (!candidate) {
    return null;
  }

  return {
    poseIndex: candidate.poseIndex,
    personId: candidate.personId,
    bounds: candidate.bounds,
    expandedBounds: candidate.expandedBounds,
  };
}
