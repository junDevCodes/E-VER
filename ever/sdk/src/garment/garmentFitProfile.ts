import * as THREE from "three";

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

export function captureBoneBinding(bone: THREE.Bone): GarmentBoneBinding {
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
    if (child.name.startsWith("Collision") || !child.visible) {
      return;
    }

    const hasSkinAttributes =
      child.geometry.getAttribute("skinIndex") &&
      child.geometry.getAttribute("skinWeight");

    if (child instanceof THREE.SkinnedMesh && hasSkinAttributes) {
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
  const leftShoulderPosition = getFirstAvailableBonePosition(bones, [
    "LeftUpperArm",
    "LeftShoulder",
  ]);
  const rightShoulderPosition = getFirstAvailableBonePosition(bones, [
    "RightUpperArm",
    "RightShoulder",
  ]);
  const hipsPosition = getFirstAvailableBonePosition(bones, ["Hips"]);
  const leftUpperLeg = getFirstAvailableBonePosition(bones, ["LeftUpperLeg"]);
  const rightUpperLeg = getFirstAvailableBonePosition(bones, ["RightUpperLeg"]);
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

export function resetBoneRotations(bones: GarmentBoneBindingMap): void {
  for (const boneBindings of bones.values()) {
    boneBindings.forEach(({ bone, restQuaternion, restScale }) => {
      bone.quaternion.copy(restQuaternion);
      bone.scale.copy(restScale);
    });
  }
}
