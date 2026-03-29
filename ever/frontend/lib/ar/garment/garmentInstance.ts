import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BONE_MAPPING, normalizeBoneName } from '@ssafy-mhk/e-ver';
import { inferNumberedHumanoidBoneAliases } from '@/lib/ar/humanoid/numberedBoneAliases';
import { createSimpleSkinning } from '@/lib/ar/rigging/simpleSkinning';

const SLEEVE_BONE_NAMES = [
  'LeftUpperArm',
  'LeftLowerArm',
  'RightUpperArm',
  'RightLowerArm',
] as const;
const RIGGED_SCENE_ROTATION_THRESHOLD = 1.35;
const MAX_SKINNING_VERTICES = 300000;
const MIN_FIT_REFERENCE_SIZE = 0.0001;
const MIN_FIT_SCALE = 0.15;
const MAX_FIT_SCALE = 8;
const FIT_WIDTH_WEIGHT = 0.6;
const FIT_TORSO_WEIGHT = 0.4;
const BONE_ALIAS_USER_DATA_KEY = '__avatarBoneAlias';
const HUMANOID_AXIS_EPSILON = 0.0001;
const HUMANOID_CHAIN_MAX_DEPTH = 8;

export interface GarmentInstance {
  scene: THREE.Group;
  skinnedMeshes: THREE.SkinnedMesh[];
  bones: GarmentBoneBindingMap;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
}

export interface CreateGarmentInstanceOptions {
  enableRuntimeBoneFallback?: boolean;
}

export interface GarmentBoneBinding {
  bone: THREE.Bone;
  restQuaternion: THREE.Quaternion;
  restScale: THREE.Vector3;
  restWorldPosition?: THREE.Vector3;
  restWorldQuaternion?: THREE.Quaternion;
  restParentWorldQuaternion?: THREE.Quaternion;
}

export type GarmentBoneBindingMap = Map<string, GarmentBoneBinding[]>;

export interface GarmentFitProfile {
  anchor: THREE.Vector3;
  shoulderCenter: THREE.Vector3;
  hipCenter: THREE.Vector3;
  referenceWidth: number;
  referenceTorsoHeight: number;
  trackingHeight: number;
  boundsCenter: THREE.Vector3;
  boundsSize: THREE.Vector3;
  hasBoneAnchors: boolean;
}

export interface FitProfileAlignmentOptions {
  scaleMultiplier?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
}

type StandardHumanoidBoneName = keyof typeof BONE_MAPPING;
type ChainDirection = 'up' | 'down' | 'positiveX' | 'negativeX';

interface BoneAliasHydrationResult {
  directCount: number;
  aliasedCount: number;
}

/** 현재 bind pose 기준 본 상태를 캡처한다. */
export function captureBoneBinding(
  bone: THREE.Bone,
): GarmentBoneBinding {
  const restWorldPosition = new THREE.Vector3();
  const restWorldQuaternion = new THREE.Quaternion();
  const restParentWorldQuaternion = new THREE.Quaternion();

  bone.updateWorldMatrix(true, false);
  bone.getWorldPosition(restWorldPosition);
  bone.getWorldQuaternion(restWorldQuaternion);

  if (bone.parent) {
    bone.parent.getWorldQuaternion(restParentWorldQuaternion);
  } else {
    restParentWorldQuaternion.identity();
  }

  return {
    bone,
    restQuaternion: bone.quaternion.clone(),
    restScale: bone.scale.clone(),
    restWorldPosition,
    restWorldQuaternion,
    restParentWorldQuaternion,
  };
}

function hasEmbeddedSkinning(root: THREE.Object3D): boolean {
  let found = false;

  root.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) {
      found = true;
    }
  });

  return found;
}

function isStandardHumanoidBoneName(
  boneName: string,
): boneName is StandardHumanoidBoneName {
  return Object.hasOwn(BONE_MAPPING, boneName);
}

function getResolvedHumanoidBoneName(
  bone: THREE.Bone,
): StandardHumanoidBoneName | null {
  const explicitAlias = bone.userData[BONE_ALIAS_USER_DATA_KEY];
  if (
    typeof explicitAlias === 'string' &&
    isStandardHumanoidBoneName(explicitAlias)
  ) {
    return explicitAlias;
  }

  const standardName = normalizeBoneName(bone.name);
  return isStandardHumanoidBoneName(standardName) ? standardName : null;
}

function getSkeletonChildBones(
  bone: THREE.Bone,
  boneSet: Set<THREE.Bone>,
): THREE.Bone[] {
  return bone.children.filter(
    (child): child is THREE.Bone => child instanceof THREE.Bone && boneSet.has(child),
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

function applyRecognizedBoneAliases(
  skeleton: THREE.Skeleton,
): number {
  let recognizedCount = 0;

  skeleton.bones.forEach((bone) => {
    const standardName = normalizeBoneName(bone.name);
    if (!isStandardHumanoidBoneName(standardName)) {
      return;
    }

    bone.userData[BONE_ALIAS_USER_DATA_KEY] = standardName;
    recognizedCount += 1;
  });

  return recognizedCount;
}

function countRecognizedHumanoidBones(
  skeleton: THREE.Skeleton,
): number {
  return skeleton.bones.reduce((count, bone) => {
    return getResolvedHumanoidBoneName(bone) ? count + 1 : count;
  }, 0);
}

function scoreChildDirection(
  delta: THREE.Vector3,
  direction: ChainDirection,
): number {
  switch (direction) {
    case 'up':
      return delta.y * 2 - Math.abs(delta.x) * 0.35 - Math.abs(delta.z) * 0.15;
    case 'down':
      return -delta.y * 2 - Math.abs(delta.z) * 0.15 + Math.abs(delta.x) * 0.2;
    case 'positiveX':
      return delta.x * 2 - Math.max(-delta.y, 0) * 0.25 - Math.abs(delta.z) * 0.15;
    case 'negativeX':
      return -delta.x * 2 - Math.max(-delta.y, 0) * 0.25 - Math.abs(delta.z) * 0.15;
    default:
      return -Infinity;
  }
}

function pickDirectionalChild(
  bone: THREE.Bone,
  direction: ChainDirection,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
  excludedBones: Set<THREE.Bone> = new Set(),
): THREE.Bone | null {
  const bonePosition = getBoneWorldPositionFromCache(bone, positionCache);
  let bestChild: THREE.Bone | null = null;
  let bestScore = HUMANOID_AXIS_EPSILON;

  getSkeletonChildBones(bone, boneSet).forEach((child) => {
    if (excludedBones.has(child)) {
      return;
    }

    const delta = getBoneWorldPositionFromCache(child, positionCache)
      .clone()
      .sub(bonePosition);
    const directionScore = scoreChildDirection(delta, direction);
    const score =
      directionScore +
      delta.length() * 0.1 +
      countSkeletonDescendants(child, boneSet, descendantCounts) * 0.03;

    if (score <= bestScore) {
      return;
    }

    bestChild = child;
    bestScore = score;
  });

  return bestChild;
}

function extractDirectionalChain(
  startBone: THREE.Bone | null,
  direction: ChainDirection,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone[] {
  if (!startBone) {
    return [];
  }

  const chain: THREE.Bone[] = [startBone];
  const visited = new Set<THREE.Bone>(chain);

  while (chain.length < HUMANOID_CHAIN_MAX_DEPTH) {
    const currentBone = chain[chain.length - 1];
    const nextBone = pickDirectionalChild(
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

function resolveHipsCandidate(
  skeleton: THREE.Skeleton,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): THREE.Bone | null {
  let bestBone: THREE.Bone | null = null;
  let bestScore = -Infinity;

  skeleton.bones.forEach((bone) => {
    const position = getBoneWorldPositionFromCache(bone, positionCache);
    let hasAbove = false;
    let hasBelow = false;
    let hasPositiveX = false;
    let hasNegativeX = false;

    skeleton.bones.forEach((otherBone) => {
      if (otherBone === bone) {
        return;
      }

      const otherPosition = getBoneWorldPositionFromCache(otherBone, positionCache);
      const deltaX = otherPosition.x - position.x;
      const deltaY = otherPosition.y - position.y;

      if (deltaY > HUMANOID_AXIS_EPSILON) {
        hasAbove = true;
      }
      if (deltaY < -HUMANOID_AXIS_EPSILON) {
        hasBelow = true;
      }
      if (deltaX > HUMANOID_AXIS_EPSILON) {
        hasPositiveX = true;
      }
      if (deltaX < -HUMANOID_AXIS_EPSILON) {
        hasNegativeX = true;
      }
    });

    const rootBonus =
      bone.parent instanceof THREE.Bone && boneSet.has(bone.parent)
        ? 0
        : 1.5;
    const score =
      (hasAbove ? 4 : 0) +
      (hasBelow ? 4 : 0) +
      (hasPositiveX ? 2 : 0) +
      (hasNegativeX ? 2 : 0) +
      countSkeletonDescendants(bone, boneSet, descendantCounts) * 0.15 +
      getSkeletonChildBones(bone, boneSet).length * 0.25 +
      rootBonus;

    if (score > bestScore) {
      bestBone = bone;
      bestScore = score;
    }
  });

  return bestBone;
}

function resolveChestCandidate(
  torsoChain: THREE.Bone[],
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
): THREE.Bone | null {
  if (torsoChain.length === 0) {
    return null;
  }

  const defaultIndex = Math.max(0, torsoChain.length - 3);
  let bestBone = torsoChain[defaultIndex];
  let bestScore = 1;

  torsoChain.forEach((bone, index) => {
    const nextTorsoBone = torsoChain[index + 1] ?? null;
    const bonePosition = getBoneWorldPositionFromCache(bone, positionCache);
    const sideBranchCount = getSkeletonChildBones(bone, boneSet).filter((child) => {
      if (child === nextTorsoBone) {
        return false;
      }

      const childPosition = getBoneWorldPositionFromCache(child, positionCache);
      return Math.abs(childPosition.x - bonePosition.x) > HUMANOID_AXIS_EPSILON * 4;
    }).length;

    const score = sideBranchCount > 0 ? sideBranchCount * 10 + index : 0;
    if (score > bestScore) {
      bestBone = bone;
      bestScore = score;
    }
  });

  return bestBone;
}

function resolveSideBranchStarts(
  torsoChain: THREE.Bone[],
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): { positiveX: THREE.Bone | null; negativeX: THREE.Bone | null } {
  let positiveX: THREE.Bone | null = null;
  let negativeX: THREE.Bone | null = null;
  let positiveScore = -Infinity;
  let negativeScore = -Infinity;

  torsoChain.forEach((bone, index) => {
    const nextTorsoBone = torsoChain[index + 1] ?? null;
    const bonePosition = getBoneWorldPositionFromCache(bone, positionCache);

    getSkeletonChildBones(bone, boneSet).forEach((child) => {
      if (child === nextTorsoBone) {
        return;
      }

      const delta = getBoneWorldPositionFromCache(child, positionCache)
        .clone()
        .sub(bonePosition);
      if (Math.abs(delta.x) <= HUMANOID_AXIS_EPSILON * 4) {
        return;
      }

      const score =
        Math.abs(delta.x) * 2 +
        Math.max(delta.y, 0) * 0.35 +
        countSkeletonDescendants(child, boneSet, descendantCounts) * 0.03 +
        index * 0.1;

      if (delta.x > 0 && score > positiveScore) {
        positiveX = child;
        positiveScore = score;
      }

      if (delta.x < 0 && score > negativeScore) {
        negativeX = child;
        negativeScore = score;
      }
    });
  });

  return { positiveX, negativeX };
}

function resolveLegBranchStarts(
  hipsBone: THREE.Bone,
  excludedBone: THREE.Bone | null,
  boneSet: Set<THREE.Bone>,
  positionCache: Map<THREE.Bone, THREE.Vector3>,
  descendantCounts: Map<THREE.Bone, number>,
): { positiveX: THREE.Bone | null; negativeX: THREE.Bone | null } {
  let positiveX: THREE.Bone | null = null;
  let negativeX: THREE.Bone | null = null;
  let positiveScore = -Infinity;
  let negativeScore = -Infinity;
  const hipsPosition = getBoneWorldPositionFromCache(hipsBone, positionCache);

  getSkeletonChildBones(hipsBone, boneSet).forEach((child) => {
    if (child === excludedBone) {
      return;
    }

    const delta = getBoneWorldPositionFromCache(child, positionCache)
      .clone()
      .sub(hipsPosition);
    const score =
      Math.max(-delta.y, 0) * 2 +
      Math.abs(delta.x) +
      countSkeletonDescendants(child, boneSet, descendantCounts) * 0.03;

    if (delta.x > HUMANOID_AXIS_EPSILON && score > positiveScore) {
      positiveX = child;
      positiveScore = score;
    }

    if (delta.x < -HUMANOID_AXIS_EPSILON && score > negativeScore) {
      negativeX = child;
      negativeScore = score;
    }
  });

  return { positiveX, negativeX };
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

function assignArmChainAliases(
  aliases: Map<THREE.Bone, StandardHumanoidBoneName>,
  chain: THREE.Bone[],
  side: 'Left' | 'Right',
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
  side: 'Left' | 'Right',
): void {
  if (chain.length === 0) {
    return;
  }

  const upperLegAlias = `${side}UpperLeg` as StandardHumanoidBoneName;
  const lowerLegAlias = `${side}LowerLeg` as StandardHumanoidBoneName;
  const footAlias = `${side}Foot` as StandardHumanoidBoneName;

  assignBoneAlias(aliases, chain[0], upperLegAlias);
  if (chain.length >= 2) {
    assignBoneAlias(aliases, chain[1], lowerLegAlias);
  }
  if (chain.length >= 3) {
    assignBoneAlias(aliases, chain[2], footAlias);
  }
}

function propagateNearestAncestorAliases(
  skeleton: THREE.Skeleton,
  aliases: Map<THREE.Bone, StandardHumanoidBoneName>,
  boneSet: Set<THREE.Bone>,
): void {
  skeleton.bones.forEach((bone) => {
    if (aliases.has(bone)) {
      return;
    }

    let parent = bone.parent;
    while (parent) {
      if (!(parent instanceof THREE.Bone) || !boneSet.has(parent)) {
        parent = parent.parent;
        continue;
      }

      const parentAlias = aliases.get(parent);
      if (parentAlias) {
        aliases.set(bone, parentAlias);
        return;
      }

      parent = parent.parent;
    }
  });
}

function hydrateHumanoidBoneAliases(
  skeleton: THREE.Skeleton,
): BoneAliasHydrationResult {
  const directCount = applyRecognizedBoneAliases(skeleton);
  const aliases = new Map<THREE.Bone, StandardHumanoidBoneName>();
  const boneSet = new Set(skeleton.bones);
  const positionCache = new Map<THREE.Bone, THREE.Vector3>();
  const descendantCounts = new Map<THREE.Bone, number>();

  skeleton.bones.forEach((bone) => {
    const alias = getResolvedHumanoidBoneName(bone);
    if (alias) {
      aliases.set(bone, alias);
    }
  });

  if (aliases.size < 4) {
    const numberedAliases = inferNumberedHumanoidBoneAliases(skeleton);
    numberedAliases.forEach((alias, bone) => {
      assignBoneAlias(aliases, bone, alias as StandardHumanoidBoneName);
    });
  }

  if (aliases.size < 4) {
    const hipsBone = resolveHipsCandidate(
      skeleton,
      boneSet,
      positionCache,
      descendantCounts,
    );
    const torsoRoot = hipsBone
      ? pickDirectionalChild(
          hipsBone,
          'up',
          boneSet,
          positionCache,
          descendantCounts,
        )
      : null;
    const torsoChain = extractDirectionalChain(
      torsoRoot,
      'up',
      boneSet,
      positionCache,
      descendantCounts,
    );
    const chestBone = resolveChestCandidate(torsoChain, boneSet, positionCache);
    const chestIndex = chestBone ? torsoChain.indexOf(chestBone) : -1;
    const neckBone = chestBone
      ? pickDirectionalChild(
          chestBone,
          'up',
          boneSet,
          positionCache,
          descendantCounts,
        )
      : null;
    const headBone = neckBone
      ? pickDirectionalChild(
          neckBone,
          'up',
          boneSet,
          positionCache,
          descendantCounts,
        )
      : null;
    const armStarts = resolveSideBranchStarts(
      torsoChain,
      boneSet,
      positionCache,
      descendantCounts,
    );
    const leftArmChain = extractDirectionalChain(
      armStarts.positiveX,
      'positiveX',
      boneSet,
      positionCache,
      descendantCounts,
    );
    const rightArmChain = extractDirectionalChain(
      armStarts.negativeX,
      'negativeX',
      boneSet,
      positionCache,
      descendantCounts,
    );
    const legStarts = hipsBone
      ? resolveLegBranchStarts(
          hipsBone,
          torsoRoot,
          boneSet,
          positionCache,
          descendantCounts,
        )
      : { positiveX: null, negativeX: null };
    const leftLegChain = extractDirectionalChain(
      legStarts.positiveX,
      'down',
      boneSet,
      positionCache,
      descendantCounts,
    );
    const rightLegChain = extractDirectionalChain(
      legStarts.negativeX,
      'down',
      boneSet,
      positionCache,
      descendantCounts,
    );

    assignBoneAlias(aliases, hipsBone, 'Hips');
    if (torsoChain.length > 0) {
      if (chestIndex > 0 && chestBone) {
        assignBoneAlias(aliases, torsoChain[chestIndex - 1], 'Spine');
        assignBoneAlias(aliases, chestBone, 'Chest');
      } else if (torsoChain.length > 1) {
        assignBoneAlias(aliases, torsoChain[0], 'Spine');
        assignBoneAlias(aliases, torsoChain[1], 'Chest');
      } else {
        assignBoneAlias(aliases, torsoChain[0], 'Chest');
      }
    }

    assignBoneAlias(aliases, neckBone, 'Neck');
    assignBoneAlias(aliases, headBone, 'Head');
    assignArmChainAliases(aliases, leftArmChain, 'Left');
    assignArmChainAliases(aliases, rightArmChain, 'Right');
    assignLegChainAliases(aliases, leftLegChain, 'Left');
    assignLegChainAliases(aliases, rightLegChain, 'Right');
  }

  propagateNearestAncestorAliases(skeleton, aliases, boneSet);
  aliases.forEach((alias, bone) => {
    bone.userData[BONE_ALIAS_USER_DATA_KEY] = alias;
  });

  return {
    directCount,
    aliasedCount: countRecognizedHumanoidBones(skeleton),
  };
}

function pushBoneBinding(
  bones: GarmentBoneBindingMap,
  boneName: string,
  binding: GarmentBoneBinding,
): void {
  const namedBones = bones.get(boneName) ?? [];
  if (!namedBones.some((currentBinding) => currentBinding.bone === binding.bone)) {
    namedBones.push(binding);
  }

  bones.set(boneName, namedBones);
}

function registerBoneBinding(
  bones: GarmentBoneBindingMap,
  bone: THREE.Bone,
): void {
  const binding = captureBoneBinding(bone);
  const resolvedBoneName = getResolvedHumanoidBoneName(bone);

  if (resolvedBoneName) {
    pushBoneBinding(bones, resolvedBoneName, binding);
  }

  if (!resolvedBoneName || resolvedBoneName !== bone.name) {
    pushBoneBinding(bones, bone.name, binding);
  }
}

function normalizeRiggedSceneOrientation(scene: THREE.Group): void {
  scene.updateMatrixWorld(true);
  const boundingBox = computeGeometryBounds(scene);
  const size = boundingBox.getSize(new THREE.Vector3());

  if (size.z <= size.x * RIGGED_SCENE_ROTATION_THRESHOLD) {
    return;
  }

  scene.rotation.y -= Math.PI / 2;
  scene.updateMatrixWorld(true);
}

function computeGeometryBounds(root: THREE.Object3D): THREE.Box3 {
  const boundingBox = new THREE.Box3();
  const hasBoundsRef = { current: false };
  const corner = new THREE.Vector3();
  const childBox = new THREE.Box3();

  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }
    // 콜리전 메쉬는 바운딩 계산에서 제외한다.
    if (child.name.startsWith('Collision') || !child.visible) {
      return;
    }

    const hasSkinAttributes =
      child.geometry.getAttribute('skinIndex') &&
      child.geometry.getAttribute('skinWeight');

    if (child instanceof THREE.SkinnedMesh && hasSkinAttributes) {
      // 리깅 자산은 스킨 적용 후 실제 표면 바운드를 써야 기본 크기 축소를 막을 수 있다.
      child.computeBoundingBox();
      if (!child.boundingBox) {
        return;
      }
      childBox.copy(child.boundingBox);
    } else {
      child.geometry.computeBoundingBox();
      if (!child.geometry.boundingBox) {
        return;
      }
      childBox.copy(child.geometry.boundingBox);
    }
    const { min, max } = childBox;
    const corners = [
      [min.x, min.y, min.z],
      [min.x, min.y, max.z],
      [min.x, max.y, min.z],
      [min.x, max.y, max.z],
      [max.x, min.y, min.z],
      [max.x, min.y, max.z],
      [max.x, max.y, min.z],
      [max.x, max.y, max.z],
    ] as const;

    corners.forEach(([x, y, z]) => {
      corner.set(x, y, z).applyMatrix4(child.matrixWorld);
      if (!hasBoundsRef.current) {
        boundingBox.min.copy(corner);
        boundingBox.max.copy(corner);
        hasBoundsRef.current = true;
        return;
      }

      boundingBox.expandByPoint(corner);
    });
  });

  if (!hasBoundsRef.current) {
    boundingBox.makeEmpty();
  }

  return boundingBox;
}

function getAverageBoneWorldPosition(
  bindings: GarmentBoneBinding[] | undefined,
): THREE.Vector3 | null {
  if (!bindings || bindings.length === 0) {
    return null;
  }

  const target = new THREE.Vector3();
  const current = new THREE.Vector3();

  bindings.forEach(({ bone }) => {
    bone.getWorldPosition(current);
    target.add(current);
  });

  return target.multiplyScalar(1 / bindings.length);
}

function getFirstAvailableBonePosition(
  bones: GarmentBoneBindingMap,
  boneNames: readonly string[],
): THREE.Vector3 | null {
  for (let index = 0; index < boneNames.length; index += 1) {
    const position = getAverageBoneWorldPosition(bones.get(boneNames[index]));

    if (position) {
      return position;
    }
  }

  return null;
}

export function computeGarmentFitProfile(
  scene: THREE.Group,
  bones: GarmentBoneBindingMap,
  fallbackWidth: number = 1,
): GarmentFitProfile {
  scene.updateMatrixWorld(true);

  const boundingBox = computeGeometryBounds(scene);
  const fullBoundsCenter = boundingBox.getCenter(new THREE.Vector3());
  const fullBoundsSize = boundingBox.getSize(new THREE.Vector3());
  const fallbackShoulderCenter = new THREE.Vector3(
    fullBoundsCenter.x,
    boundingBox.min.y + fullBoundsSize.y * 0.74,
    fullBoundsCenter.z,
  );
  const fallbackHipCenter = new THREE.Vector3(
    fullBoundsCenter.x,
    boundingBox.min.y + fullBoundsSize.y * 0.42,
    fullBoundsCenter.z,
  );
  // UpperArm을 우선 사용한다 — SAM3Body 등 쇄골(clavicle)이 가슴 중심에 있는 모델 대응
  const leftShoulderPosition = getFirstAvailableBonePosition(bones, [
    'LeftUpperArm',
    'LeftShoulder',
  ]);
  const rightShoulderPosition = getFirstAvailableBonePosition(bones, [
    'RightUpperArm',
    'RightShoulder',
  ]);
  const hipsPosition = getFirstAvailableBonePosition(bones, ['Hips']);
  const leftUpperLeg = getFirstAvailableBonePosition(bones, ['LeftUpperLeg']);
  const rightUpperLeg = getFirstAvailableBonePosition(bones, ['RightUpperLeg']);
  const leftShoulder =
    leftShoulderPosition ??
    fallbackShoulderCenter.clone().setX(fullBoundsCenter.x + fullBoundsSize.x * 0.18);
  const rightShoulder =
    rightShoulderPosition ??
    fallbackShoulderCenter.clone().setX(fullBoundsCenter.x - fullBoundsSize.x * 0.18);
  const hips = hipsPosition ?? fallbackHipCenter;
  const shoulderCenter = leftShoulder.clone().add(rightShoulder).multiplyScalar(0.5);
  const hipCenter =
    leftUpperLeg && rightUpperLeg
      ? leftUpperLeg.clone().add(rightUpperLeg).multiplyScalar(0.5)
      : hips.clone();
  const hasShoulderAnchors = Boolean(leftShoulderPosition && rightShoulderPosition);
  const hasHipAnchors = Boolean(hipsPosition || (leftUpperLeg && rightUpperLeg));
  const hasBoneAnchors = hasShoulderAnchors && hasHipAnchors;
  const rawReferenceWidth = leftShoulder.distanceTo(rightShoulder);
  const rawReferenceTorsoHeight = shoulderCenter.distanceTo(hipCenter);
  const referenceWidth = hasShoulderAnchors
    ? Math.max(rawReferenceWidth, 0.0001)
    : Math.max(rawReferenceWidth, fullBoundsSize.x * 0.3, fallbackWidth);
  const referenceTorsoHeight = hasBoneAnchors
    ? Math.max(rawReferenceTorsoHeight, 0.0001)
    : Math.max(rawReferenceTorsoHeight, fullBoundsSize.y * 0.28, 0.0001);
  const anchor = hasBoneAnchors
    ? shoulderCenter.clone().add(hipCenter).multiplyScalar(0.5)
    : fullBoundsCenter.clone();
  const boundsBox = boundingBox.clone();

  if (hasBoneAnchors) {
    const minTorsoY = Math.min(shoulderCenter.y, hipCenter.y);
    const maxTorsoY = Math.max(shoulderCenter.y, hipCenter.y);

    boundsBox.min.y = Math.max(boundsBox.min.y, minTorsoY);
    boundsBox.max.y = Math.min(boundsBox.max.y, maxTorsoY);

    if (boundsBox.max.y <= boundsBox.min.y) {
      boundsBox.copy(boundingBox);
    }
  }

  const boundsCenter = boundsBox.getCenter(new THREE.Vector3());
  const boundsSize = boundsBox.getSize(new THREE.Vector3());

  return {
    anchor,
    shoulderCenter,
    hipCenter,
    referenceWidth,
    referenceTorsoHeight,
    trackingHeight: Math.max(fullBoundsSize.y, referenceTorsoHeight, 0.0001),
    boundsCenter,
    boundsSize,
    hasBoneAnchors,
  };
}

/** 의류 fit profile을 아바타 fit profile에 맞춰 로컬 위치/스케일을 정렬한다. */
export function applyFitProfileAlignment(
  sourceFit: GarmentFitProfile,
  targetFit: GarmentFitProfile,
  target: THREE.Object3D,
  options: FitProfileAlignmentOptions = {},
): boolean {
  if (
    sourceFit.boundsSize.lengthSq() <= 0 ||
    targetFit.boundsSize.lengthSq() <= 0
  ) {
    return false;
  }

  const widthScale =
    targetFit.referenceWidth / Math.max(sourceFit.referenceWidth, MIN_FIT_REFERENCE_SIZE);
  const torsoScale =
    targetFit.referenceTorsoHeight /
    Math.max(sourceFit.referenceTorsoHeight, MIN_FIT_REFERENCE_SIZE);
  const fittedScale = Math.max(
    MIN_FIT_SCALE,
    Math.min(
      MAX_FIT_SCALE,
      widthScale * FIT_WIDTH_WEIGHT + torsoScale * FIT_TORSO_WEIGHT,
    ),
  );
  const minimumWearableScale = Math.max(
    targetFit.boundsSize.x / Math.max(sourceFit.boundsSize.x, MIN_FIT_REFERENCE_SIZE),
    targetFit.boundsSize.y / Math.max(sourceFit.boundsSize.y, MIN_FIT_REFERENCE_SIZE),
    targetFit.boundsSize.z / Math.max(sourceFit.boundsSize.z, MIN_FIT_REFERENCE_SIZE),
  );
  const baseScale = Math.max(fittedScale, minimumWearableScale);

  if (minimumWearableScale > fittedScale + 0.001) {
    console.info(
      `[의류 fit] 아바타 bounds 외곽을 덮도록 최소 스케일 보정: fit ${fittedScale.toFixed(3)} → bounds ${minimumWearableScale.toFixed(3)}`,
    );
  }

  const scale = new THREE.Vector3(
    baseScale * (options.scaleX ?? 1),
    baseScale * (options.scaleY ?? 1),
    baseScale * (options.scaleZ ?? 1),
  ).multiplyScalar(options.scaleMultiplier ?? 1);
  const position = targetFit.anchor.clone().sub(sourceFit.anchor.clone().multiply(scale));

  target.position.copy(position);
  target.scale.copy(scale);
  return true;
}

function countTotalVertices(root: THREE.Object3D): number {
  let total = 0;

  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const position = child.geometry.getAttribute('position');

      if (position) {
        total += position.count;
      }
    }
  });

  return total;
}

export function shouldUseStaticMeshMode(
  totalVertices: number,
  maxVertices: number = MAX_SKINNING_VERTICES,
): boolean {
  return totalVertices > maxVertices;
}

export function createGarmentInstance(
  source: THREE.Object3D,
  options: CreateGarmentInstanceOptions = {},
): GarmentInstance {
  const { enableRuntimeBoneFallback = false } = options;
  const scene = cloneSkeleton(source) as THREE.Group;
  if (hasEmbeddedSkinning(scene)) {
    // Three.js가 부모 스케일(예: body_world scale=0.01)을 matrixWorld로 자동 전파하므로
    // bakeNonUnitScale은 호출하지 않는다. bake 시 boneInverses와 불일치가 발생한다.
    normalizeRiggedSceneOrientation(scene);
  }

  // 콜리전 메쉬를 숨긴다 (SAM3Body의 Collision 0~26 등)
  scene.traverse((child) => {
    if (child.name.startsWith('Collision')) {
      child.visible = false;
    }
  });
  scene.updateMatrixWorld(true);

  const bones: GarmentBoneBindingMap = new Map();
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const skinnedMeshes: THREE.SkinnedMesh[] = [];

  scene.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      geometries.push(child.geometry);

      if (Array.isArray(child.material)) {
        child.material = child.material.map((material) => {
          const cloned = material.clone();
          cloned.side = THREE.DoubleSide;
          materials.push(cloned);
          return cloned;
        });
      } else {
        const cloned = child.material.clone();
        cloned.side = THREE.DoubleSide;
        child.material = cloned;
        materials.push(cloned);
      }
    }

    if (child instanceof THREE.SkinnedMesh) {
      const aliasResult = hydrateHumanoidBoneAliases(child.skeleton);
      if (aliasResult.directCount === 0 && aliasResult.aliasedCount > 0) {
        console.info(
          `[의류 인스턴스] 비표준 스켈레톤 별칭 추론 완료: ${child.name || '(unnamed)'} / ${aliasResult.aliasedCount}본`,
        );
      }

      if (aliasResult.aliasedCount === 0) {
        child.visible = false;
        console.warn(
          `[의류 인스턴스] 본 체인을 추론할 수 없는 SkinnedMesh를 제외합니다: ${child.name || '(unnamed)'}`,
        );
        return;
      }

      skinnedMeshes.push(child);
      child.skeleton.bones.forEach((bone) => {
        registerBoneBinding(bones, bone);
      });
    }
  });

  if (skinnedMeshes.length === 0) {
    if (!enableRuntimeBoneFallback) {
      console.warn(
        '[의류 인스턴스] 스키닝된 의류가 없어 아바타 착의를 중단합니다. 런타임 본 폴백은 명시적으로 활성화해야 합니다.',
      );
      return { scene, skinnedMeshes, bones, materials, geometries };
    }

    const totalVertices = countTotalVertices(scene);
    if (shouldUseStaticMeshMode(totalVertices)) {
      console.info(
        `[의류 인스턴스] 정점 ${totalVertices.toLocaleString()}개지만 SkinnedMesh 직접 착의를 위해 런타임 스키닝을 강행합니다.`,
      );
    }

    const plainMeshes: THREE.Mesh[] = [];
    scene.traverse((child) => {
      if (child instanceof THREE.Mesh && !(child instanceof THREE.SkinnedMesh)) {
        plainMeshes.push(child);
      }
    });

    for (const mesh of plainMeshes) {
      try {
        const skinned = createSimpleSkinning(mesh);
        const parent = mesh.parent;

        if (parent) {
          parent.add(skinned);
          parent.remove(mesh);
        }

        skinnedMeshes.push(skinned);
        geometries.push(skinned.geometry);

        if (Array.isArray(skinned.material)) {
          materials.push(...skinned.material);
        } else {
          materials.push(skinned.material);
        }

        skinned.skeleton.bones.forEach((bone) => {
          registerBoneBinding(bones, bone);
        });

        console.info(
          `[의류 인스턴스] 자동 스키닝 적용 완료: ${mesh.name || '(unnamed)'} / 본 ${skinned.skeleton.bones.length}개`,
        );
      } catch (error) {
        console.warn(
          '[의류 인스턴스] 자동 스키닝에 실패해 아바타 착의를 중단합니다.',
          error,
        );
      }
    }
  }

  return { scene, skinnedMeshes, bones, materials, geometries };
}

function buildSharedAvatarSkeleton(
  mesh: THREE.SkinnedMesh,
  avatarBones: GarmentBoneBindingMap,
): THREE.Skeleton | null {
  const sharedBones: THREE.Bone[] = [];
  const fallbackBone = avatarBones.get('Hips')?.[0]?.bone;
  let unmatchedCount = 0;

  for (let index = 0; index < mesh.skeleton.bones.length; index += 1) {
    const garmentBone = mesh.skeleton.bones[index];
    const standardName = getResolvedHumanoidBoneName(garmentBone);
    const avatarBone =
      avatarBones.get(garmentBone.name)?.[0]?.bone ??
      (standardName ? avatarBones.get(standardName)?.[0]?.bone : undefined);

    if (!avatarBone) {
      // 매칭 안 되는 본은 Hips(루트)로 폴백
      if (!fallbackBone) {
        return null;
      }
      sharedBones.push(fallbackBone);
      unmatchedCount += 1;
      continue;
    }

    sharedBones.push(avatarBone);
  }

  if (unmatchedCount > 0) {
    console.info(
      `[스켈레톤 공유] ${mesh.skeleton.bones.length}본 중 ${unmatchedCount}개 미매칭 → Hips 폴백`,
    );
  }

  const uniqueBones = new Set(sharedBones);
  uniqueBones.forEach((bone) => {
    bone.updateWorldMatrix(true, false);
  });

  return new THREE.Skeleton(sharedBones);
}

export function rebindSkinnedMeshesToAvatar(
  skinnedMeshes: THREE.SkinnedMesh[],
  avatarBones: GarmentBoneBindingMap,
): number {
  let reboundCount = 0;

  skinnedMeshes.forEach((mesh) => {
    const sharedSkeleton = buildSharedAvatarSkeleton(mesh, avatarBones);
    if (!sharedSkeleton) {
      return;
    }

    // DetachedBind는 바인드 시점의 bindMatrix를 그대로 유지하므로
    // fit 정렬 뒤 현재 mesh 월드 행렬로 다시 바인딩해야
    // 아바타 본과 의류 루트 좌표계가 동일하게 맞춰진다.
    mesh.updateWorldMatrix(true, false);
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(sharedSkeleton, mesh.matrixWorld.clone());
    mesh.skeleton.update();
    mesh.updateMatrixWorld(true);
    reboundCount += 1;
  });

  return reboundCount;
}

export function disposeGarmentInstance(instance: GarmentInstance): void {
  instance.materials.forEach((material) => material.dispose());
  instance.geometries.forEach((geometry) => geometry.dispose());
}

export function computeGarmentReferenceWidth(
  scene: THREE.Group,
  fallbackWidth: number = 1,
): number {
  const boundingBox = computeGeometryBounds(scene);
  const size = boundingBox.getSize(new THREE.Vector3());
  const width = Math.max(size.x, size.z, fallbackWidth);

  console.info(
    `[의류 기준폭] 바운딩박스 크기: ${size.x.toFixed(3)} x ${size.y.toFixed(3)} x ${size.z.toFixed(3)} / 기준폭 ${width.toFixed(3)}`,
  );

  return width;
}

export function applySleeveScale(
  bones: GarmentBoneBindingMap,
  sleeveScale: number,
): void {
  SLEEVE_BONE_NAMES.forEach((boneName) => {
    bones.get(boneName)?.forEach(({ bone, restScale }) => {
      bone.scale.set(restScale.x, restScale.y * sleeveScale, restScale.z);
    });
  });
}

/** 본에 회전을 적용한다 (rest * delta 합성). */
export function applyBoneRotation(
  bindings: GarmentBoneBinding[] | undefined,
  rotation: THREE.Euler,
  deltaQuaternion: THREE.Quaternion = new THREE.Quaternion(),
): void {
  if (!bindings || bindings.length === 0) {
    return;
  }

  deltaQuaternion.setFromEuler(rotation);
  bindings.forEach(({ bone, restQuaternion }) => {
    bone.quaternion.copy(restQuaternion).multiply(deltaQuaternion);
  });
}

export function resetBoneRotations(
  bones: GarmentBoneBindingMap,
): void {
  bones.forEach((bindings) => {
    bindings.forEach(({ bone, restQuaternion }) => {
      bone.quaternion.copy(restQuaternion);
    });
  });
}
