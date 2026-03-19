import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

import {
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

  it('본 기준점이 있으면 박스 외곽 대신 본 간격으로 기준 폭을 잡아야 한다', () => {
    const instance = createGarmentInstance(createFitProfileScene());
    const fitProfile = computeGarmentFitProfile(instance.scene, instance.bones);

    expect(fitProfile.hasBoneAnchors).toBe(true);
    expect(fitProfile.referenceWidth).toBeCloseTo(2.5, 1);
    expect(fitProfile.shoulderCenter.y).toBeGreaterThan(fitProfile.anchor.y);
    expect(fitProfile.hipCenter.y).toBeLessThan(fitProfile.anchor.y);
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

  it('인스턴스 정리 시 머티리얼과 지오메트리를 해제해야 한다', () => {
    const instance = createGarmentInstance(createSkinnedScene());
    const materialDispose = vi.spyOn(instance.materials[0], 'dispose');
    const geometryDispose = vi.spyOn(instance.geometries[0], 'dispose');

    disposeGarmentInstance(instance);

    expect(materialDispose).toHaveBeenCalled();
    expect(geometryDispose).toHaveBeenCalled();
  });
});
