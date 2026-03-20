import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

import {
  applyFitProfileAlignment,
  applyBoneRotation,
  applySleeveScale,
  computeGarmentFitProfile,
  computeGarmentReferenceWidth,
  createGarmentInstance,
  disposeGarmentInstance,
  rebindSkinnedMeshesToAvatar,
  resetBoneRotations,
  shouldUseStaticMeshMode,
} from '@/lib/garment/garmentInstance';

function createSkinnedScene(
  geometry: THREE.BufferGeometry = new THREE.BoxGeometry(2, 4, 1),
): THREE.Group {
  const scene = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.SkinnedMesh(geometry, material);
  const bone = new THREE.Bone();
  bone.name = 'LeftUpperArm';
  bone.quaternion.setFromEuler(new THREE.Euler(0.2, 0.1, -0.15));
  bone.scale.set(1.1, 0.9, 1.05);

  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  scene.add(mesh);

  return scene;
}

function createBone(
  name: string,
  position: [number, number, number],
): THREE.Bone {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(...position);
  return bone;
}

function createNumberedHumanoidSkinnedScene(): {
  scene: THREE.Group;
  boneIndexByName: Map<string, number>;
} {
  const scene = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(6, 8, 2), material);
  const bone0 = createBone('bone_0', [0, -1.4, 0]);
  const bone1 = createBone('bone_1', [0, 1.0, 0]);
  const bone2 = createBone('bone_2', [0, 0.9, 0]);
  const bone3 = createBone('bone_3', [0, 0.9, 0]);
  const bone4 = createBone('bone_4', [0, 0.5, 0]);
  const bone5 = createBone('bone_5', [0, 0.45, 0]);
  const bone6 = createBone('bone_6', [0.55, 0.1, 0]);
  const bone7 = createBone('bone_7', [0.8, 0.05, 0]);
  const bone8 = createBone('bone_8', [0.75, -0.05, 0]);
  const bone9 = createBone('bone_9', [0.55, -0.05, 0]);
  const bone10 = createBone('bone_10', [0.25, -0.05, 0]);
  const bone25 = createBone('bone_25', [-0.55, 0.1, 0]);
  const bone26 = createBone('bone_26', [-0.8, 0.05, 0]);
  const bone27 = createBone('bone_27', [-0.75, -0.05, 0]);
  const bone28 = createBone('bone_28', [-0.55, -0.05, 0]);
  const bone44 = createBone('bone_44', [0.35, -1.1, 0]);
  const bone45 = createBone('bone_45', [0, -1.15, 0]);
  const bone46 = createBone('bone_46', [0.05, -0.35, 0.15]);
  const bone48 = createBone('bone_48', [-0.35, -1.1, 0]);
  const bone49 = createBone('bone_49', [0, -1.15, 0]);
  const bone50 = createBone('bone_50', [-0.05, -0.35, 0.15]);

  bone0.add(bone1, bone44, bone48);
  bone1.add(bone2);
  bone2.add(bone3);
  bone3.add(bone4, bone6, bone25);
  bone4.add(bone5);
  bone6.add(bone7);
  bone7.add(bone8);
  bone8.add(bone9);
  bone9.add(bone10);
  bone25.add(bone26);
  bone26.add(bone27);
  bone27.add(bone28);
  bone44.add(bone45);
  bone45.add(bone46);
  bone48.add(bone49);
  bone49.add(bone50);

  const skeletonBones = [
    bone0,
    bone1,
    bone2,
    bone3,
    bone4,
    bone5,
    bone6,
    bone7,
    bone8,
    bone9,
    bone10,
    bone25,
    bone26,
    bone27,
    bone28,
    bone44,
    bone45,
    bone46,
    bone48,
    bone49,
    bone50,
  ];
  const boneIndexByName = new Map(
    skeletonBones.map((bone, index) => [bone.name, index] as const),
  );

  mesh.add(bone0);
  mesh.bind(new THREE.Skeleton(skeletonBones));
  scene.add(mesh);

  return { scene, boneIndexByName };
}

function createFitProfileScene(): THREE.Group {
  const scene = new THREE.Group();
  const mesh = new THREE.SkinnedMesh(
    new THREE.BoxGeometry(8, 8, 2),
    new THREE.MeshBasicMaterial(),
  );
  const hips = new THREE.Bone();
  const leftShoulder = new THREE.Bone();
  const rightShoulder = new THREE.Bone();

  hips.name = 'Hips';
  hips.position.set(0, -1.6, 0);
  leftShoulder.name = 'LeftShoulder';
  leftShoulder.position.set(1.25, 1.55, 0);
  rightShoulder.name = 'RightShoulder';
  rightShoulder.position.set(-1.25, 1.55, 0);

  mesh.add(hips);
  mesh.add(leftShoulder);
  mesh.add(rightShoulder);
  mesh.bind(new THREE.Skeleton([hips, leftShoulder, rightShoulder]));
  scene.add(mesh);

  return scene;
}

function createSkinWeightedGeometry(
  geometry: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const skinIndices = new Uint16Array(position.count * 4);
  const skinWeights = new Float32Array(position.count * 4);

  for (let index = 0; index < position.count; index += 1) {
    skinIndices[index * 4] = 0;
    skinWeights[index * 4] = 1;
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  return geometry;
}

function createTranslatedSkinnedBoundsScene(): THREE.Group {
  const scene = new THREE.Group();
  const geometry = createSkinWeightedGeometry(new THREE.BoxGeometry(2, 2, 2));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  const hips = new THREE.Bone();

  hips.name = 'Hips';
  mesh.add(hips);
  mesh.bind(new THREE.Skeleton([hips]));
  hips.position.set(0, 5, 0);
  hips.updateWorldMatrix(true, false);
  scene.add(mesh);

  return scene;
}

function createAvatarBoneBindings(
  boneNames: string[],
): Map<string, Array<{ bone: THREE.Bone; restQuaternion: THREE.Quaternion; restScale: THREE.Vector3 }>> {
  const bindings = new Map<
    string,
    Array<{ bone: THREE.Bone; restQuaternion: THREE.Quaternion; restScale: THREE.Vector3 }>
  >();

  boneNames.forEach((boneName) => {
    const bone = new THREE.Bone();
    bone.name = boneName;
    bindings.set(boneName, [
      {
        bone,
        restQuaternion: bone.quaternion.clone(),
        restScale: bone.scale.clone(),
      },
    ]);
  });

  return bindings;
}

describe('garmentInstance', () => {
  it('정적 메쉬 모드 전환 조건을 판단해야 한다', () => {
    expect(shouldUseStaticMeshMode(300001)).toBe(true);
    expect(shouldUseStaticMeshMode(1200)).toBe(false);
  });

  it('기준 폭 계산은 z축으로 긴 자산도 반영해야 한다', () => {
    const scene = new THREE.Group();
    scene.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(1, 4, 5),
        new THREE.MeshBasicMaterial(),
      ),
    );

    expect(computeGarmentReferenceWidth(scene)).toBeCloseTo(5);
  });

  it('rigged 의류가 옆으로 누워 있으면 루트 방향을 바로잡아야 한다', () => {
    const instance = createGarmentInstance(
      createSkinnedScene(new THREE.BoxGeometry(1, 4, 5)),
    );

    expect(instance.scene.rotation.y).toBeCloseTo(-Math.PI / 2);
  });

  it('스키닝된 의류 인스턴스는 rest pose와 본 정보를 수집해야 한다', () => {
    const instance = createGarmentInstance(createSkinnedScene());
    const leftUpperArmBindings = instance.bones.get('LeftUpperArm');

    expect(instance.skinnedMeshes).toHaveLength(1);
    expect(leftUpperArmBindings).toHaveLength(1);
    expect(leftUpperArmBindings?.[0].restQuaternion.x).not.toBe(0);

    applySleeveScale(instance.bones, 1.4);
    expect(leftUpperArmBindings?.[0].bone.scale.y).toBeCloseTo(0.9 * 1.4);
  });

  it('명시적 폴백이 없으면 일반 메시에 런타임 본 생성을 적용하지 않아야 한다', () => {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));

    const instance = createGarmentInstance(scene);

    expect(instance.skinnedMeshes).toHaveLength(0);
    expect(instance.bones.size).toBe(0);
  });

  it('번호형 휴머노이드 리그도 표준 별칭을 추론해 착의 대상으로 승격해야 한다', () => {
    const { scene } = createNumberedHumanoidSkinnedScene();
    const instance = createGarmentInstance(scene);

    expect(instance.skinnedMeshes).toHaveLength(1);
    expect(instance.bones.get('Hips')?.length ?? 0).toBeGreaterThan(0);
    expect(instance.bones.get('Chest')?.length ?? 0).toBeGreaterThan(0);
    expect(instance.bones.get('LeftUpperArm')?.length ?? 0).toBeGreaterThan(0);
    expect(instance.bones.get('LeftLowerArm')?.length ?? 0).toBeGreaterThan(0);
    expect(instance.bones.get('LeftHand')).toHaveLength(2);
    expect(instance.bones.get('RightUpperArm')?.length ?? 0).toBeGreaterThan(0);
    expect(instance.bones.get('LeftUpperLeg')?.length ?? 0).toBeGreaterThan(0);
  });

  it('본 기준점이 있으면 박스 외곽 대신 본 간격으로 기준 폭을 잡아야 한다', () => {
    const instance = createGarmentInstance(createFitProfileScene());
    const fitProfile = computeGarmentFitProfile(instance.scene, instance.bones);

    expect(fitProfile.hasBoneAnchors).toBe(true);
    expect(fitProfile.referenceWidth).toBeCloseTo(2.5, 1);
    expect(fitProfile.shoulderCenter.y).toBeGreaterThan(fitProfile.anchor.y);
    expect(fitProfile.hipCenter.y).toBeLessThan(fitProfile.anchor.y);
  });

  it('fit profile bounds는 본 기준 torso 구간으로 줄여 계산해야 한다', () => {
    const instance = createGarmentInstance(createFitProfileScene());
    const fitProfile = computeGarmentFitProfile(instance.scene, instance.bones);

    expect(fitProfile.boundsSize.y).toBeCloseTo(3.15, 2);
    expect(fitProfile.boundsCenter.y).toBeCloseTo(-0.025, 2);
  });

  it('스킨드 메시 바운드는 본 변형 후 실제 표면 기준으로 계산해야 한다', () => {
    const instance = createGarmentInstance(createTranslatedSkinnedBoundsScene());
    const fitProfile = computeGarmentFitProfile(instance.scene, instance.bones);

    expect(fitProfile.boundsCenter.y).toBeCloseTo(5, 1);
    expect(fitProfile.anchor.y).toBeCloseTo(5, 1);
  });

  it('의류 fit profile을 아바타 torso 기준으로 정렬해야 한다', () => {
    const garmentRoot = new THREE.Group();
    const aligned = applyFitProfileAlignment(
      {
        anchor: new THREE.Vector3(0, 1, 0),
        shoulderCenter: new THREE.Vector3(0, 2, 0),
        hipCenter: new THREE.Vector3(0, 0, 0),
        referenceWidth: 2,
        referenceTorsoHeight: 4,
        trackingHeight: 8,
        boundsCenter: new THREE.Vector3(),
        boundsSize: new THREE.Vector3(2, 4, 1),
        hasBoneAnchors: true,
      },
      {
        anchor: new THREE.Vector3(0, 2, 0),
        shoulderCenter: new THREE.Vector3(0, 4, 0),
        hipCenter: new THREE.Vector3(0, 0, 0),
        referenceWidth: 4,
        referenceTorsoHeight: 8,
        trackingHeight: 10,
        boundsCenter: new THREE.Vector3(),
        boundsSize: new THREE.Vector3(4, 8, 2),
        hasBoneAnchors: true,
      },
      garmentRoot,
      {
        scaleMultiplier: 1.03,
      },
    );

    expect(aligned).toBe(true);
    expect(garmentRoot.scale.x).toBeCloseTo(2.06);
    expect(garmentRoot.scale.y).toBeCloseTo(2.06);
    expect(garmentRoot.scale.z).toBeCloseTo(2.06);
    expect(garmentRoot.position.x).toBeCloseTo(0);
    expect(garmentRoot.position.y).toBeCloseTo(-0.06);
    expect(garmentRoot.position.z).toBeCloseTo(0);
  });

  it('아바타보다 지나치게 작은 의류는 최소 착의 크기까지 강제로 확대해야 한다', () => {
    const garmentRoot = new THREE.Group();
    const aligned = applyFitProfileAlignment(
      {
        anchor: new THREE.Vector3(0, 1, 0),
        shoulderCenter: new THREE.Vector3(0, 2, 0),
        hipCenter: new THREE.Vector3(0, 0, 0),
        referenceWidth: 4,
        referenceTorsoHeight: 6,
        trackingHeight: 8,
        boundsCenter: new THREE.Vector3(),
        boundsSize: new THREE.Vector3(1, 2, 0.5),
        hasBoneAnchors: true,
      },
      {
        anchor: new THREE.Vector3(0, 2, 0),
        shoulderCenter: new THREE.Vector3(0, 4, 0),
        hipCenter: new THREE.Vector3(0, 0, 0),
        referenceWidth: 4,
        referenceTorsoHeight: 6,
        trackingHeight: 10,
        boundsCenter: new THREE.Vector3(),
        boundsSize: new THREE.Vector3(4, 8, 1.2),
        hasBoneAnchors: true,
      },
      garmentRoot,
    );

    expect(aligned).toBe(true);
    expect(garmentRoot.scale.x).toBeCloseTo(4);
    expect(garmentRoot.scale.y).toBeCloseTo(4);
    expect(garmentRoot.scale.z).toBeCloseTo(4);
    expect(garmentRoot.position.y).toBeCloseTo(-2);
  });

  it('rest pose 위에 delta 회전을 합성하고 다시 복원해야 한다', () => {
    const instance = createGarmentInstance(createSkinnedScene());
    const leftUpperArmBindings = instance.bones.get('LeftUpperArm');

    expect(leftUpperArmBindings).toHaveLength(1);
    if (!leftUpperArmBindings) {
      throw new Error('LeftUpperArm binding이 필요합니다.');
    }

    const initialQuaternion = leftUpperArmBindings[0].bone.quaternion.clone();
    applyBoneRotation(
      leftUpperArmBindings,
      new THREE.Euler(0.3, -0.1, 0.2),
      new THREE.Quaternion(),
    );

    expect(leftUpperArmBindings[0].bone.quaternion.equals(initialQuaternion)).toBe(false);

    resetBoneRotations(instance.bones);
    expect(leftUpperArmBindings[0].bone.quaternion.equals(initialQuaternion)).toBe(true);
  });

  it('의류를 아바타 스켈레톤으로 재바인딩해야 한다', () => {
    const instance = createGarmentInstance(createFitProfileScene());
    const avatarBone = new THREE.Bone();
    avatarBone.name = 'Hips';
    const avatarBones = new Map([
      [
        'Hips',
        [
          {
            bone: avatarBone,
            restQuaternion: avatarBone.quaternion.clone(),
            restScale: avatarBone.scale.clone(),
          },
        ],
      ],
      [
        'LeftShoulder',
        [
          {
            bone: Object.assign(new THREE.Bone(), { name: 'LeftShoulder' }),
            restQuaternion: new THREE.Quaternion(),
            restScale: new THREE.Vector3(1, 1, 1),
          },
        ],
      ],
      [
        'RightShoulder',
        [
          {
            bone: Object.assign(new THREE.Bone(), { name: 'RightShoulder' }),
            restQuaternion: new THREE.Quaternion(),
            restScale: new THREE.Vector3(1, 1, 1),
          },
        ],
      ],
    ]);

    const reboundCount = rebindSkinnedMeshesToAvatar(
      instance.skinnedMeshes,
      avatarBones,
    );

    expect(reboundCount).toBe(1);
    expect(instance.skinnedMeshes[0].bindMode).toBe(THREE.DetachedBindMode);
    expect(instance.skinnedMeshes[0].skeleton.bones[0]).toBe(avatarBone);
  });

  it('번호형 보조 본도 가까운 팔/손 본으로 재바인딩해야 한다', () => {
    const { scene, boneIndexByName } = createNumberedHumanoidSkinnedScene();
    const instance = createGarmentInstance(scene);
    const avatarBones = createAvatarBoneBindings([
      'Hips',
      'Spine',
      'Chest',
      'Neck',
      'Head',
      'LeftShoulder',
      'LeftUpperArm',
      'LeftLowerArm',
      'LeftHand',
      'RightShoulder',
      'RightUpperArm',
      'RightLowerArm',
      'RightHand',
      'LeftUpperLeg',
      'LeftLowerLeg',
      'LeftFoot',
      'RightUpperLeg',
      'RightLowerLeg',
      'RightFoot',
    ]);

    const reboundCount = rebindSkinnedMeshesToAvatar(instance.skinnedMeshes, avatarBones);
    const mesh = instance.skinnedMeshes[0];
    const leftUpperArmBone = avatarBones.get('LeftUpperArm')?.[0]?.bone;
    const leftLowerArmBone = avatarBones.get('LeftLowerArm')?.[0]?.bone;
    const leftHandBone = avatarBones.get('LeftHand')?.[0]?.bone;

    expect(reboundCount).toBe(1);
    expect(mesh.skeleton.bones[boneIndexByName.get('bone_7') ?? -1]).toBe(leftUpperArmBone);
    expect(mesh.skeleton.bones[boneIndexByName.get('bone_8') ?? -1]).toBe(leftLowerArmBone);
    expect(mesh.skeleton.bones[boneIndexByName.get('bone_10') ?? -1]).toBe(leftHandBone);
  });

  it('재바인딩은 정렬된 의류의 현재 월드 행렬을 bindMatrix로 사용해야 한다', () => {
    const instance = createGarmentInstance(createFitProfileScene());
    const garmentRoot = new THREE.Group();
    garmentRoot.position.set(0.3, 1.2, -0.4);
    garmentRoot.scale.set(1.8, 1.7, 1.9);
    garmentRoot.add(instance.scene);
    garmentRoot.updateMatrixWorld(true);

    const avatarRoot = new THREE.Group();
    avatarRoot.scale.setScalar(0.01);
    const avatarBone = new THREE.Bone();
    avatarBone.name = 'Hips';
    avatarRoot.add(avatarBone);
    avatarRoot.updateMatrixWorld(true);

    const avatarBones = new Map([
      [
        'Hips',
        [
          {
            bone: avatarBone,
            restQuaternion: avatarBone.quaternion.clone(),
            restScale: avatarBone.scale.clone(),
          },
        ],
      ],
    ]);

    const mesh = instance.skinnedMeshes[0];
    const expectedBindMatrix = mesh.matrixWorld.clone();
    const reboundCount = rebindSkinnedMeshesToAvatar(instance.skinnedMeshes, avatarBones);

    expect(reboundCount).toBe(1);
    expect(mesh.bindMatrix.equals(expectedBindMatrix)).toBe(true);
    expect(mesh.skeleton.boneInverses[0].equals(avatarBone.matrixWorld.clone().invert())).toBe(true);
  });

  it('인스턴스 정리 시 머티리얼과 지오메트리를 해제해야 한다', () => {
    const instance = createGarmentInstance(createSkinnedScene());
    const materialDispose = vi.spyOn(instance.materials[0], 'dispose');
    const geometryDispose = vi.spyOn(instance.geometries[0], 'dispose');

    disposeGarmentInstance(instance);

    expect(materialDispose).toHaveBeenCalled();
    expect(geometryDispose).toHaveBeenCalled();
  });
});
