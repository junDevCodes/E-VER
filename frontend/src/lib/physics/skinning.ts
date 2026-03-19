import * as THREE from 'three';

export type NumericAttribute =
  | THREE.BufferAttribute
  | THREE.InterleavedBufferAttribute;

function addScaledMatrix(
  target: THREE.Matrix4,
  source: THREE.Matrix4,
  scale: number,
): void {
  const targetElements = target.elements;
  const sourceElements = source.elements;

  for (let index = 0; index < 16; index += 1) {
    targetElements[index] += sourceElements[index] * scale;
  }
}

function scaleMatrix(target: THREE.Matrix4, scale: number): void {
  const elements = target.elements;

  for (let index = 0; index < 16; index += 1) {
    elements[index] *= scale;
  }
}

export function isNumericAttribute(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
): attribute is NumericAttribute {
  return (
    attribute instanceof THREE.BufferAttribute ||
    attribute instanceof THREE.InterleavedBufferAttribute
  );
}

export function getAttributeComponent(
  attribute: NumericAttribute,
  index: number,
  component: 0 | 1 | 2 | 3,
): number {
  switch (component) {
    case 0:
      return attribute.getX(index);
    case 1:
      return attribute.getY(index);
    case 2:
      return attribute.getZ(index);
    default:
      return attribute.getW(index);
  }
}

function buildWeightedBoneMatrix(
  mesh: THREE.SkinnedMesh,
  index: number,
  target: THREE.Matrix4,
  boneMatrix: THREE.Matrix4,
): boolean {
  const skinIndex = mesh.geometry.getAttribute('skinIndex');
  const skinWeight = mesh.geometry.getAttribute('skinWeight');

  if (!isNumericAttribute(skinIndex) || !isNumericAttribute(skinWeight)) {
    return false;
  }

  target.elements.fill(0);
  let totalWeight = 0;

  for (let slot = 0 as 0 | 1 | 2 | 3; slot < 4; slot += 1) {
    const weight = getAttributeComponent(skinWeight, index, slot);
    if (weight <= 0) {
      continue;
    }

    const boneIndex = Math.trunc(getAttributeComponent(skinIndex, index, slot));
    const bone = mesh.skeleton.bones[boneIndex];
    const inverse = mesh.skeleton.boneInverses[boneIndex];

    if (!bone || !inverse) {
      continue;
    }

    boneMatrix.multiplyMatrices(bone.matrixWorld, inverse);
    addScaledMatrix(target, boneMatrix, weight);
    totalWeight += weight;
  }

  if (totalWeight <= 0) {
    return false;
  }

  if (Math.abs(totalWeight - 1) > 1e-5) {
    scaleMatrix(target, 1 / totalWeight);
  }

  return true;
}

/**
 * 바인드 공간 정점을 현재 스키닝이 반영된 메시 로컬 공간으로 변환한다.
 */
export function applyCurrentSkinningToVertex(
  mesh: THREE.SkinnedMesh,
  index: number,
  sourceBindPosition: THREE.Vector3,
  target: THREE.Vector3,
  weightedBoneMatrix: THREE.Matrix4,
  boneMatrix: THREE.Matrix4,
): THREE.Vector3 {
  if (!buildWeightedBoneMatrix(mesh, index, weightedBoneMatrix, boneMatrix)) {
    return target.copy(sourceBindPosition);
  }

  return target
    .copy(sourceBindPosition)
    .applyMatrix4(mesh.bindMatrix)
    .applyMatrix4(weightedBoneMatrix)
    .applyMatrix4(mesh.bindMatrixInverse);
}

/**
 * 현재 스키닝 결과 공간의 정점을 다시 바인드 공간 정점으로 역변환한다.
 */
export function inverseSkinnedPositionToBind(
  mesh: THREE.SkinnedMesh,
  index: number,
  simulatedLocalPosition: THREE.Vector3,
  target: THREE.Vector3,
  weightedBoneMatrix: THREE.Matrix4,
  boneMatrix: THREE.Matrix4,
  inverseMatrix: THREE.Matrix4,
): THREE.Vector3 {
  if (!buildWeightedBoneMatrix(mesh, index, weightedBoneMatrix, boneMatrix)) {
    return target.copy(simulatedLocalPosition);
  }

  inverseMatrix
    .copy(weightedBoneMatrix)
    .premultiply(mesh.bindMatrixInverse)
    .multiply(mesh.bindMatrix);

  if (Math.abs(inverseMatrix.determinant()) < 1e-8) {
    return target.copy(simulatedLocalPosition);
  }

  return target.copy(simulatedLocalPosition).applyMatrix4(inverseMatrix.invert());
}

/**
 * 메시의 월드 스케일 평균값을 반환한다.
 */
export function getAverageWorldScale(
  object: THREE.Object3D,
  target: THREE.Vector3,
): number {
  object.getWorldScale(target);

  return (
    (Math.abs(target.x) + Math.abs(target.y) + Math.abs(target.z)) / 3 || 1
  );
}
