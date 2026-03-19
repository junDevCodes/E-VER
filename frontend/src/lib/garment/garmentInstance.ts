import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { normalizeBoneName } from '@/lib/pose/boneMapping';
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
  boundsCenter: THREE.Vector3;
  boundsSize: THREE.Vector3;
  hasBoneAnchors: boolean;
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

/**
 * 씬 계층에 있는 비균일 스케일 노드(예: body_world scale=0.01)를 찾아
 * 스케일을 geometry/bone/bindMatrix에 bake하고 노드 스케일을 1로 리셋한다.
 * SAM3Body 등 센티미터 단위 본 + 미터 단위 메쉬 모델에 대응한다.
 */
function bakeNonUnitScale(scene: THREE.Group): void {
  scene.updateMatrixWorld(true);

  const scaledNodes: { node: THREE.Object3D; sx: number; sy: number; sz: number }[] = [];

  // 비균일 스케일 노드를 먼저 수집한다 (순회 중 수정 방지)
  scene.traverse((node) => {
    const s = node.scale;
    const uniformScale = (s.x + s.y + s.z) / 3;
    if (Math.abs(uniformScale - 1) < 0.001) {
      return;
    }
    if (node instanceof THREE.SkinnedMesh || node instanceof THREE.Bone) {
      return;
    }
    scaledNodes.push({ node, sx: s.x, sy: s.y, sz: s.z });
  });

  for (const { node, sx, sy, sz } of scaledNodes) {
    const scaleMat = new THREE.Matrix4().makeScale(sx, sy, sz);

    node.traverse((child) => {
      if (child === node) {
        return;
      }

      // 자식 위치에 스케일 적용 (cm → m 변환)
      child.position.set(
        child.position.x * sx,
        child.position.y * sy,
        child.position.z * sz,
      );

      // SkinnedMesh의 bindMatrix에도 스케일 반영
      if (child instanceof THREE.SkinnedMesh) {
        child.bindMatrix.premultiply(scaleMat);
        child.bindMatrixInverse.copy(child.bindMatrix).invert();
      }
    });

    node.scale.set(1, 1, 1);
    node.updateMatrixWorld(true);
  }

  if (scaledNodes.length > 0) {
    console.info(
      `[bakeNonUnitScale] ${scaledNodes.length}개 스케일 노드 bake 완료:`,
      scaledNodes.map((n) => `${n.node.name ?? '(unnamed)'} scale=(${n.sx},${n.sy},${n.sz})`),
    );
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
        // 다양한 리깅 명명 규칙을 표준 이름으로 정규화하여 등록한다.
        const standardName = normalizeBoneName(bone.name);
        const namedBones = bones.get(standardName) ?? [];

        if (!namedBones.some((binding) => binding.bone === bone)) {
          namedBones.push(captureBoneBinding(bone));
        }

        bones.set(standardName, namedBones);

        // 원본 이름이 표준 이름과 다르면 원본 이름으로도 등록 (rebind 호환)
        if (standardName !== bone.name) {
          const originalBones = bones.get(bone.name) ?? [];
          if (!originalBones.some((binding) => binding.bone === bone)) {
            originalBones.push(captureBoneBinding(bone));
          }
          bones.set(bone.name, originalBones);
        }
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
        `[의류 인스턴스] 정점 ${totalVertices.toLocaleString()}개로 런타임 본 폴백을 건너뜁니다.`,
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
              namedBones.push(captureBoneBinding(bone));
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

function buildSharedAvatarSkeleton(
  mesh: THREE.SkinnedMesh,
  avatarBones: GarmentBoneBindingMap,
): THREE.Skeleton | null {
  const sharedBones: THREE.Bone[] = [];
  const fallbackBone = avatarBones.get('Hips')?.[0]?.bone;
  let unmatchedCount = 0;

  for (let index = 0; index < mesh.skeleton.bones.length; index += 1) {
    const garmentBone = mesh.skeleton.bones[index];
    // 원본 이름과 표준화 이름 모두 시도
    const standardName = normalizeBoneName(garmentBone.name);
    const avatarBone =
      avatarBones.get(garmentBone.name)?.[0]?.bone ??
      avatarBones.get(standardName)?.[0]?.bone;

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

  return new THREE.Skeleton(
    sharedBones,
    mesh.skeleton.boneInverses.map((inverse) => inverse.clone()),
  );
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

    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(sharedSkeleton, mesh.bindMatrix.clone());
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
