// 천 물리 시뮬레이션의 초기화/핀 감지/바인드 관리를 담당하는 순수 모듈.
// R3F/React 의존성 없이 Three.js 객체만 사용한다.

import * as THREE from 'three';
import { ClothSimulation } from '@/lib/physics/clothSimulation';
import { createProxyMesh, type MeshProxyResult } from '@/lib/physics/meshProxy';
import {
  getAttributeComponent,
  isNumericAttribute,
} from '@/lib/physics/skinning';

/** 상단 핀 비율: 전체 높이의 상위 14%를 고정한다 */
const PINNED_TOP_RATIO = 0.14;

/** 핀 대상 본 패턴 */
const PIN_BONE_PATTERN = /(Shoulder|Spine|Chest|Neck|UpperArm)/;

/** 핀 위치 샘플링 최대 수 */
export const MAX_PIN_SAMPLE_COUNT = 4;

/** 노말 업데이트 주기 (프레임 단위) */
export const NORMAL_UPDATE_INTERVAL = 2;

/** 천 시뮬레이션 초기화 결과 */
export interface ClothSimulationContext {
  simulation: ClothSimulation;
  proxyResult: MeshProxyResult;
  bindPositions: Float32Array;
  restOffsets: Float32Array;
  pinnedProxyIndices: number[];
  pinnedPositions: Map<number, Float32Array>;
}

/** SkinnedMesh에서 고정할 정점 인덱스를 수집한다. */
export function collectPinnedIndices(mesh: THREE.SkinnedMesh): number[] {
  const position = mesh.geometry.getAttribute('position');
  const skinIndex = mesh.geometry.getAttribute('skinIndex');
  const skinWeight = mesh.geometry.getAttribute('skinWeight');

  if (!(position instanceof THREE.BufferAttribute)) {
    return [];
  }

  const boundingBox = new THREE.Box3().setFromBufferAttribute(position);
  const pinnedY =
    boundingBox.max.y - (boundingBox.max.y - boundingBox.min.y) * PINNED_TOP_RATIO;
  const upperBoneIndices = new Set<number>();

  mesh.skeleton.bones.forEach((bone, index) => {
    if (PIN_BONE_PATTERN.test(bone.name)) {
      upperBoneIndices.add(index);
    }
  });

  const pinnedIndices: number[] = [];
  const supportsSkinAttributes =
    isNumericAttribute(skinIndex) && isNumericAttribute(skinWeight);

  for (let index = 0; index < position.count; index += 1) {
    const isTopVertex = position.getY(index) >= pinnedY;
    let isUpperBoneVertex = false;

    if (supportsSkinAttributes) {
      for (let slot = 0 as 0 | 1 | 2 | 3; slot < 4; slot += 1) {
        const boneIndex = Math.trunc(getAttributeComponent(skinIndex, index, slot));
        const weight = getAttributeComponent(skinWeight, index, slot);

        if (weight > 0.34 && upperBoneIndices.has(boneIndex)) {
          isUpperBoneVertex = true;
          break;
        }
      }
    }

    if (isTopVertex || isUpperBoneVertex) {
      pinnedIndices.push(index);
    }
  }

  return pinnedIndices;
}

/** 바인드 포즈 위치를 Float32Array로 복사한다. */
export function copyBindPositions(attribute: THREE.BufferAttribute): Float32Array {
  const bindPositions = new Float32Array(attribute.count * 3);

  for (let index = 0; index < attribute.count; index += 1) {
    const offset = index * 3;
    bindPositions[offset] = attribute.getX(index);
    bindPositions[offset + 1] = attribute.getY(index);
    bindPositions[offset + 2] = attribute.getZ(index);
  }

  return bindPositions;
}

/** 바인드 포즈 위치를 메쉬 기하에 복원한다. */
export function restoreGeometryFromBindPositions(
  mesh: THREE.SkinnedMesh,
  bindPositions: Float32Array | null,
): void {
  if (!bindPositions) {
    return;
  }

  const position = mesh.geometry.getAttribute('position');
  if (!(position instanceof THREE.BufferAttribute)) {
    return;
  }

  for (let index = 0; index < position.count; index += 1) {
    const offset = index * 3;
    position.setXYZ(
      index,
      bindPositions[offset],
      bindPositions[offset + 1],
      bindPositions[offset + 2],
    );
  }

  position.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  const normal = mesh.geometry.getAttribute('normal');
  if (normal instanceof THREE.BufferAttribute) {
    normal.needsUpdate = true;
  }
}

/** 천 시뮬레이션 컨텍스트를 초기화한다. 실패 시 null을 반환한다. */
export function initClothSimulation(
  mesh: THREE.SkinnedMesh,
): ClothSimulationContext | null {
  const positionAttribute = mesh.geometry.getAttribute('position');
  if (!(positionAttribute instanceof THREE.BufferAttribute)) {
    return null;
  }

  const bindPositions = copyBindPositions(positionAttribute);
  const proxyResult = createProxyMesh(mesh.geometry);
  const proxyPosition = proxyResult.proxy.getAttribute('position');

  if (!(proxyPosition instanceof THREE.BufferAttribute)) {
    proxyResult.proxy.dispose();
    return null;
  }

  // 원본 정점과 프록시 정점 사이의 오프셋 계산
  const restOffsets = new Float32Array(positionAttribute.count * 3);
  for (let index = 0; index < positionAttribute.count; index += 1) {
    const proxyIndex = proxyResult.originalToProxy[index];
    const offset = index * 3;

    restOffsets[offset] = bindPositions[offset] - proxyPosition.getX(proxyIndex);
    restOffsets[offset + 1] = bindPositions[offset + 1] - proxyPosition.getY(proxyIndex);
    restOffsets[offset + 2] = bindPositions[offset + 2] - proxyPosition.getZ(proxyIndex);
  }

  // 핀 인덱스 수집 및 프록시 매핑
  const pinnedOriginalIndices = collectPinnedIndices(mesh);
  const pinnedProxyIndexSet = new Set<number>();
  pinnedOriginalIndices.forEach((vertexIndex) => {
    pinnedProxyIndexSet.add(proxyResult.originalToProxy[vertexIndex]);
  });

  const pinnedProxyIndices = Array.from(pinnedProxyIndexSet);
  const pinnedPositions = new Map<number, Float32Array>();
  pinnedProxyIndices.forEach((proxyIndex) => {
    pinnedPositions.set(proxyIndex, new Float32Array(3));
  });

  // 시뮬레이션 생성
  const simulation = new ClothSimulation();
  simulation.initFromGeometry(proxyResult.proxy, pinnedProxyIndexSet);

  // 바인드 위치 복원
  restoreGeometryFromBindPositions(mesh, bindPositions);

  return {
    simulation,
    proxyResult,
    bindPositions,
    restOffsets,
    pinnedProxyIndices,
    pinnedPositions,
  };
}

/** 시뮬레이션 컨텍스트를 정리한다. */
export function disposeClothSimulation(
  context: ClothSimulationContext,
  mesh: THREE.SkinnedMesh,
): void {
  context.simulation.reset();
  context.pinnedPositions.clear();
  restoreGeometryFromBindPositions(mesh, context.bindPositions);
  context.proxyResult.proxy.dispose();
}
