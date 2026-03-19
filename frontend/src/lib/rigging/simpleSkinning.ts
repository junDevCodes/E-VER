import * as THREE from 'three';

import {
  buildGarmentBoneDefinitions,
  type BoneDefinition,
} from '@/lib/rigging/garmentBoneProfile';

type PositionAttribute =
  | THREE.BufferAttribute
  | THREE.InterleavedBufferAttribute;

type WeightMap = Record<string, number>;

interface BoneSegment {
  name: string;
  head: THREE.Vector3;
  tail: THREE.Vector3;
  radius: number;
  influenceDistance: number;
}

const SKIN_ATTRIBUTE_SIZE = 4;
const HORIZONTAL_AXIS_SWAP_THRESHOLD = 1.35;

function enableSkinning(material: THREE.Material): THREE.Material {
  const skinnableMaterial = material as THREE.Material & {
    skinning?: boolean;
    needsUpdate: boolean;
  };

  skinnableMaterial.skinning = true;
  skinnableMaterial.needsUpdate = true;
  return skinnableMaterial;
}

function cloneMaterial(
  material: THREE.Material | THREE.Material[],
): THREE.Material | THREE.Material[] {
  if (Array.isArray(material)) {
    return material.map((entry) => enableSkinning(entry.clone()));
  }

  return enableSkinning(material.clone());
}

function createBones(definitions: BoneDefinition[]): THREE.Bone[] {
  const boneMap = new Map<string, THREE.Bone>();
  const worldPositions = new Map<string, THREE.Vector3>();

  definitions.forEach((definition) => {
    const bone = new THREE.Bone();
    bone.name = definition.name;
    boneMap.set(definition.name, bone);
    worldPositions.set(definition.name, definition.position.clone());
  });

  definitions.forEach((definition) => {
    const bone = boneMap.get(definition.name);
    if (!bone) {
      return;
    }

    if (!definition.parent) {
      bone.position.copy(definition.position);
      return;
    }

    const parentBone = boneMap.get(definition.parent);
    const parentWorld = worldPositions.get(definition.parent);
    const currentWorld = worldPositions.get(definition.name);

    if (!parentBone || !parentWorld || !currentWorld) {
      return;
    }

    parentBone.add(bone);
    bone.position.copy(currentWorld.clone().sub(parentWorld));
  });

  return definitions
    .map((definition) => boneMap.get(definition.name))
    .filter((bone): bone is THREE.Bone => bone instanceof THREE.Bone);
}

function isPositionAttribute(attribute: unknown): attribute is PositionAttribute {
  return (
    attribute instanceof THREE.BufferAttribute ||
    attribute instanceof THREE.InterleavedBufferAttribute
  );
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function alignGeometryForSkinning(geometry: THREE.BufferGeometry): void {
  geometry.computeBoundingBox();

  const boundingBox = geometry.boundingBox;
  if (!boundingBox) {
    return;
  }

  const size = boundingBox.getSize(new THREE.Vector3());
  if (size.z <= size.x * HORIZONTAL_AXIS_SWAP_THRESHOLD) {
    return;
  }

  // 깊이 방향으로 누워 있는 의류는 본 추정 전에 정면 기준으로 바로잡는다.
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

function normalizeWeightMap(weightMap: WeightMap): WeightMap {
  const filteredEntries = Object.entries(weightMap)
    .filter(([, weight]) => weight > 0)
    .sort(([, leftWeight], [, rightWeight]) => rightWeight - leftWeight)
    .slice(0, SKIN_ATTRIBUTE_SIZE);

  if (filteredEntries.length === 0) {
    return { Hips: 1 };
  }

  const totalWeight = filteredEntries.reduce((sum, [, weight]) => sum + weight, 0);
  if (totalWeight <= 0) {
    return { Hips: 1 };
  }

  return Object.fromEntries(
    filteredEntries.map(([boneName, weight]) => [boneName, weight / totalWeight]),
  );
}

function buildBoneIndexMap(bones: THREE.Bone[]): Map<string, number> {
  const boneIndexMap = new Map<string, number>();
  bones.forEach((bone, index) => {
    boneIndexMap.set(bone.name, index);
  });
  return boneIndexMap;
}

function distanceToBoneSegment(
  point: THREE.Vector3,
  head: THREE.Vector3,
  tail: THREE.Vector3,
): { distance: number; projection: number } {
  const segment = tail.clone().sub(head);
  const lengthSquared = segment.lengthSq();

  if (lengthSquared <= 1e-8) {
    return { distance: point.distanceTo(head), projection: 0 };
  }

  const projection = clamp(
    point.clone().sub(head).dot(segment) / lengthSquared,
    0,
    1,
  );
  const closestPoint = head.clone().add(segment.multiplyScalar(projection));

  return {
    distance: point.distanceTo(closestPoint),
    projection,
  };
}

function computeBoneRadius(
  boneName: string,
  meshWidth: number,
  meshDepth: number,
  meshHeight: number,
  boneLength: number,
): number {
  if (boneName === 'Hips' || boneName === 'Spine' || boneName === 'Chest') {
    return Math.max(meshWidth * 0.22, meshDepth * 0.55, boneLength * 0.45);
  }
  if (boneName === 'Neck' || boneName === 'Head') {
    return Math.max(meshWidth * 0.12, meshDepth * 0.24, meshHeight * 0.08);
  }
  if (boneName.includes('Shoulder')) {
    return Math.max(meshWidth * 0.11, meshDepth * 0.3, boneLength * 0.8);
  }
  if (boneName.includes('UpperArm')) {
    return Math.max(meshWidth * 0.1, meshDepth * 0.28, boneLength * 0.55);
  }
  if (boneName.includes('LowerArm')) {
    return Math.max(meshWidth * 0.09, meshDepth * 0.24, boneLength * 0.55);
  }
  if (boneName.includes('Hand')) {
    return Math.max(meshWidth * 0.07, meshDepth * 0.2, boneLength * 0.7);
  }
  if (boneName.includes('UpperLeg')) {
    return Math.max(meshWidth * 0.1, meshDepth * 0.24, boneLength * 0.45);
  }
  if (boneName.includes('LowerLeg')) {
    return Math.max(meshWidth * 0.08, meshDepth * 0.2, boneLength * 0.45);
  }
  if (boneName.includes('Foot')) {
    return Math.max(meshWidth * 0.07, meshDepth * 0.22, boneLength * 0.8);
  }

  return Math.max(meshWidth * 0.08, meshDepth * 0.18, boneLength * 0.5);
}

function buildBoneSegments(
  definitions: BoneDefinition[],
  size: THREE.Vector3,
): BoneSegment[] {
  const definitionMap = new Map(
    definitions.map((definition) => [definition.name, definition]),
  );
  const nextBoneMap = new Map<string, string>([
    ['Hips', 'Spine'],
    ['Spine', 'Chest'],
    ['Chest', 'Neck'],
    ['Neck', 'Head'],
    ['LeftShoulder', 'LeftUpperArm'],
    ['LeftUpperArm', 'LeftLowerArm'],
    ['LeftLowerArm', 'LeftHand'],
    ['RightShoulder', 'RightUpperArm'],
    ['RightUpperArm', 'RightLowerArm'],
    ['RightLowerArm', 'RightHand'],
    ['LeftUpperLeg', 'LeftLowerLeg'],
    ['LeftLowerLeg', 'LeftFoot'],
    ['RightUpperLeg', 'RightLowerLeg'],
    ['RightLowerLeg', 'RightFoot'],
  ]);
  const tailBoneNames = new Set(['Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']);

  return definitions
    .filter((definition) => definition.name !== 'Root')
    .map((definition) => {
      const nextBoneName = nextBoneMap.get(definition.name);
      const head = definition.position.clone();
      let tail = definitionMap.get(nextBoneName ?? '')?.position.clone();

      if (!tail && tailBoneNames.has(definition.name)) {
        const parentPosition = definition.parent
          ? definitionMap.get(definition.parent)?.position
          : null;
        const direction = parentPosition
          ? head.clone().sub(parentPosition).normalize()
          : new THREE.Vector3(0, 1, 0);

        tail = head.clone().add(direction.multiplyScalar(size.y * 0.08));
      }

      if (!tail) {
        tail = head.clone().add(new THREE.Vector3(0, size.y * 0.08, 0));
      }

      const boneLength = Math.max(head.distanceTo(tail), 0.0001);
      const radius = computeBoneRadius(
        definition.name,
        Math.max(size.x, 0.0001),
        Math.max(size.z, 0.0001),
        Math.max(size.y, 0.0001),
        boneLength,
      );

      return {
        name: definition.name,
        head,
        tail,
        radius,
        influenceDistance: Math.max(radius * 2.35, boneLength * 0.9),
      };
    });
}

function getSideBias(boneName: string, pointX: number, centerX: number): number {
  if (boneName.startsWith('Left') && pointX < centerX) {
    return 0.18;
  }
  if (boneName.startsWith('Right') && pointX > centerX) {
    return 0.18;
  }
  return 1;
}

function computeEnvelopeWeight(
  point: THREE.Vector3,
  segment: BoneSegment,
  centerX: number,
): number {
  const { distance, projection } = distanceToBoneSegment(
    point,
    segment.head,
    segment.tail,
  );

  if (distance >= segment.influenceDistance) {
    return 0;
  }

  const normalizedDistance = 1 - distance / segment.influenceDistance;
  const projectionBoost = 0.8 + 0.2 * (1 - Math.abs(projection * 2 - 1));
  let weight = normalizedDistance * normalizedDistance * projectionBoost;
  weight *= getSideBias(segment.name, point.x, centerX);

  if (segment.name === 'Hips' || segment.name === 'Spine' || segment.name === 'Chest') {
    weight *= 1.1;
  } else if (segment.name.includes('Arm') || segment.name.includes('Shoulder')) {
    weight *= 1.05;
  }

  return weight;
}

function writeWeightData(
  normalizedWeights: WeightMap,
  boneIndexMap: Map<string, number>,
  skinIndices: Uint16Array,
  skinWeights: Float32Array,
  vertexIndex: number,
): void {
  const attributeIndex = vertexIndex * SKIN_ATTRIBUTE_SIZE;
  const weightedEntries = Object.entries(normalizedWeights);

  for (let slot = 0; slot < SKIN_ATTRIBUTE_SIZE; slot += 1) {
    const entry = weightedEntries[slot];
    if (!entry) {
      skinIndices[attributeIndex + slot] = 0;
      skinWeights[attributeIndex + slot] = 0;
      continue;
    }

    const [boneName, weight] = entry;
    skinIndices[attributeIndex + slot] = boneIndexMap.get(boneName) ?? 0;
    skinWeights[attributeIndex + slot] = weight;
  }
}

/**
 * Blender 리깅이 없는 메시에 대해 의류 형상 기반 스켈레톤과 거리 기반 가중치를 생성한다.
 */
export function createSimpleSkinning(mesh: THREE.Mesh): THREE.SkinnedMesh {
  const geometry = mesh.geometry.clone();
  alignGeometryForSkinning(geometry);
  geometry.computeBoundingBox();

  const boundingBox = geometry.boundingBox;
  if (!boundingBox) {
    throw new Error('메쉬 바운딩박스를 계산할 수 없습니다.');
  }

  const size = boundingBox.getSize(new THREE.Vector3());
  const center = boundingBox.getCenter(new THREE.Vector3());
  const boneDefinitions = buildGarmentBoneDefinitions(geometry);
  const bones = createBones(boneDefinitions);
  const skeleton = new THREE.Skeleton(bones);
  const boneIndexMap = buildBoneIndexMap(bones);
  const boneSegments = buildBoneSegments(boneDefinitions, size);

  const positionAttribute = geometry.getAttribute('position');
  if (!isPositionAttribute(positionAttribute)) {
    throw new Error('position 속성이 BufferAttribute 형식이 아닙니다.');
  }

  const vertexCount = positionAttribute.count;
  const skinIndices = new Uint16Array(vertexCount * SKIN_ATTRIBUTE_SIZE);
  const skinWeights = new Float32Array(vertexCount * SKIN_ATTRIBUTE_SIZE);
  const point = new THREE.Vector3();

  for (let index = 0; index < vertexCount; index += 1) {
    point.set(
      positionAttribute.getX(index),
      positionAttribute.getY(index),
      positionAttribute.getZ(index),
    );

    const weights: WeightMap = {};
    let nearestBoneName = 'Hips';
    let nearestDistance = Number.POSITIVE_INFINITY;

    boneSegments.forEach((segment) => {
      const { distance } = distanceToBoneSegment(point, segment.head, segment.tail);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestBoneName = segment.name;
      }

      const weight = computeEnvelopeWeight(point, segment, center.x);
      if (weight > 0) {
        weights[segment.name] = weight;
      }
    });

    const normalizedWeights = normalizeWeightMap(
      Object.keys(weights).length > 0 ? weights : { [nearestBoneName]: 1 },
    );

    writeWeightData(
      normalizedWeights,
      boneIndexMap,
      skinIndices,
      skinWeights,
      index,
    );
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const skinnedMesh = new THREE.SkinnedMesh(geometry, cloneMaterial(mesh.material));
  const rootBone = bones[0];
  skinnedMesh.name = `${mesh.name}_skinned`;
  skinnedMesh.position.copy(mesh.position);
  skinnedMesh.quaternion.copy(mesh.quaternion);
  skinnedMesh.scale.copy(mesh.scale);
  skinnedMesh.castShadow = mesh.castShadow;
  skinnedMesh.receiveShadow = mesh.receiveShadow;

  if (rootBone) {
    skinnedMesh.add(rootBone);
  }

  skinnedMesh.updateMatrixWorld(true);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);
  skinnedMesh.normalizeSkinWeights();

  return skinnedMesh;
}
