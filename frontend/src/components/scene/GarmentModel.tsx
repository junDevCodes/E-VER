'use client';

import { useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useAppStore } from '@/lib/store';

interface GarmentModelProps {
  url: string;
  position?: [number, number, number];
  scale?: number;
  visible?: boolean;
}

interface GarmentMetrics {
  model: THREE.Group;
  center: THREE.Vector3;
  fitScale: number;
  meshCount: number;
  vertexCount: number;
  materials: THREE.Material[];
}

const TARGET_GARMENT_HEIGHT = 4.2;

function cloneMeshMaterials(mesh: THREE.Mesh): THREE.Material[] {
  const nextMaterials = Array.isArray(mesh.material)
    ? mesh.material.map((material) => material.clone())
    : [mesh.material.clone()];

  nextMaterials.forEach((material) => {
    material.side = THREE.DoubleSide;
  });

  mesh.material = Array.isArray(mesh.material)
    ? nextMaterials
    : nextMaterials[0];

  return nextMaterials;
}

function disposeMaterials(materials: THREE.Material[]): void {
  materials.forEach((material) => material.dispose());
}

function prepareGarmentModel(scene: THREE.Group): GarmentMetrics {
  const model = cloneSkeleton(scene) as THREE.Group;
  let meshCount = 0;
  let vertexCount = 0;
  const materials: THREE.Material[] = [];

  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }

    meshCount += 1;

    if (child.geometry.attributes.position) {
      vertexCount += child.geometry.attributes.position.count;
    }

    materials.push(...cloneMeshMaterials(child));
  });

  model.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(model);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const fitScale = size.y > 0 ? TARGET_GARMENT_HEIGHT / size.y : 1;

  return {
    model,
    center,
    fitScale,
    meshCount,
    vertexCount,
    materials,
  };
}

export function GarmentModel({
  url,
  position = [0, -0.4, 0],
  scale = 1,
  visible = true,
}: GarmentModelProps) {
  const { scene } = useGLTF(url, '/draco/');
  const setGarmentLoaded = useAppStore((state) => state.setGarmentLoaded);
  const setGarmentError = useAppStore((state) => state.setGarmentError);
  const garment = useMemo(() => prepareGarmentModel(scene), [scene]);

  useEffect(() => {
    setGarmentLoaded(true);
    setGarmentError(null);
    console.info(
      `[의류 모델] 로드 완료: 메시 ${garment.meshCount}개, 정점 ${garment.vertexCount}개`,
    );

    return () => {
      setGarmentLoaded(false);
      disposeMaterials(garment.materials);
    };
  }, [garment.materials, garment.meshCount, garment.vertexCount, setGarmentError, setGarmentLoaded]);

  return (
    <group position={position} scale={scale} visible={visible}>
      <primitive
        object={garment.model}
        dispose={null}
        position={[-garment.center.x, -garment.center.y, -garment.center.z]}
        scale={garment.fitScale}
      />
    </group>
  );
}

// 프리로드는 런타임에 garmentUrl이 결정되므로 정적 프리로드를 제거한다.
