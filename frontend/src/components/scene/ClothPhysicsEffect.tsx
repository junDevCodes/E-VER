'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createBodyColliders } from '@/lib/physics/bodyColliders';
import {
  ClothSimulation,
  MAX_ACCUMULATOR_STEPS,
  MAX_SIMULATION_SUBSTEPS,
} from '@/lib/physics/clothSimulation';
import { createProxyMesh, type MeshProxyResult } from '@/lib/physics/meshProxy';
import {
  applyCurrentSkinningToVertex,
  getAttributeComponent,
  getAverageWorldScale,
  inverseSkinnedPositionToBind,
  isNumericAttribute,
} from '@/lib/physics/skinning';
import { landmarkToThreePosition } from '@/lib/pose/coordinateTransform';
import { useAppStore } from '@/lib/store';
import type { ClothParams } from '@/types/physics';

interface ClothPhysicsEffectProps {
  mesh: THREE.SkinnedMesh;
  enabled: boolean;
  params: ClothParams;
  resetVersion: number;
  collisionMarginScale?: number;
}

const PINNED_TOP_RATIO = 0.14;
const NORMAL_UPDATE_INTERVAL = 2;
const MAX_PIN_SAMPLE_COUNT = 4;
const pinBonePattern = /(Shoulder|Spine|Chest|Neck|UpperArm)/;

function collectPinnedIndices(mesh: THREE.SkinnedMesh): number[] {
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
    if (pinBonePattern.test(bone.name)) {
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

function copyBindPositions(attribute: THREE.BufferAttribute): Float32Array {
  const bindPositions = new Float32Array(attribute.count * 3);

  for (let index = 0; index < attribute.count; index += 1) {
    const offset = index * 3;
    bindPositions[offset] = attribute.getX(index);
    bindPositions[offset + 1] = attribute.getY(index);
    bindPositions[offset + 2] = attribute.getZ(index);
  }

  return bindPositions;
}

function restoreGeometryFromBindPositions(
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

export function ClothPhysicsEffect({
  mesh,
  enabled,
  params,
  resetVersion,
  collisionMarginScale = 1,
}: ClothPhysicsEffectProps) {
  const landmarks = useAppStore((state) => state.landmarks);
  const { viewport } = useThree();
  const simulationRef = useRef<ClothSimulation | null>(null);
  const proxyResultRef = useRef<MeshProxyResult | null>(null);
  const pinnedProxyIndicesRef = useRef<number[]>([]);
  const pinnedPositionsRef = useRef<Map<number, Float32Array>>(new Map());
  const bindPositionsRef = useRef<Float32Array | null>(null);
  const restOffsetsRef = useRef<Float32Array | null>(null);
  const accumulatorRef = useRef(0);
  const normalFrameCounterRef = useRef(0);
  const inverseMatrixRef = useRef(new THREE.Matrix4());
  const worldScaleRef = useRef(new THREE.Vector3());
  const bindPositionRef = useRef(new THREE.Vector3());
  const skinnedPositionRef = useRef(new THREE.Vector3());
  const renderPositionRef = useRef(new THREE.Vector3());
  const worldLandmarksRef = useRef(Array.from({ length: 33 }, () => new THREE.Vector3()));
  const colliderBufferRef = useRef<ReturnType<typeof createBodyColliders>>([]);
  const weightedMatrixRef = useRef(new THREE.Matrix4());
  const boneMatrixRef = useRef(new THREE.Matrix4());

  useEffect(() => {
    const positionAttribute = mesh.geometry.getAttribute('position');
    if (!(positionAttribute instanceof THREE.BufferAttribute)) {
      return;
    }

    const bindPositions = copyBindPositions(positionAttribute);
    const proxyResult = createProxyMesh(mesh.geometry);
    const proxyPosition = proxyResult.proxy.getAttribute('position');

    if (!(proxyPosition instanceof THREE.BufferAttribute)) {
      proxyResult.proxy.dispose();
      return;
    }

    bindPositionsRef.current = bindPositions;
    proxyResultRef.current = proxyResult;
    normalFrameCounterRef.current = 0;

    const restOffsets = new Float32Array(positionAttribute.count * 3);
    for (let index = 0; index < positionAttribute.count; index += 1) {
      const proxyIndex = proxyResult.originalToProxy[index];
      const offset = index * 3;

      restOffsets[offset] = bindPositions[offset] - proxyPosition.getX(proxyIndex);
      restOffsets[offset + 1] = bindPositions[offset + 1] - proxyPosition.getY(proxyIndex);
      restOffsets[offset + 2] = bindPositions[offset + 2] - proxyPosition.getZ(proxyIndex);
    }

    restOffsetsRef.current = restOffsets;

    const pinnedPositions = pinnedPositionsRef.current;
    pinnedPositions.clear();

    const pinnedOriginalIndices = collectPinnedIndices(mesh);
    const pinnedProxyIndexSet = new Set<number>();
    pinnedOriginalIndices.forEach((vertexIndex) => {
      pinnedProxyIndexSet.add(proxyResult.originalToProxy[vertexIndex]);
    });

    const pinnedProxyIndices = Array.from(pinnedProxyIndexSet);
    pinnedProxyIndices.forEach((proxyIndex) => {
      pinnedPositions.set(proxyIndex, new Float32Array(3));
    });

    pinnedProxyIndicesRef.current = pinnedProxyIndices;

    const simulation = new ClothSimulation();
    simulation.initFromGeometry(proxyResult.proxy, pinnedProxyIndexSet);
    simulationRef.current = simulation;
    accumulatorRef.current = 0;

    restoreGeometryFromBindPositions(mesh, bindPositions);

    return () => {
      simulation.reset();
      simulationRef.current = null;
      pinnedProxyIndicesRef.current = [];
      pinnedPositions.clear();
      bindPositionsRef.current = null;
      restOffsetsRef.current = null;
      restoreGeometryFromBindPositions(mesh, bindPositions);
      proxyResult.proxy.dispose();
      proxyResultRef.current = null;
      accumulatorRef.current = 0;
      normalFrameCounterRef.current = 0;
    };
  }, [mesh]);

  useEffect(() => {
    simulationRef.current?.updateParams(params);
  }, [params]);

  useEffect(() => {
    if (!enabled) {
      simulationRef.current?.reset();
      accumulatorRef.current = 0;
      restoreGeometryFromBindPositions(mesh, bindPositionsRef.current);
    }
  }, [enabled, mesh]);

  useEffect(() => {
    simulationRef.current?.reset();
    accumulatorRef.current = 0;
    restoreGeometryFromBindPositions(mesh, bindPositionsRef.current);
  }, [mesh, resetVersion]);

  useFrame((_, delta) => {
    const simulation = simulationRef.current;
    const proxyResult = proxyResultRef.current;
    const bindPositions = bindPositionsRef.current;
    const restOffsets = restOffsetsRef.current;
    const positionAttribute = mesh.geometry.getAttribute('position');

    if (
      !simulation ||
      !enabled ||
      !proxyResult ||
      !bindPositions ||
      !restOffsets ||
      !(positionAttribute instanceof THREE.BufferAttribute)
    ) {
      return;
    }

    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();

    for (let pinnedIndex = 0; pinnedIndex < pinnedProxyIndicesRef.current.length; pinnedIndex += 1) {
      const proxyIndex = pinnedProxyIndicesRef.current[pinnedIndex];
      const pinnedPosition = pinnedPositionsRef.current.get(proxyIndex);
      const sourceIndices = proxyResult.mapping.get(proxyIndex);

      if (!pinnedPosition || !sourceIndices || sourceIndices.length === 0) {
        continue;
      }

      const sampleCount = Math.min(sourceIndices.length, MAX_PIN_SAMPLE_COUNT);
      const step = Math.max(1, Math.floor(sourceIndices.length / sampleCount));
      let sumX = 0;
      let sumY = 0;
      let sumZ = 0;
      let count = 0;

      for (
        let sampleIndex = 0;
        sampleIndex < sourceIndices.length && count < sampleCount;
        sampleIndex += step
      ) {
        const vertexIndex = sourceIndices[sampleIndex];
        const offset = vertexIndex * 3;

        bindPositionRef.current.set(
          bindPositions[offset],
          bindPositions[offset + 1],
          bindPositions[offset + 2],
        );

        applyCurrentSkinningToVertex(
          mesh,
          vertexIndex,
          bindPositionRef.current,
          skinnedPositionRef.current,
          weightedMatrixRef.current,
          boneMatrixRef.current,
        );

        sumX += skinnedPositionRef.current.x;
        sumY += skinnedPositionRef.current.y;
        sumZ += skinnedPositionRef.current.z;
        count += 1;
      }

      if (count === 0) {
        continue;
      }

      pinnedPosition[0] = sumX / count;
      pinnedPosition[1] = sumY / count;
      pinnedPosition[2] = sumZ / count;
    }

    simulation.updatePinnedPositions(pinnedPositionsRef.current);
    inverseMatrixRef.current.copy(mesh.matrixWorld).invert();

    const localColliderRadius =
      (simulation.params.colliderRadius * collisionMarginScale) /
      getAverageWorldScale(mesh, worldScaleRef.current);

    if (landmarks && landmarks.length >= 33) {
      for (let index = 0; index < 33; index += 1) {
        landmarkToThreePosition(
          landmarks[index],
          viewport.width,
          viewport.height,
          true,
          worldLandmarksRef.current[index],
        );
      }

      colliderBufferRef.current = createBodyColliders(
        worldLandmarksRef.current,
        localColliderRadius,
        colliderBufferRef.current,
        inverseMatrixRef.current,
      );
      simulation.updateColliders(colliderBufferRef.current);
    } else {
      simulation.updateColliders([]);
    }

    accumulatorRef.current = Math.min(
      accumulatorRef.current + delta,
      simulation.params.timestep * MAX_ACCUMULATOR_STEPS,
    );
    let substeps = 0;

    while (
      accumulatorRef.current >= simulation.params.timestep &&
      substeps < MAX_SIMULATION_SUBSTEPS
    ) {
      simulation.step(simulation.params.timestep, false);
      accumulatorRef.current -= simulation.params.timestep;
      substeps += 1;
    }

    for (let index = 0; index < positionAttribute.count; index += 1) {
      const proxyIndex = proxyResult.originalToProxy[index];
      const particle = simulation.particles[proxyIndex];
      const offset = index * 3;

      if (!particle) {
        continue;
      }

      skinnedPositionRef.current.set(
        particle.position[0] + restOffsets[offset],
        particle.position[1] + restOffsets[offset + 1],
        particle.position[2] + restOffsets[offset + 2],
      );

      inverseSkinnedPositionToBind(
        mesh,
        index,
        skinnedPositionRef.current,
        renderPositionRef.current,
        weightedMatrixRef.current,
        boneMatrixRef.current,
        inverseMatrixRef.current,
      );

      positionAttribute.setXYZ(
        index,
        renderPositionRef.current.x,
        renderPositionRef.current.y,
        renderPositionRef.current.z,
      );
    }

    positionAttribute.needsUpdate = true;

    if (normalFrameCounterRef.current % NORMAL_UPDATE_INTERVAL === 0) {
      mesh.geometry.computeVertexNormals();
      const normalAttribute = mesh.geometry.getAttribute('normal');
      if (normalAttribute instanceof THREE.BufferAttribute) {
        normalAttribute.needsUpdate = true;
      }
    }

    normalFrameCounterRef.current += 1;
  });

  return null;
}
