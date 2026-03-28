import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createVRMCompat } from '@/lib/ar/avatar/VRMCompat';
import { createGarmentInstance } from '@/lib/ar/garment/garmentInstance';

function createBone(
  name: string,
  position: [number, number, number],
): THREE.Bone {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(...position);
  return bone;
}

function createFingerChain(
  baseName: string,
  startIndex: number,
  handBone: THREE.Bone,
  offsetX: number,
): THREE.Bone[] {
  const first = createBone(`${baseName}_${startIndex}`, [offsetX, 0.08, 0]);
  const second = createBone(`${baseName}_${startIndex + 1}`, [0.08, 0.06, 0]);
  handBone.add(first);
  first.add(second);
  return [first, second];
}

function createLegacyNumberedScene(): THREE.Group {
  const scene = new THREE.Group();
  const mesh = new THREE.SkinnedMesh(
    new THREE.BoxGeometry(6, 8, 2),
    new THREE.MeshBasicMaterial(),
  );

  const bone0 = createBone('bone_0', [0, 0, 0]);
  const bone1 = createBone('bone_1', [0, 1.1, 0]);
  const bone2 = createBone('bone_2', [0, 0.9, 0]);
  const bone3 = createBone('bone_3', [0, 0.85, 0]);
  const bone4 = createBone('bone_4', [0, 0.55, 0]);
  const bone5 = createBone('bone_5', [0, 0.45, 0]);

  const bone6 = createBone('bone_6', [0.62, 0.28, 0]);
  const bone7 = createBone('bone_7', [0.82, 0.02, 0]);
  const bone8 = createBone('bone_8', [0.8, -0.08, 0]);
  const bone9 = createBone('bone_9', [0.65, -0.02, 0.02]);

  const bone25 = createBone('bone_25', [-0.62, 0.28, 0]);
  const bone26 = createBone('bone_26', [-0.82, 0.02, 0]);
  const bone27 = createBone('bone_27', [-0.8, -0.08, 0]);
  const bone28 = createBone('bone_28', [-0.65, -0.02, 0.02]);

  const bone44 = createBone('bone_44', [0.34, -0.86, 0]);
  const bone45 = createBone('bone_45', [0, -1.02, 0]);
  const bone46 = createBone('bone_46', [0, -0.96, 0.08]);
  const bone47 = createBone('bone_47', [0, -0.34, 0.14]);

  const bone48 = createBone('bone_48', [-0.34, -0.86, 0]);
  const bone49 = createBone('bone_49', [0, -1.02, 0]);
  const bone50 = createBone('bone_50', [0, -0.96, 0.08]);
  const bone51 = createBone('bone_51', [0, -0.34, 0.14]);

  bone0.add(bone1, bone44, bone48);
  bone1.add(bone2);
  bone2.add(bone3);
  bone3.add(bone4, bone6, bone25);
  bone4.add(bone5);

  bone6.add(bone7);
  bone7.add(bone8);
  bone8.add(bone9);
  bone25.add(bone26);
  bone26.add(bone27);
  bone27.add(bone28);

  const leftFingers = [
    ...createFingerChain('bone', 10, bone9, 0.1),
    ...createFingerChain('bone', 13, bone9, 0.04),
    ...createFingerChain('bone', 16, bone9, -0.02),
  ];
  const rightFingers = [
    ...createFingerChain('bone', 29, bone28, -0.1),
    ...createFingerChain('bone', 32, bone28, -0.04),
    ...createFingerChain('bone', 35, bone28, 0.02),
  ];

  bone44.add(bone45);
  bone45.add(bone46);
  bone46.add(bone47);

  bone48.add(bone49);
  bone49.add(bone50);
  bone50.add(bone51);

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
    bone25,
    bone26,
    bone27,
    bone28,
    bone44,
    bone45,
    bone46,
    bone47,
    bone48,
    bone49,
    bone50,
    bone51,
    ...leftFingers,
    ...rightFingers,
  ];
  mesh.add(bone0);
  mesh.bind(new THREE.Skeleton(skeletonBones));
  scene.add(mesh);
  scene.updateMatrixWorld(true);

  return scene;
}

function createSizeRiggingScene(): THREE.Group {
  const scene = new THREE.Group();
  const mesh = new THREE.SkinnedMesh(
    new THREE.BoxGeometry(6, 8, 2),
    new THREE.MeshBasicMaterial(),
  );

  const bone0 = createBone('bone_0', [0, 0, 0]);
  const bone1 = createBone('bone_1', [0, 1.1, 0]);
  const bone2 = createBone('bone_2', [0, 0.92, 0]);
  const bone3 = createBone('bone_3', [0, 0.88, 0]);
  const bone4 = createBone('bone_4', [0, 0.58, 0]);
  const bone5 = createBone('bone_5', [0, 0.46, 0]);

  const bone6 = createBone('bone_6', [0.62, 0.28, 0]);
  const bone7 = createBone('bone_7', [0.82, 0.02, 0]);
  const bone8 = createBone('bone_8', [0.82, -0.08, 0]);
  const bone9 = createBone('bone_9', [0.64, -0.02, 0.02]);
  const bone25 = createBone('bone_25', [0.16, 0.04, 0.12]);

  const bone26 = createBone('bone_26', [-0.62, 0.28, 0]);
  const bone27 = createBone('bone_27', [-0.82, 0.02, 0]);
  const bone28 = createBone('bone_28', [-0.82, -0.08, 0]);
  const bone29 = createBone('bone_29', [-0.64, -0.02, 0.02]);
  const bone45 = createBone('bone_45', [-0.16, 0.04, 0.12]);

  const bone46 = createBone('bone_46', [0.34, -0.86, 0]);
  const bone47 = createBone('bone_47', [0, -1.02, 0]);
  const bone48 = createBone('bone_48', [0, -0.96, 0.08]);
  const bone49 = createBone('bone_49', [0, -0.34, 0.14]);

  const bone50 = createBone('bone_50', [-0.34, -0.86, 0]);
  const bone51 = createBone('bone_51', [0, -1.02, 0]);
  const bone52 = createBone('bone_52', [0, -0.96, 0.08]);
  const bone53 = createBone('bone_53', [0, -0.34, 0.14]);

  bone0.add(bone1, bone46, bone50);
  bone1.add(bone2);
  bone2.add(bone3);
  bone3.add(bone4, bone6, bone26);
  bone4.add(bone5);

  bone6.add(bone7);
  bone7.add(bone8);
  bone8.add(bone9, bone25);

  bone26.add(bone27);
  bone27.add(bone28);
  bone28.add(bone29, bone45);

  const leftFingers = [
    ...createFingerChain('bone', 10, bone9, 0.1),
    ...createFingerChain('bone', 13, bone9, 0.04),
    ...createFingerChain('bone', 16, bone9, -0.02),
  ];
  const rightFingers = [
    ...createFingerChain('bone', 30, bone29, -0.1),
    ...createFingerChain('bone', 33, bone29, -0.04),
    ...createFingerChain('bone', 36, bone29, 0.02),
  ];

  bone46.add(bone47);
  bone47.add(bone48);
  bone48.add(bone49);

  bone50.add(bone51);
  bone51.add(bone52);
  bone52.add(bone53);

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
    bone25,
    bone26,
    bone27,
    bone28,
    bone29,
    bone45,
    bone46,
    bone47,
    bone48,
    bone49,
    bone50,
    bone51,
    bone52,
    bone53,
    ...leftFingers,
    ...rightFingers,
  ];
  mesh.add(bone0);
  mesh.bind(new THREE.Skeleton(skeletonBones));
  scene.add(mesh);
  scene.updateMatrixWorld(true);

  return scene;
}

function getBindingBoneNames(
  instance: ReturnType<typeof createGarmentInstance>,
  boneName: string,
): string[] {
  return (instance.bones.get(boneName) ?? []).map(({ bone }) => bone.name);
}

describe('numberedBoneAliases', () => {
  it('legacy numbered rig는 기존 팔/다리 체인을 유지해야 한다', () => {
    const scene = createLegacyNumberedScene();
    const compat = createVRMCompat(scene, null);
    const instance = createGarmentInstance(scene);

    expect(compat.getNormalizedBoneNode('rightShoulder')?.name).toBe('bone_25');
    expect(compat.getNormalizedBoneNode('leftUpperLeg')?.name).toBe('bone_44');
    expect(getBindingBoneNames(instance, 'RightShoulder')).toContain('bone_25');
    expect(getBindingBoneNames(instance, 'LeftUpperLeg')).toContain('bone_44');
  });

  it('sizeRigging numbered rig는 helper 본을 팔/다리 시작 본으로 오인하지 않아야 한다', () => {
    const scene = createSizeRiggingScene();
    const compat = createVRMCompat(scene, null);
    const instance = createGarmentInstance(scene);

    expect(compat.getNormalizedBoneNode('rightShoulder')?.name).toBe('bone_26');
    expect(compat.getNormalizedBoneNode('leftUpperLeg')?.name).toBe('bone_46');
    expect(compat.getNormalizedBoneNode('leftLowerArm')?.name).toBe('bone_8');

    expect(getBindingBoneNames(instance, 'RightShoulder')).toContain('bone_26');
    expect(getBindingBoneNames(instance, 'RightShoulder')).not.toContain('bone_25');
    expect(getBindingBoneNames(instance, 'LeftUpperLeg')).toContain('bone_46');
    expect(getBindingBoneNames(instance, 'LeftUpperLeg')).not.toContain('bone_44');
  });
});
