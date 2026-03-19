import * as THREE from 'three';

export interface BoneDefinition {
  name: string;
  position: THREE.Vector3;
  parent: string | null;
}

interface VertexSample {
  x: number;
  y: number;
  z: number;
  normalizedHeight: number;
}

interface SliceBucket {
  xs: number[];
  zs: number[];
  yTotal: number;
}

interface SliceSummary {
  normalizedHeight: number;
  y: number;
  centerX: number;
  centerZ: number;
  leftEdgeX: number;
  rightEdgeX: number;
  width: number;
  depth: number;
  count: number;
}

const DEFAULT_SLICE_COUNT = 28;
const EDGE_SAMPLE_RATIO = 0.12;
const SIDE_POINT_MIN_VERTICES = 12;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function quantile(sortedValues: number[], ratio: number): number {
  if (sortedValues.length === 0) {
    return 0;
  }

  const safeRatio = clamp(ratio, 0, 1);
  const index = (sortedValues.length - 1) * safeRatio;
  const lowerIndex = Math.floor(index);
  const upperIndex = Math.ceil(index);

  if (lowerIndex === upperIndex) {
    return sortedValues[lowerIndex];
  }

  const blend = index - lowerIndex;
  return THREE.MathUtils.lerp(
    sortedValues[lowerIndex],
    sortedValues[upperIndex],
    blend,
  );
}

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function meanEdge(sortedValues: number[], side: 'min' | 'max'): number {
  if (sortedValues.length === 0) {
    return 0;
  }

  const count = Math.max(1, Math.floor(sortedValues.length * EDGE_SAMPLE_RATIO));
  const sample =
    side === 'min'
      ? sortedValues.slice(0, count)
      : sortedValues.slice(sortedValues.length - count);

  return mean(sample);
}

function collectVertexSamples(
  geometry: THREE.BufferGeometry,
  bottom: number,
  height: number,
): VertexSample[] {
  const attribute = geometry.getAttribute('position');
  const samples: VertexSample[] = [];

  if (!(attribute instanceof THREE.BufferAttribute)) {
    return samples;
  }

  const safeHeight = Math.max(height, 0.0001);
  for (let index = 0; index < attribute.count; index += 1) {
    const x = attribute.getX(index);
    const y = attribute.getY(index);
    const z = attribute.getZ(index);

    samples.push({
      x,
      y,
      z,
      normalizedHeight: clamp((y - bottom) / safeHeight, 0, 1),
    });
  }

  return samples;
}

function buildSliceSummaries(
  samples: VertexSample[],
  bottom: number,
  height: number,
  sliceCount: number = DEFAULT_SLICE_COUNT,
): SliceSummary[] {
  const buckets = Array.from({ length: sliceCount }, () => ({
    xs: [],
    zs: [],
    yTotal: 0,
  })) as SliceBucket[];

  samples.forEach((sample) => {
    const rawIndex = Math.round(sample.normalizedHeight * (sliceCount - 1));
    const bucket = buckets[clamp(rawIndex, 0, sliceCount - 1)];

    bucket.xs.push(sample.x);
    bucket.zs.push(sample.z);
    bucket.yTotal += sample.y;
  });

  return buckets
    .map((bucket) => {
      if (bucket.xs.length === 0) {
        return null;
      }

      const xs = [...bucket.xs].sort((left, right) => left - right);
      const zs = [...bucket.zs].sort((left, right) => left - right);
      const y = bucket.yTotal / bucket.xs.length;
      const leftEdgeX = meanEdge(xs, 'min');
      const rightEdgeX = meanEdge(xs, 'max');
      const minZ = quantile(zs, 0.1);
      const maxZ = quantile(zs, 0.9);

      return {
        normalizedHeight: clamp((y - bottom) / Math.max(height, 0.0001), 0, 1),
        y,
        centerX: quantile(xs, 0.5),
        centerZ: quantile(zs, 0.5),
        leftEdgeX,
        rightEdgeX,
        width: rightEdgeX - leftEdgeX,
        depth: maxZ - minZ,
        count: bucket.xs.length,
      } satisfies SliceSummary;
    })
    .filter((slice): slice is SliceSummary => slice !== null);
}

function pickClosestSlice(
  slices: SliceSummary[],
  targetHeight: number,
  minHeight: number,
  maxHeight: number,
): SliceSummary | null {
  const candidates = slices.filter(
    (slice) =>
      slice.normalizedHeight >= minHeight &&
      slice.normalizedHeight <= maxHeight,
  );

  if (candidates.length === 0) {
    return slices[0] ?? null;
  }

  return candidates.reduce((closest, current) => {
    const currentDistance = Math.abs(current.normalizedHeight - targetHeight);
    const closestDistance = Math.abs(closest.normalizedHeight - targetHeight);

    if (currentDistance !== closestDistance) {
      return currentDistance < closestDistance ? current : closest;
    }

    return current.count > closest.count ? current : closest;
  });
}

function pickWidestSlice(
  slices: SliceSummary[],
  minHeight: number,
  maxHeight: number,
): SliceSummary | null {
  const candidates = slices.filter(
    (slice) =>
      slice.normalizedHeight >= minHeight &&
      slice.normalizedHeight <= maxHeight,
  );

  if (candidates.length === 0) {
    return slices[0] ?? null;
  }

  return candidates.reduce((widest, current) =>
    current.width > widest.width ? current : widest,
  );
}

function computeTorsoHalfWidth(
  slices: SliceSummary[],
  fallbackHalfWidth: number,
): number {
  const candidates = slices
    .filter(
      (slice) =>
        slice.normalizedHeight >= 0.46 && slice.normalizedHeight <= 0.74,
    )
    .map((slice) => slice.width * 0.5)
    .sort((left, right) => left - right);

  if (candidates.length === 0) {
    return fallbackHalfWidth;
  }

  return clamp(
    quantile(candidates, 0.35),
    fallbackHalfWidth * 0.45,
    fallbackHalfWidth,
  );
}

function computeCentroid(samples: VertexSample[]): THREE.Vector3 | null {
  if (samples.length === 0) {
    return null;
  }

  const centroid = new THREE.Vector3();
  samples.forEach((sample) => {
    centroid.x += sample.x;
    centroid.y += sample.y;
    centroid.z += sample.z;
  });

  return centroid.multiplyScalar(1 / samples.length);
}

function collectSideSamples(
  samples: VertexSample[],
  side: 'Left' | 'Right',
  centerX: number,
  minHeight: number,
  maxHeight: number,
  minimumLateralDistance: number,
): VertexSample[] {
  const sideSign = side === 'Left' ? 1 : -1;

  return samples.filter((sample) => {
    const lateralDistance = sample.x - centerX;
    return (
      sample.normalizedHeight >= minHeight &&
      sample.normalizedHeight <= maxHeight &&
      lateralDistance * sideSign > minimumLateralDistance
    );
  });
}

function estimateSidePoint(
  samples: VertexSample[],
  side: 'Left' | 'Right',
  centerX: number,
  torsoHalfWidth: number,
  minHeight: number,
  maxHeight: number,
  fallbackPoint: THREE.Vector3,
): THREE.Vector3 {
  const sideSamples = collectSideSamples(
    samples,
    side,
    centerX,
    minHeight,
    maxHeight,
    torsoHalfWidth * 1.02,
  );
  const centroid = computeCentroid(sideSamples);

  if (!centroid || sideSamples.length < SIDE_POINT_MIN_VERTICES) {
    return fallbackPoint.clone();
  }

  return centroid;
}

function enforceOutwardOrder(
  side: 'Left' | 'Right',
  shoulder: THREE.Vector3,
  upperArm: THREE.Vector3,
  lowerArm: THREE.Vector3,
  hand: THREE.Vector3,
  minimumStep: number,
): void {
  if (side === 'Left') {
    upperArm.x = Math.max(upperArm.x, shoulder.x + minimumStep);
    lowerArm.x = Math.max(lowerArm.x, upperArm.x + minimumStep);
    hand.x = Math.max(hand.x, lowerArm.x + minimumStep);
    return;
  }

  upperArm.x = Math.min(upperArm.x, shoulder.x - minimumStep);
  lowerArm.x = Math.min(lowerArm.x, upperArm.x - minimumStep);
  hand.x = Math.min(hand.x, lowerArm.x - minimumStep);
}

function buildArmJointChain(
  samples: VertexSample[],
  side: 'Left' | 'Right',
  centerX: number,
  centerZ: number,
  torsoHalfWidth: number,
  size: THREE.Vector3,
  shoulderSlice: SliceSummary,
): {
  shoulder: THREE.Vector3;
  upperArm: THREE.Vector3;
  lowerArm: THREE.Vector3;
  hand: THREE.Vector3;
} {
  const sign = side === 'Left' ? 1 : -1;
  const shoulder = new THREE.Vector3(
    centerX + sign * torsoHalfWidth * 0.94,
    shoulderSlice.y,
    centerZ,
  );
  const shoulderHeight = shoulderSlice.normalizedHeight;
  const fallbackUpperArm = new THREE.Vector3(
    centerX + sign * Math.max(torsoHalfWidth * 1.28, size.x * 0.26),
    shoulder.y - size.y * 0.04,
    centerZ,
  );
  const fallbackLowerArm = new THREE.Vector3(
    centerX + sign * Math.max(torsoHalfWidth * 1.56, size.x * 0.38),
    shoulder.y - size.y * 0.12,
    centerZ,
  );
  const fallbackHand = new THREE.Vector3(
    centerX + sign * Math.max(torsoHalfWidth * 1.82, size.x * 0.48),
    shoulder.y - size.y * 0.18,
    centerZ,
  );

  const upperArm = estimateSidePoint(
    samples,
    side,
    centerX,
    torsoHalfWidth,
    clamp(shoulderHeight - 0.04, 0, 1),
    clamp(shoulderHeight + 0.04, 0, 1),
    fallbackUpperArm,
  );
  const lowerArm = estimateSidePoint(
    samples,
    side,
    centerX,
    torsoHalfWidth,
    clamp(shoulderHeight - 0.22, 0, 1),
    clamp(shoulderHeight - 0.06, 0, 1),
    fallbackLowerArm,
  );
  const hand = estimateSidePoint(
    samples,
    side,
    centerX,
    torsoHalfWidth,
    clamp(shoulderHeight - 0.34, 0, 1),
    clamp(shoulderHeight - 0.14, 0, 1),
    fallbackHand,
  );

  enforceOutwardOrder(side, shoulder, upperArm, lowerArm, hand, size.x * 0.04);

  upperArm.y = Math.min(upperArm.y, shoulder.y - size.y * 0.02);
  lowerArm.y = Math.min(lowerArm.y, upperArm.y - size.y * 0.03);
  hand.y = Math.min(hand.y, lowerArm.y - size.y * 0.02);

  return { shoulder, upperArm, lowerArm, hand };
}

function buildLegJointChain(
  samples: VertexSample[],
  side: 'Left' | 'Right',
  centerX: number,
  centerZ: number,
  hips: THREE.Vector3,
  size: THREE.Vector3,
): {
  upperLeg: THREE.Vector3;
  lowerLeg: THREE.Vector3;
  foot: THREE.Vector3;
} {
  const sign = side === 'Left' ? 1 : -1;
  const baseX = centerX + sign * Math.max(size.x * 0.12, Math.abs(hips.x - centerX) * 0.48);
  const fallbackUpperLeg = new THREE.Vector3(
    baseX,
    hips.y - size.y * 0.22,
    centerZ,
  );
  const fallbackLowerLeg = new THREE.Vector3(
    baseX,
    hips.y - size.y * 0.42,
    centerZ,
  );
  const fallbackFoot = new THREE.Vector3(
    baseX,
    hips.y - size.y * 0.52,
    centerZ + size.z * 0.18,
  );

  const upperLeg = estimateSidePoint(
    samples,
    side,
    centerX,
    size.x * 0.08,
    0.16,
    0.38,
    fallbackUpperLeg,
  );
  const lowerLeg = estimateSidePoint(
    samples,
    side,
    centerX,
    size.x * 0.06,
    0.04,
    0.2,
    fallbackLowerLeg,
  );
  const foot = estimateSidePoint(
    samples,
    side,
    centerX,
    size.x * 0.04,
    0,
    0.08,
    fallbackFoot,
  );

  upperLeg.y = Math.min(upperLeg.y, hips.y - size.y * 0.04);
  lowerLeg.y = Math.min(lowerLeg.y, upperLeg.y - size.y * 0.06);
  foot.y = Math.min(foot.y, lowerLeg.y - size.y * 0.03);

  if (side === 'Left') {
    upperLeg.x = Math.max(upperLeg.x, centerX + size.x * 0.04);
    lowerLeg.x = Math.max(lowerLeg.x, centerX + size.x * 0.04);
    foot.x = Math.max(foot.x, centerX + size.x * 0.04);
  } else {
    upperLeg.x = Math.min(upperLeg.x, centerX - size.x * 0.04);
    lowerLeg.x = Math.min(lowerLeg.x, centerX - size.x * 0.04);
    foot.x = Math.min(foot.x, centerX - size.x * 0.04);
  }

  return { upperLeg, lowerLeg, foot };
}

export function buildGarmentBoneDefinitions(
  geometry: THREE.BufferGeometry,
): BoneDefinition[] {
  geometry.computeBoundingBox();
  const boundingBox = geometry.boundingBox;

  if (!boundingBox) {
    throw new Error('의류 메쉬 바운딩박스를 계산할 수 없습니다.');
  }

  const size = boundingBox.getSize(new THREE.Vector3());
  const center = boundingBox.getCenter(new THREE.Vector3());
  const bottom = boundingBox.min.y;
  const safeHeight = Math.max(size.y, 0.0001);
  const samples = collectVertexSamples(geometry, bottom, safeHeight);
  const slices = buildSliceSummaries(samples, bottom, safeHeight);

  const shoulderSlice =
    pickWidestSlice(slices, 0.6, 0.88) ??
    pickClosestSlice(slices, 0.74, 0.5, 0.9);
  const chestSlice =
    pickClosestSlice(slices, 0.66, 0.52, 0.78) ??
    shoulderSlice;
  const hipSlice =
    pickClosestSlice(slices, 0.42, 0.28, 0.56) ??
    chestSlice;
  const neckSlice =
    pickClosestSlice(
      slices,
      Math.min((shoulderSlice?.normalizedHeight ?? 0.74) + 0.12, 0.92),
      0.76,
      0.98,
    ) ??
    shoulderSlice;
  const hemSlice =
    pickClosestSlice(slices, 0.06, 0, 0.16) ??
    hipSlice;

  if (!shoulderSlice || !chestSlice || !hipSlice || !neckSlice || !hemSlice) {
    throw new Error('의류 형상에서 본 포인트를 추정할 수 없습니다.');
  }

  const torsoHalfWidth = computeTorsoHalfWidth(
    slices,
    Math.max(chestSlice.width * 0.5, size.x * 0.16),
  );
  const hips = new THREE.Vector3(hipSlice.centerX, hipSlice.y, hipSlice.centerZ);
  const spine = new THREE.Vector3(
    THREE.MathUtils.lerp(hipSlice.centerX, chestSlice.centerX, 0.45),
    THREE.MathUtils.lerp(hipSlice.y, chestSlice.y, 0.55),
    THREE.MathUtils.lerp(hipSlice.centerZ, chestSlice.centerZ, 0.55),
  );
  const chest = new THREE.Vector3(chestSlice.centerX, chestSlice.y, chestSlice.centerZ);
  const neck = new THREE.Vector3(neckSlice.centerX, neckSlice.y, neckSlice.centerZ);
  const head = new THREE.Vector3(center.x, bottom + safeHeight, neckSlice.centerZ);

  const leftArm = buildArmJointChain(
    samples,
    'Left',
    chest.x,
    chest.z,
    torsoHalfWidth,
    size,
    shoulderSlice,
  );
  const rightArm = buildArmJointChain(
    samples,
    'Right',
    chest.x,
    chest.z,
    torsoHalfWidth,
    size,
    shoulderSlice,
  );
  const leftLeg = buildLegJointChain(
    samples,
    'Left',
    hips.x,
    hemSlice.centerZ,
    hips,
    size,
  );
  const rightLeg = buildLegJointChain(
    samples,
    'Right',
    hips.x,
    hemSlice.centerZ,
    hips,
    size,
  );

  return [
    { name: 'Root', position: new THREE.Vector3(center.x, bottom, center.z), parent: null },
    { name: 'Hips', position: hips, parent: 'Root' },
    { name: 'Spine', position: spine, parent: 'Hips' },
    { name: 'Chest', position: chest, parent: 'Spine' },
    { name: 'Neck', position: neck, parent: 'Chest' },
    { name: 'Head', position: head, parent: 'Neck' },
    { name: 'LeftShoulder', position: leftArm.shoulder, parent: 'Chest' },
    { name: 'LeftUpperArm', position: leftArm.upperArm, parent: 'LeftShoulder' },
    { name: 'LeftLowerArm', position: leftArm.lowerArm, parent: 'LeftUpperArm' },
    { name: 'LeftHand', position: leftArm.hand, parent: 'LeftLowerArm' },
    { name: 'RightShoulder', position: rightArm.shoulder, parent: 'Chest' },
    { name: 'RightUpperArm', position: rightArm.upperArm, parent: 'RightShoulder' },
    { name: 'RightLowerArm', position: rightArm.lowerArm, parent: 'RightUpperArm' },
    { name: 'RightHand', position: rightArm.hand, parent: 'RightLowerArm' },
    { name: 'LeftUpperLeg', position: leftLeg.upperLeg, parent: 'Hips' },
    { name: 'LeftLowerLeg', position: leftLeg.lowerLeg, parent: 'LeftUpperLeg' },
    { name: 'LeftFoot', position: leftLeg.foot, parent: 'LeftLowerLeg' },
    { name: 'RightUpperLeg', position: rightLeg.upperLeg, parent: 'Hips' },
    { name: 'RightLowerLeg', position: rightLeg.lowerLeg, parent: 'RightUpperLeg' },
    { name: 'RightFoot', position: rightLeg.foot, parent: 'RightLowerLeg' },
  ];
}
