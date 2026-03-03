import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { landmarkToWorld } from "../../lib/coordinateTransform";
import { AR_FOV } from "./ARScene";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

const LANDMARK_COUNT = 33;
const LANDMARK_DEPTH = 2;
const SPHERE_RADIUS = 0.015 * LANDMARK_DEPTH;
const SPHERE_COLOR = new THREE.Color(0x00ff88);

interface PoseLandmarkVisualizerProps {
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
}

/**
 * Renders pose landmarks as instanced spheres for debug visualization.
 * Uses InstancedMesh for efficient rendering of 33 keypoints.
 */
export function PoseLandmarkVisualizer({
  poseResultRef,
}: PoseLandmarkVisualizerProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const tempMatrix = useRef(new THREE.Matrix4());
  const tempPos = useRef(new THREE.Vector3());

  useFrame(() => {
    const mesh = meshRef.current;
    const pose = poseResultRef.current;
    if (!mesh || !pose) return;

    const aspect =
      camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1;

    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const lm = pose.landmarks[i];
      if (!lm || (lm.visibility ?? 0) < 0.5) {
        // Hide low-visibility landmarks by moving off-screen
        tempMatrix.current.makeTranslation(100, 100, 100);
        mesh.setMatrixAt(i, tempMatrix.current);
        continue;
      }

      const pos = landmarkToWorld(lm, aspect, AR_FOV);

      // Scale by depth so projection aligns with video background
      tempPos.current.set(
        pos.x * LANDMARK_DEPTH,
        pos.y * LANDMARK_DEPTH,
        -LANDMARK_DEPTH,
      );

      tempMatrix.current.makeTranslation(
        tempPos.current.x,
        tempPos.current.y,
        tempPos.current.z,
      );
      mesh.setMatrixAt(i, tempMatrix.current);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, LANDMARK_COUNT]}>
      <sphereGeometry args={[SPHERE_RADIUS, 8, 8]} />
      <meshBasicMaterial color={SPHERE_COLOR} />
    </instancedMesh>
  );
}
