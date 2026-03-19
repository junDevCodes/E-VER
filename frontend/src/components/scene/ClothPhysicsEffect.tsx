'use client';

// 천 물리 시뮬레이션을 SkinnedMesh에 적용하는 R3F 이펙트 컴포넌트.
// 시뮬레이션 라이프사이클은 clothLifecycle 모듈에 위임한다.

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createBodyColliders } from '@/lib/physics/bodyColliders';
import {
  type ClothSimulationContext,
  disposeClothSimulation,
  initClothSimulation,
  MAX_PIN_SAMPLE_COUNT,
  NORMAL_UPDATE_INTERVAL,
  restoreGeometryFromBindPositions,
} from '@/lib/physics/clothLifecycle';
import {
  MAX_ACCUMULATOR_STEPS,
  MAX_SIMULATION_SUBSTEPS,
} from '@/lib/physics/clothSimulation';
import {
  applyCurrentSkinningToVertex,
  getAverageWorldScale,
  inverseSkinnedPositionToBind,
} from '@/lib/physics/skinning';
import { landmarkToThreePosition } from '@/lib/pose/coordinateTransform';
import type { ClothParams } from '@/types/physics';

interface ClothPhysicsEffectProps {
  mesh: THREE.SkinnedMesh;
  landmarks: NormalizedLandmark[] | null;
  enabled: boolean;
  params: ClothParams;
  resetVersion: number;
  collisionMarginScale?: number;
}

export function ClothPhysicsEffect({
  mesh,
  landmarks,
  enabled,
  params,
  resetVersion,
  collisionMarginScale = 1,
}: ClothPhysicsEffectProps) {
  const { viewport } = useThree();

  const contextRef = useRef<ClothSimulationContext | null>(null);
  const accumulatorRef = useRef(0);
  const normalFrameCounterRef = useRef(0);

  // 임시 벡터/행렬 (GC 방지용 풀)
  const inverseMatrixRef = useRef(new THREE.Matrix4());
  const worldScaleRef = useRef(new THREE.Vector3());
  const bindPositionRef = useRef(new THREE.Vector3());
  const skinnedPositionRef = useRef(new THREE.Vector3());
  const renderPositionRef = useRef(new THREE.Vector3());
  const worldLandmarksRef = useRef(Array.from({ length: 33 }, () => new THREE.Vector3()));
  const colliderBufferRef = useRef<ReturnType<typeof createBodyColliders>>([]);
  const weightedMatrixRef = useRef(new THREE.Matrix4());
  const boneMatrixRef = useRef(new THREE.Matrix4());

  // 시뮬레이션 초기화/정리
  useEffect(() => {
    const context = initClothSimulation(mesh);
    if (!context) {
      return;
    }

    contextRef.current = context;
    accumulatorRef.current = 0;
    normalFrameCounterRef.current = 0;

    return () => {
      disposeClothSimulation(context, mesh);
      contextRef.current = null;
      accumulatorRef.current = 0;
      normalFrameCounterRef.current = 0;
    };
  }, [mesh]);

  // 물리 파라미터 동기화
  useEffect(() => {
    contextRef.current?.simulation.updateParams(params);
  }, [params]);

  // 비활성화 시 리셋
  useEffect(() => {
    if (!enabled) {
      contextRef.current?.simulation.reset();
      accumulatorRef.current = 0;
      restoreGeometryFromBindPositions(mesh, contextRef.current?.bindPositions ?? null);
    }
  }, [enabled, mesh]);

  // 리셋 버전 변경 시 리셋
  useEffect(() => {
    contextRef.current?.simulation.reset();
    accumulatorRef.current = 0;
    restoreGeometryFromBindPositions(mesh, contextRef.current?.bindPositions ?? null);
  }, [mesh, resetVersion]);

  // 프레임 루프: 시뮬레이션 스텝 + 정점 업데이트
  useFrame((_, delta) => {
    const context = contextRef.current;
    const positionAttribute = mesh.geometry.getAttribute('position');

    if (
      !context ||
      !enabled ||
      !(positionAttribute instanceof THREE.BufferAttribute)
    ) {
      return;
    }

    const { simulation, proxyResult, bindPositions, restOffsets, pinnedProxyIndices, pinnedPositions } = context;

    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();

    // 핀 위치 갱신 (스키닝 결과 기반)
    updatePinnedPositions(
      mesh,
      pinnedProxyIndices,
      pinnedPositions,
      proxyResult,
      bindPositions,
      bindPositionRef,
      skinnedPositionRef,
      weightedMatrixRef,
      boneMatrixRef,
    );

    simulation.updatePinnedPositions(pinnedPositions);
    inverseMatrixRef.current.copy(mesh.matrixWorld).invert();

    // 충돌체 갱신
    const localColliderRadius =
      (simulation.params.colliderRadius * collisionMarginScale) /
      getAverageWorldScale(mesh, worldScaleRef.current);

    if (landmarks && landmarks.length >= 33) {
      updateLandmarkColliders(
        landmarks,
        viewport.width,
        viewport.height,
        worldLandmarksRef.current,
        localColliderRadius,
        colliderBufferRef,
        inverseMatrixRef.current,
        simulation,
      );
    } else {
      simulation.updateColliders([]);
    }

    // 시뮬레이션 스텝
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

    // 시뮬레이션 결과를 렌더 메쉬에 반영
    writeSimulationToMesh(
      mesh,
      positionAttribute,
      simulation,
      proxyResult,
      restOffsets,
      skinnedPositionRef,
      renderPositionRef,
      weightedMatrixRef,
      boneMatrixRef,
      inverseMatrixRef.current,
    );

    // 주기적 노말 갱신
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

// === 내부 헬퍼 (R3F 의존 없음, 프레임 루프에서 호출) ===

/** 핀 위치를 현재 스키닝 결과에서 갱신한다. */
function updatePinnedPositions(
  mesh: THREE.SkinnedMesh,
  pinnedProxyIndices: number[],
  pinnedPositions: Map<number, Float32Array>,
  proxyResult: ClothSimulationContext['proxyResult'],
  bindPositions: Float32Array,
  bindPositionRef: React.MutableRefObject<THREE.Vector3>,
  skinnedPositionRef: React.MutableRefObject<THREE.Vector3>,
  weightedMatrixRef: React.MutableRefObject<THREE.Matrix4>,
  boneMatrixRef: React.MutableRefObject<THREE.Matrix4>,
): void {
  for (let pinnedIndex = 0; pinnedIndex < pinnedProxyIndices.length; pinnedIndex += 1) {
    const proxyIndex = pinnedProxyIndices[pinnedIndex];
    const pinnedPosition = pinnedPositions.get(proxyIndex);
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
}

/** 랜드마크 기반 충돌체를 갱신한다. */
function updateLandmarkColliders(
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
  worldLandmarks: THREE.Vector3[],
  localColliderRadius: number,
  colliderBufferRef: React.MutableRefObject<ReturnType<typeof createBodyColliders>>,
  inverseMatrix: THREE.Matrix4,
  simulation: ClothSimulationContext['simulation'],
): void {
  for (let index = 0; index < 33; index += 1) {
    landmarkToThreePosition(
      landmarks[index],
      viewportWidth,
      viewportHeight,
      true,
      worldLandmarks[index],
    );
  }

  colliderBufferRef.current = createBodyColliders(
    worldLandmarks,
    localColliderRadius,
    colliderBufferRef.current,
    inverseMatrix,
  );
  simulation.updateColliders(colliderBufferRef.current);
}

/** 시뮬레이션 파티클 위치를 렌더 메쉬 정점에 반영한다. */
function writeSimulationToMesh(
  mesh: THREE.SkinnedMesh,
  positionAttribute: THREE.BufferAttribute,
  simulation: ClothSimulationContext['simulation'],
  proxyResult: ClothSimulationContext['proxyResult'],
  restOffsets: Float32Array,
  skinnedPositionRef: React.MutableRefObject<THREE.Vector3>,
  renderPositionRef: React.MutableRefObject<THREE.Vector3>,
  weightedMatrixRef: React.MutableRefObject<THREE.Matrix4>,
  boneMatrixRef: React.MutableRefObject<THREE.Matrix4>,
  inverseMatrix: THREE.Matrix4,
): void {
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
      inverseMatrix,
    );

    positionAttribute.setXYZ(
      index,
      renderPositionRef.current.x,
      renderPositionRef.current.y,
      renderPositionRef.current.z,
    );
  }

  positionAttribute.needsUpdate = true;
}
