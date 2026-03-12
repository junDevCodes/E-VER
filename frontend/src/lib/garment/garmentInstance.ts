import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createSimpleSkinning } from '@/lib/rigging/simpleSkinning';

const SLEEVE_BONE_NAMES = [
  'LeftUpperArm',
  'LeftLowerArm',
  'RightUpperArm',
  'RightLowerArm',
] as const;
const RIGGED_SCENE_ROTATION_THRESHOLD = 1.35;
const MAX_SKINNING_VERTICES = 300000;

export interface GarmentInstance {
  scene: THREE.Group;
  skinnedMeshes: THREE.SkinnedMesh[];
  bones: GarmentBoneBindingMap;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
}

export interface GarmentBoneBinding {
  bone: THREE.Bone;
  restQuaternion: THREE.Quaternion;
  restScale: THREE.Vector3;
}

export type GarmentBoneBindingMap = Map<string, GarmentBoneBinding[]>;

export interface GarmentFitProfile {
  anchor: THREE.Vector3;
  shoulderCenter: THREE.Vector3;
  hipCenter: THREE.Vector3;
  referenceWidth: number;
  referenceTorsoHeight: number;
  boundsCenter: THREE.Vector3;
  boundsSize: THREE.Vector3;
  hasBoneAnchors: boolean;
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

    child.geometry.computeBoundingBox();
    if (!child.geometry.boundingBox) {
      return;
    }

    childBox.copy(child.geometry.boundingBox);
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
  const boundsCenter = boundingBox.getCenter(new THREE.Vector3());
  const boundsSize = boundingBox.getSize(new THREE.Vector3());
  const fallbackShoulderCenter = new THREE.Vector3(
    boundsCenter.x,
    boundingBox.min.y + boundsSize.y * 0.74,
    boundsCenter.z,
  );
  const fallbackHipCenter = new THREE.Vector3(
    boundsCenter.x,
    boundingBox.min.y + boundsSize.y * 0.42,
    boundsCenter.z,
  );
  const leftShoulderPosition = getFirstAvailableBonePosition(bones, [
    'LeftShoulder',
    'LeftUpperArm',
  ]);
  const rightShoulderPosition = getFirstAvailableBonePosition(bones, [
    'RightShoulder',
    'RightUpperArm',
  ]);
  const hipsPosition = getFirstAvailableBonePosition(bones, ['Hips']);
  const leftUpperLeg = getFirstAvailableBonePosition(bones, ['LeftUpperLeg']);
  const rightUpperLeg = getFirstAvailableBonePosition(bones, ['RightUpperLeg']);
  const leftShoulder =
    leftShoulderPosition ??
    fallbackShoulderCenter.clone().setX(boundsCenter.x + boundsSize.x * 0.18);
  const rightShoulder =
    rightShoulderPosition ??
    fallbackShoulderCenter.clone().setX(boundsCenter.x - boundsSize.x * 0.18);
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
    : Math.max(rawReferenceWidth, boundsSize.x * 0.3, fallbackWidth);
  const referenceTorsoHeight = hasBoneAnchors
    ? Math.max(rawReferenceTorsoHeight, 0.0001)
    : Math.max(rawReferenceTorsoHeight, boundsSize.y * 0.28, 0.0001);
  const anchor = hasBoneAnchors
    ? shoulderCenter.clone().add(hipCenter).multiplyScalar(0.5)
    : boundsCenter.clone();

  return {
    anchor,
    shoulderCenter,
    hipCenter,
    referenceWidth,
    referenceTorsoHeight,
    boundsCenter,
    boundsSize,
    hasBoneAnchors,
  };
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

export function createGarmentInstance(source: THREE.Object3D): GarmentInstance {
  const scene = cloneSkeleton(source) as THREE.Group;
  if (hasEmbeddedSkinning(scene)) {
    normalizeRiggedSceneOrientation(scene);
  }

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
      skinnedMeshes.push(child);
      child.skeleton.bones.forEach((bone) => {
        const namedBones = bones.get(bone.name) ?? [];

        if (!namedBones.some((binding) => binding.bone === bone)) {
          namedBones.push({
            bone,
            restQuaternion: bone.quaternion.clone(),
            restScale: bone.scale.clone(),
          });
        }

        bones.set(bone.name, namedBones);
      });
    }
  });

  if (skinnedMeshes.length === 0) {
    const totalVertices = countTotalVertices(scene);

    if (shouldUseStaticMeshMode(totalVertices)) {
      console.info(
        `[의류 인스턴스] 정점 ${totalVertices.toLocaleString()}개로 정적 메쉬 모드를 유지합니다.`,
      );
    } else {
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
            const namedBones = bones.get(bone.name) ?? [];

            if (!namedBones.some((binding) => binding.bone === bone)) {
              namedBones.push({
                bone,
                restQuaternion: bone.quaternion.clone(),
                restScale: bone.scale.clone(),
              });
            }

            bones.set(bone.name, namedBones);
          });

          console.info(
            `[의류 인스턴스] 자동 스키닝 적용 완료: ${mesh.name || '(unnamed)'} / 본 ${skinned.skeleton.bones.length}개`,
          );
        } catch (error) {
          console.warn(
            '[의류 인스턴스] 자동 스키닝에 실패해 정적 메쉬 모드로 유지합니다.',
            error,
          );
        }
      }
    }
  }

  return { scene, skinnedMeshes, bones, materials, geometries };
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
