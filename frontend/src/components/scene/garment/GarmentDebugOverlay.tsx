// 의류 디버그 시각화 (바운딩박스, 어깨/힙 마커)

'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  useCallback,
  useMemo,
  useRef,
  type MutableRefObject,
  type RefCallback,
} from 'react';
import * as THREE from 'three';
import { landmarkToThreePosition } from '@/lib/pose/coordinateTransform';
import { LANDMARK } from '@/types/pose';
import { DEBUG_MARKER_DEPTH, DEBUG_MARKER_RADIUS } from './constants';

interface GarmentBounds {
  center: THREE.Vector3;
  size: THREE.Vector3;
}

export interface GarmentDebugMarkerRefs {
  leftShoulder: MutableRefObject<THREE.Mesh | null>;
  rightShoulder: MutableRefObject<THREE.Mesh | null>;
  leftHip: MutableRefObject<THREE.Mesh | null>;
  rightHip: MutableRefObject<THREE.Mesh | null>;
  tempPosition: MutableRefObject<THREE.Vector3>;
  assignLeftShoulder: RefCallback<THREE.Mesh>;
  assignRightShoulder: RefCallback<THREE.Mesh>;
  assignLeftHip: RefCallback<THREE.Mesh>;
  assignRightHip: RefCallback<THREE.Mesh>;
}

interface GarmentDebugOverlayProps {
  bounds: GarmentBounds | null;
  boundsCenter: THREE.Vector3;
  markerRefs: GarmentDebugMarkerRefs;
}

function updateDebugMarker(
  marker: THREE.Mesh | null,
  landmark: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
  target: THREE.Vector3,
): void {
  if (!marker) {
    return;
  }

  landmarkToThreePosition(landmark, viewportWidth, viewportHeight, true, target);
  target.z = DEBUG_MARKER_DEPTH;
  marker.position.copy(target);
}

/** 디버그 마커를 프레임마다 업데이트한다. useFrame 내에서 호출한다. */
export function updateDebugMarkers(
  markerRefs: GarmentDebugMarkerRefs,
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
): void {
  updateDebugMarker(
    markerRefs.leftShoulder.current,
    landmarks[LANDMARK.LEFT_SHOULDER],
    viewportWidth,
    viewportHeight,
    markerRefs.tempPosition.current,
  );
  updateDebugMarker(
    markerRefs.rightShoulder.current,
    landmarks[LANDMARK.RIGHT_SHOULDER],
    viewportWidth,
    viewportHeight,
    markerRefs.tempPosition.current,
  );
  updateDebugMarker(
    markerRefs.leftHip.current,
    landmarks[LANDMARK.LEFT_HIP],
    viewportWidth,
    viewportHeight,
    markerRefs.tempPosition.current,
  );
  updateDebugMarker(
    markerRefs.rightHip.current,
    landmarks[LANDMARK.RIGHT_HIP],
    viewportWidth,
    viewportHeight,
    markerRefs.tempPosition.current,
  );
}

/** 의류 바운딩박스와 어깨/힙 마커를 렌더링한다. */
export function GarmentDebugOverlay({
  bounds,
  boundsCenter,
  markerRefs,
}: GarmentDebugOverlayProps) {
  const {
    assignLeftShoulder,
    assignRightShoulder,
    assignLeftHip,
    assignRightHip,
  } = markerRefs;

  if (!bounds) {
    return null;
  }

  return (
    <>
      {/* 바운딩박스 와이어프레임 */}
      <mesh position={boundsCenter} renderOrder={10}>
        <boxGeometry
          args={[bounds.size.x, bounds.size.y, bounds.size.z]}
        />
        <meshBasicMaterial
          color='#67e8f9'
          depthTest={false}
          opacity={0.75}
          toneMapped={false}
          transparent
          wireframe
        />
      </mesh>

      {/* 어깨 디버그 마커 (cyan) */}
      <mesh ref={assignLeftShoulder} renderOrder={11}>
        <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
        <meshBasicMaterial color='#22d3ee' depthTest={false} toneMapped={false} />
      </mesh>
      <mesh ref={assignRightShoulder} renderOrder={11}>
        <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
        <meshBasicMaterial color='#22d3ee' depthTest={false} toneMapped={false} />
      </mesh>

      {/* 힙 디버그 마커 (orange) */}
      <mesh ref={assignLeftHip} renderOrder={11}>
        <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
        <meshBasicMaterial color='#fb923c' depthTest={false} toneMapped={false} />
      </mesh>
      <mesh ref={assignRightHip} renderOrder={11}>
        <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
        <meshBasicMaterial color='#fb923c' depthTest={false} toneMapped={false} />
      </mesh>
    </>
  );
}

/** GarmentDebugOverlay에서 마커 ref를 외부에 제공하는 훅 */
export function useDebugMarkerRefs(): GarmentDebugMarkerRefs {
  const leftShoulder = useRef<THREE.Mesh>(null);
  const rightShoulder = useRef<THREE.Mesh>(null);
  const leftHip = useRef<THREE.Mesh>(null);
  const rightHip = useRef<THREE.Mesh>(null);
  const tempPosition = useRef(new THREE.Vector3());
  const assignLeftShoulder = useCallback((mesh: THREE.Mesh | null) => {
    leftShoulder.current = mesh;
  }, []);
  const assignRightShoulder = useCallback((mesh: THREE.Mesh | null) => {
    rightShoulder.current = mesh;
  }, []);
  const assignLeftHip = useCallback((mesh: THREE.Mesh | null) => {
    leftHip.current = mesh;
  }, []);
  const assignRightHip = useCallback((mesh: THREE.Mesh | null) => {
    rightHip.current = mesh;
  }, []);

  return useMemo(
    () => ({
      leftShoulder,
      rightShoulder,
      leftHip,
      rightHip,
      tempPosition,
      assignLeftShoulder,
      assignRightShoulder,
      assignLeftHip,
      assignRightHip,
    }),
    [assignLeftHip, assignLeftShoulder, assignRightHip, assignRightShoulder],
  );
}
