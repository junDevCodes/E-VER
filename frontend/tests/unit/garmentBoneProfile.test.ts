import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { buildGarmentBoneDefinitions } from '@/lib/rigging/garmentBoneProfile';

function createTShirtGeometry(): THREE.BufferGeometry {
  const torso = new THREE.BoxGeometry(2.2, 4.2, 1.1);
  const leftSleeve = new THREE.BoxGeometry(1.35, 0.9, 1.2).translate(1.7, 0.9, 0);
  const rightSleeve = new THREE.BoxGeometry(1.35, 0.9, 1.2).translate(-1.7, 0.9, 0);

  const merged = mergeGeometries([torso, leftSleeve, rightSleeve], false);
  if (!merged) {
    throw new Error('테스트용 티셔츠 지오메트리를 생성할 수 없습니다.');
  }

  merged.computeBoundingBox();
  return merged;
}

describe('garmentBoneProfile', () => {
  it('소매가 있는 의류에서 팔 본이 실제 소매 방향으로 배치되어야 한다', () => {
    const definitions = buildGarmentBoneDefinitions(createTShirtGeometry());
    const positionMap = new Map(
      definitions.map((definition) => [definition.name, definition.position]),
    );

    const chest = positionMap.get('Chest');
    const leftShoulder = positionMap.get('LeftShoulder');
    const leftUpperArm = positionMap.get('LeftUpperArm');
    const leftLowerArm = positionMap.get('LeftLowerArm');
    const rightShoulder = positionMap.get('RightShoulder');
    const rightUpperArm = positionMap.get('RightUpperArm');
    const rightLowerArm = positionMap.get('RightLowerArm');

    expect(chest).toBeDefined();
    expect(leftShoulder).toBeDefined();
    expect(leftUpperArm).toBeDefined();
    expect(leftLowerArm).toBeDefined();
    expect(rightShoulder).toBeDefined();
    expect(rightUpperArm).toBeDefined();
    expect(rightLowerArm).toBeDefined();

    expect(chest?.x ?? 0).toBeCloseTo(0, 1);
    expect(leftShoulder?.x ?? 0).toBeGreaterThan(0.7);
    expect(leftUpperArm?.x ?? 0).toBeGreaterThan(leftShoulder?.x ?? 0);
    expect(leftLowerArm?.x ?? 0).toBeGreaterThan(leftUpperArm?.x ?? 0);
    expect(rightShoulder?.x ?? 0).toBeLessThan(-0.7);
    expect(rightUpperArm?.x ?? 0).toBeLessThan(rightShoulder?.x ?? 0);
    expect(rightLowerArm?.x ?? 0).toBeLessThan(rightUpperArm?.x ?? 0);
  });
});
