import * as THREE from "three";
import { BONE_MAPPING } from "../pose/boneMapping";

export type StandardHumanoidBoneName = keyof typeof BONE_MAPPING;

const NUMBERED_BONE_NAME_PATTERN = /^bone_\d+$/;
const HUMANOID_AXIS_EPSILON = 0.0001;
const MIN_NUMBERED_BONE_COUNT = 12;
const PRIMARY_CHAIN_MAX_DEPTH = 8;

function getSkeletonChildBones(
  bone: THREE.Bone,
  boneSet: Set<THREE.Bone>,
): THREE.Bone[] {
  return bone.children.filter(
    (child): child is THREE.Bone =>
      child instanceof THREE.Bone && boneSet.has(child),
  );
}

function getBoneWorldPositionFromCache(
  bone: THREE.Bone,
  cache: Map<THREE.Bone, THREE.Vector3>,
): THREE.Vector3 {
  const cached = cache.get(bone);
  if (cached) {
    return cached;
  }

  const position = new THREE.Vector3();
  bone.getWorldPosition(position);
  cache.set(bone, position);
  return position;
}

function countSkeletonDescendants(
  bone: THREE.Bone,
  boneSet: Set<THREE.Bone>,
  memo: Map<THREE.Bone, number>,
): number {
  const cached = memo.get(bone);
  if (cached !== undefined) {
    return cached;
  }

  const count = getSkeletonChildBones(bone, boneSet).reduce(
    (sum, child) => sum + 1 + countSkeletonDescendants(child, boneSet, memo),
    0,
  );
  memo.set(bone, count);
  return count;
}

function assignBoneAlias(
  aliases: Map<THREE.Bone, StandardHumanoidBoneName>,
  bone: THREE.Bone | null,
  alias: StandardHumanoidBoneName,
): void {
  if (!bone || aliases.has(bone)) {
    return;
  }

  aliases.set(bone, alias);
}

function pickHipsChildByDirection(
  hipsBone: THREE.Bone,
  direction: "up" | "positiveX" | "negativeX",
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone | null {
  const hipsPosition = getBoneWorldPositionFromCache(hipsBone, positionCache);
  let bestChild: THREE.Bone | null = null;
  let bestScore = -Infinity;

  getSkeletonChildBones(hipsBone, boneSet).forEach((child) => {
    const childPosition = getBoneWorldPositionFromCache(child, positionCache);
    const delta = childPosition.clone().sub(hipsPosition);
    const descendants = countSkeletonDescendants(child, boneSet, descendantCounts);
    let score = descendants * 0.4;

    if (direction === "up") {
      score += delta.y * 6 - Math.abs(delta.x) * 1.5 - Math.abs(delta.z) * 0.8;
    } else if (direction === "positiveX") {
      score += delta.x * 5 - Math.max(delta.y, 0) * 0.5 - Math.abs(delta.z) * 0.5;
    } else {
      score += -delta.x * 5 - Math.max(delta.y, 0) * 0.5 - Math.abs(delta.z) * 0.5;
    }

    if (score <= bestScore) {
      return;
    }

    bestChild = child;
    bestScore = score;
  });

  return bestChild;
}

function resolveHipsCandidate(
  skeleton: THREE.Skeleton,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone | null {
  let bestBone: THREE.Bone | null = null;
  let bestScore = -Infinity;

  skeleton.bones.forEach((bone) => {
    const bonePosition = getBoneWorldPositionFromCache(bone, positionCache);
    const childBones = getSkeletonChildBones(bone, boneSet);
    if (childBones.length < 2) {
      return;
    }

    let upChildren = 0;
    let leftChildren = 0;
    let rightChildren = 0;
    let downChildren = 0;

    childBones.forEach((child) => {
      const childPosition = getBoneWorldPositionFromCache(child, positionCache);
      const delta = childPosition.clone().sub(bonePosition);
      if (delta.y > HUMANOID_AXIS_EPSILON) {
        upChildren += 1;
      }
      if (delta.y < -HUMANOID_AXIS_EPSILON) {
        downChildren += 1;
      }
      if (delta.x > HUMANOID_AXIS_EPSILON) {
        rightChildren += 1;
      }
      if (delta.x < -HUMANOID_AXIS_EPSILON) {
        leftChildren += 1;
      }
    });

    const rootBonus =
      bone.parent instanceof THREE.Bone && boneSet.has(bone.parent) ? 0 : 2.5;
    const score =
      (upChildren > 0 ? 6 : 0) +
      (downChildren >= 2 ? 6 : 0) +
      (leftChildren > 0 ? 2 : 0) +
      (rightChildren > 0 ? 2 : 0) +
      childBones.length * 0.6 +
      countSkeletonDescendants(bone, boneSet, descendantCounts) * 0.12 +
      rootBonus;

    if (score <= bestScore) {
      return;
    }

    bestBone = bone;
    bestScore = score;
  });

  return bestBone;
}

function extractTorsoChain(
  torsoRoot: THREE.Bone | null,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
): THREE.Bone[] {
  if (!torsoRoot) {
    return [];
  }

  const chain: THREE.Bone[] = [torsoRoot];

  while (chain.length < PRIMARY_CHAIN_MAX_DEPTH) {
    const currentBone = chain[chain.length - 1];
    const childBones = getSkeletonChildBones(currentBone, boneSet);
    if (childBones.length !== 1) {
      break;
    }

    const nextBone = childBones[0];
    const currentPosition = getBoneWorldPositionFromCache(currentBone, positionCache);
    const nextPosition = getBoneWorldPositionFromCache(nextBone, positionCache);
    if (nextPosition.y <= currentPosition.y + HUMANOID_AXIS_EPSILON) {
      break;
    }

    chain.push(nextBone);
  }

  return chain;
}

function resolveCenteredUpwardChild(
  parentBone: THREE.Bone | null,
  excludedBones: Set<THREE.Bone>,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
): THREE.Bone | null {
  if (!parentBone) {
    return null;
  }

  const parentPosition = getBoneWorldPositionFromCache(parentBone, positionCache);
  let bestChild: THREE.Bone | null = null;
  let bestScore = -Infinity;

  getSkeletonChildBones(parentBone, boneSet).forEach((child) => {
    if (excludedBones.has(child)) {
      return;
    }

    const childPosition = getBoneWorldPositionFromCache(child, positionCache);
    const delta = childPosition.clone().sub(parentPosition);
    const score =
      delta.y * 3 -
      Math.abs(delta.x) * 12 -
      Math.abs(delta.z) * 4;

    if (score <= bestScore) {
      return;
    }

    bestChild = child;
    bestScore = score;
  });

  return bestChild;
}

function resolveArmStart(
  chestBone: THREE.Bone | null,
  side: "Left" | "Right",
  excludedBones: Set<THREE.Bone>,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone | null {
  if (!chestBone) {
    return null;
  }

  const chestPosition = getBoneWorldPositionFromCache(chestBone, positionCache);
  let bestChild: THREE.Bone | null = null;
  let bestScore = -Infinity;
  const directionSign = side === "Left" ? 1 : -1;

  getSkeletonChildBones(chestBone, boneSet).forEach((child) => {
    if (excludedBones.has(child)) {
      return;
    }

    const childPosition = getBoneWorldPositionFromCache(child, positionCache);
    const delta = childPosition.clone().sub(chestPosition);
    const descendants = countSkeletonDescendants(child, boneSet, descendantCounts);
    const score =
      delta.x * directionSign * 6 +
      Math.max(delta.y, 0) * 1.5 -
      Math.abs(delta.z) * 0.8 +
      descendants * 0.25;

    if (score <= bestScore) {
      return;
    }

    bestChild = child;
    bestScore = score;
  });

  return bestChild;
}

function choosePrimaryChainChild(
  bone: THREE.Bone,
  direction: "positiveX" | "negativeX" | "up" | "down",
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone | null {
  const childBones = getSkeletonChildBones(bone, boneSet);
  if (childBones.length === 0 || childBones.length >= 3) {
    return null;
  }

  const bonePosition = getBoneWorldPositionFromCache(bone, positionCache);
  let bestChild: THREE.Bone | null = null;
  let bestScore = -Infinity;

  childBones.forEach((child) => {
    const childPosition = getBoneWorldPositionFromCache(child, positionCache);
    const delta = childPosition.clone().sub(bonePosition);
    const descendants = countSkeletonDescendants(child, boneSet, descendantCounts);
    let score = descendants * 12;

    if (direction === "positiveX") {
      score += delta.x * 5 - Math.abs(delta.y) * 0.8 - Math.abs(delta.z) * 0.8;
    } else if (direction === "negativeX") {
      score += -delta.x * 5 - Math.abs(delta.y) * 0.8 - Math.abs(delta.z) * 0.8;
    } else if (direction === "up") {
      score += delta.y * 6 - Math.abs(delta.x) * 1.2 - Math.abs(delta.z) * 0.8;
    } else {
      score += -delta.y * 6 + Math.abs(delta.x) * 0.8 - Math.abs(delta.z) * 0.8;
    }

    if (score <= bestScore) {
      return;
    }

    bestChild = child;
    bestScore = score;
  });

  return bestChild;
}

function extractPrimaryChain(
  startBone: THREE.Bone | null,
  direction: "positiveX" | "negativeX" | "up" | "down",
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone[] {
  if (!startBone) {
    return [];
  }

  const chain: THREE.Bone[] = [startBone];
  const visited = new Set(chain);

  while (chain.length < PRIMARY_CHAIN_MAX_DEPTH) {
    const currentBone = chain[chain.length - 1];
    const nextBone = choosePrimaryChainChild(
      currentBone,
      direction,
      boneSet,
      positionCache,
      descendantCounts,
    );

    if (!nextBone || visited.has(nextBone)) {
      break;
    }

    chain.push(nextBone);
    visited.add(nextBone);
  }

  return chain;
}

function resolveLegStart(
  hipsBone: THREE.Bone | null,
  side: "Left" | "Right",
  excludedBones: Set<THREE.Bone>,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone | null {
  if (!hipsBone) {
    return null;
  }

  const hipsPosition = getBoneWorldPositionFromCache(hipsBone, positionCache);
  let bestChild: THREE.Bone | null = null;
  let bestScore = -Infinity;
  const directionSign = side === "Left" ? 1 : -1;

  getSkeletonChildBones(hipsBone, boneSet).forEach((child) => {
    if (excludedBones.has(child)) {
      return;
    }

    const childPosition = getBoneWorldPositionFromCache(child, positionCache);
    const delta = childPosition.clone().sub(hipsPosition);
    const descendants = countSkeletonDescendants(child, boneSet, descendantCounts);
    const score =
      -delta.y * 6 +
      delta.x * directionSign * 4 -
      Math.abs(delta.z) * 0.6 +
      descendants * 0.2;

    if (score <= bestScore) {
      return;
    }

    bestChild = child;
    bestScore = score;
  });

  return bestChild;
}

function assignArmChainAliases(
  aliases: Map<THREE.Bone, StandardHumanoidBoneName>,
  chain: THREE.Bone[],
  side: "Left" | "Right",
): void {
  if (chain.length === 0) {
    return;
  }

  const shoulderAlias = `${side}Shoulder` as StandardHumanoidBoneName;
  const upperArmAlias = `${side}UpperArm` as StandardHumanoidBoneName;
  const lowerArmAlias = `${side}LowerArm` as StandardHumanoidBoneName;
  const handAlias = `${side}Hand` as StandardHumanoidBoneName;

  if (chain.length >= 4) {
    assignBoneAlias(aliases, chain[0], shoulderAlias);
    assignBoneAlias(aliases, chain[1], upperArmAlias);
    assignBoneAlias(aliases, chain[2], lowerArmAlias);
    assignBoneAlias(aliases, chain[3], handAlias);
    return;
  }

  if (chain.length === 3) {
    assignBoneAlias(aliases, chain[0], upperArmAlias);
    assignBoneAlias(aliases, chain[1], lowerArmAlias);
    assignBoneAlias(aliases, chain[2], handAlias);
    return;
  }

  if (chain.length === 2) {
    assignBoneAlias(aliases, chain[0], upperArmAlias);
    assignBoneAlias(aliases, chain[1], lowerArmAlias);
    return;
  }

  assignBoneAlias(aliases, chain[0], upperArmAlias);
}

function assignLegChainAliases(
  aliases: Map<THREE.Bone, StandardHumanoidBoneName>,
  chain: THREE.Bone[],
  side: "Left" | "Right",
): void {
  if (chain.length === 0) {
    return;
  }

  assignBoneAlias(aliases, chain[0], `${side}UpperLeg` as StandardHumanoidBoneName);
  if (chain.length >= 2) {
    assignBoneAlias(aliases, chain[1], `${side}LowerLeg` as StandardHumanoidBoneName);
  }
  if (chain.length >= 3) {
    assignBoneAlias(aliases, chain[2], `${side}Foot` as StandardHumanoidBoneName);
  }
}

/** 번호 본(bone_0, bone_1 등) 패턴의 스켈레톤인지 판별 */
export function isLikelyNumberedHumanoidSkeleton(
  skeleton: THREE.Skeleton,
): boolean {
  const numberedBoneCount = skeleton.bones.reduce((count, bone) => {
    return NUMBERED_BONE_NAME_PATTERN.test(bone.name) ? count + 1 : count;
  }, 0);

  return (
    numberedBoneCount >= MIN_NUMBERED_BONE_COUNT &&
    numberedBoneCount / Math.max(skeleton.bones.length, 1) >= 0.6
  );
}

/**
 * 번호 본 스켈레톤에서 위치 기반 휴리스틱으로 표준 휴머노이드 본 별칭을 추론한다.
 *
 * 하드코딩된 인덱스 매핑 없이 본의 월드 좌표와 계층 구조만으로
 * Hips, Spine, Chest, 팔·다리 체인 등을 자동 식별한다.
 */
export function inferNumberedHumanoidBoneAliases(
  skeleton: THREE.Skeleton,
): Map<THREE.Bone, StandardHumanoidBoneName> {
  if (!isLikelyNumberedHumanoidSkeleton(skeleton)) {
    return new Map();
  }

  const aliases = new Map<THREE.Bone, StandardHumanoidBoneName>();
  const boneSet = new Set(skeleton.bones);
  const positionCache = new Map<THREE.Bone, THREE.Vector3>();
  const descendantCounts = new Map<THREE.Bone, number>();
  const hipsBone = resolveHipsCandidate(
    skeleton,
    boneSet,
    positionCache,
    descendantCounts,
  );
  const torsoRoot = hipsBone
    ? pickHipsChildByDirection(
        hipsBone,
        "up",
        boneSet,
        positionCache,
        descendantCounts,
      )
    : null;
  const torsoChain = extractTorsoChain(torsoRoot, boneSet, positionCache);
  const chestBone = torsoChain[torsoChain.length - 1] ?? null;
  const excludedTorsoChildren = new Set<THREE.Bone>();
  const neckStart = resolveCenteredUpwardChild(
    chestBone,
    excludedTorsoChildren,
    boneSet,
    positionCache,
  );

  if (neckStart) {
    excludedTorsoChildren.add(neckStart);
  }

  const leftArmStart = resolveArmStart(
    chestBone,
    "Left",
    excludedTorsoChildren,
    boneSet,
    positionCache,
    descendantCounts,
  );
  if (leftArmStart) {
    excludedTorsoChildren.add(leftArmStart);
  }

  const rightArmStart = resolveArmStart(
    chestBone,
    "Right",
    excludedTorsoChildren,
    boneSet,
    positionCache,
    descendantCounts,
  );
  const neckChain = extractPrimaryChain(
    neckStart,
    "up",
    boneSet,
    positionCache,
    descendantCounts,
  );
  const leftArmChain = extractPrimaryChain(
    leftArmStart,
    "positiveX",
    boneSet,
    positionCache,
    descendantCounts,
  );
  const rightArmChain = extractPrimaryChain(
    rightArmStart,
    "negativeX",
    boneSet,
    positionCache,
    descendantCounts,
  );
  const excludedHipChildren = new Set<THREE.Bone>();
  if (torsoRoot) {
    excludedHipChildren.add(torsoRoot);
  }

  const leftLegStart = resolveLegStart(
    hipsBone,
    "Left",
    excludedHipChildren,
    boneSet,
    positionCache,
    descendantCounts,
  );
  if (leftLegStart) {
    excludedHipChildren.add(leftLegStart);
  }

  const rightLegStart = resolveLegStart(
    hipsBone,
    "Right",
    excludedHipChildren,
    boneSet,
    positionCache,
    descendantCounts,
  );
  const leftLegChain = extractPrimaryChain(
    leftLegStart,
    "down",
    boneSet,
    positionCache,
    descendantCounts,
  );
  const rightLegChain = extractPrimaryChain(
    rightLegStart,
    "down",
    boneSet,
    positionCache,
    descendantCounts,
  );

  assignBoneAlias(aliases, hipsBone, "Hips");

  if (torsoChain.length >= 2) {
    assignBoneAlias(aliases, torsoChain[0], "Spine");
    assignBoneAlias(aliases, chestBone, "Chest");
  } else if (torsoChain.length === 1) {
    assignBoneAlias(aliases, chestBone, "Chest");
  }

  if (neckChain.length >= 1) {
    assignBoneAlias(aliases, neckChain[0], "Neck");
  }
  if (neckChain.length >= 2) {
    assignBoneAlias(aliases, neckChain[1], "Head");
  }

  assignArmChainAliases(aliases, leftArmChain, "Left");
  assignArmChainAliases(aliases, rightArmChain, "Right");
  assignLegChainAliases(aliases, leftLegChain, "Left");
  assignLegChainAliases(aliases, rightLegChain, "Right");

  return aliases;
}
