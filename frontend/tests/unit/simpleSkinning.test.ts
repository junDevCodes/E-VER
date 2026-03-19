import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { createSimpleSkinning } from '@/lib/rigging/simpleSkinning';

function collectReferencedBones(mesh: THREE.SkinnedMesh): Set<string> {
  const referencedBones = new Set<string>();
  const skinIndex = mesh.geometry.getAttribute('skinIndex');
  const skinWeight = mesh.geometry.getAttribute('skinWeight');

  if (
    !(skinIndex instanceof THREE.BufferAttribute) ||
    !(skinWeight instanceof THREE.BufferAttribute)
  ) {
    return referencedBones;
  }

  for (let index = 0; index < skinIndex.count; index += 1) {
    for (let slot = 0; slot < 4; slot += 1) {
      const weight =
        slot === 0
          ? skinWeight.getX(index)
          : slot === 1
            ? skinWeight.getY(index)
            : slot === 2
              ? skinWeight.getZ(index)
              : skinWeight.getW(index);

      if (weight <= 0) {
        continue;
      }

      const boneIndex = Math.trunc(
        slot === 0
          ? skinIndex.getX(index)
          : slot === 1
            ? skinIndex.getY(index)
            : slot === 2
              ? skinIndex.getZ(index)
              : skinIndex.getW(index),
      );
      const bone = mesh.skeleton.bones[boneIndex];

      if (bone) {
        referencedBones.add(bone.name);
      }
    }
  }

  return referencedBones;
}

function createLongSleeveGeometry(): THREE.BufferGeometry {
  const torso = new THREE.BoxGeometry(2, 4, 1, 4, 12, 2);
  const leftUpperSleeve = new THREE.BoxGeometry(1.6, 0.8, 1).translate(1.75, 0.9, 0);
  const rightUpperSleeve = new THREE.BoxGeometry(1.6, 0.8, 1).translate(-1.75, 0.9, 0);
  const leftLowerSleeve = new THREE.BoxGeometry(1.2, 0.7, 0.95).translate(3.0, 0.45, 0);
  const rightLowerSleeve = new THREE.BoxGeometry(1.2, 0.7, 0.95).translate(-3.0, 0.45, 0);

  const geometry = mergeGeometries(
    [torso, leftUpperSleeve, rightUpperSleeve, leftLowerSleeve, rightLowerSleeve],
    false,
  );

  if (!geometry) {
    throw new Error('테스트용 긴팔 의류 지오메트리를 생성할 수 없습니다.');
  }

  return geometry;
}

describe('simpleSkinning', () => {
  it('런타임 스키닝에도 상하체 본 구성이 포함되어야 한다', () => {
    const geometry = createLongSleeveGeometry();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());

    const skinnedMesh = createSimpleSkinning(mesh);
    const boneNames = skinnedMesh.skeleton.bones.map((bone) => bone.name);

    expect(boneNames).toEqual(
      expect.arrayContaining([
        'Root',
        'Hips',
        'Chest',
        'LeftShoulder',
        'LeftUpperArm',
        'LeftLowerArm',
        'RightShoulder',
        'RightUpperArm',
        'RightLowerArm',
        'LeftUpperLeg',
        'LeftLowerLeg',
        'RightUpperLeg',
        'RightLowerLeg',
        'Head',
      ]),
    );
  });

  it('팔과 다리 본에 실제 가중치가 분배되어야 한다', () => {
    const geometry = createLongSleeveGeometry();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());

    const skinnedMesh = createSimpleSkinning(mesh);
    const referencedBones = collectReferencedBones(skinnedMesh);

    expect(referencedBones.has('LeftLowerArm')).toBe(true);
    expect(referencedBones.has('RightLowerArm')).toBe(true);
    expect(referencedBones.has('LeftUpperLeg')).toBe(true);
    expect(referencedBones.has('RightUpperLeg')).toBe(true);
    expect(referencedBones.has('Head')).toBe(true);
  });

  it('z 축으로 누운 의류도 정면 기준으로 보정해서 스키닝해야 한다', () => {
    const geometry = new THREE.BoxGeometry(1, 4, 5, 4, 12, 8);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());

    const skinnedMesh = createSimpleSkinning(mesh);
    skinnedMesh.geometry.computeBoundingBox();
    const size = skinnedMesh.geometry.boundingBox?.getSize(new THREE.Vector3());

    expect(size?.x ?? 0).toBeGreaterThan(size?.z ?? 0);
  });
});
