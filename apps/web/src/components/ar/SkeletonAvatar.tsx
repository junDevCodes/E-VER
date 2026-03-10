import { useEffect, useRef, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import * as Kalidokit from "kalidokit";
import {
  createHumanoidSkeleton,
  BONE_CONNECTIONS,
  type HumanoidSkeleton,
} from "../../lib/proceduralSkeleton";
import { KALIDOKIT_TO_VRM, BONE_SLERP_FACTOR } from "../../lib/boneMap";
import { landmarkToWorld } from "../../lib/coordinateTransform";
import { AR_FOV } from "./ARScene";
import { useARStore } from "../../stores/arStore";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";
import type { VRMBoneName } from "../../types";

interface SkeletonAvatarProps {
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
}

/** Number of line segments for stick figure */
const NUM_SEGMENTS = BONE_CONNECTIONS.length;

/**
 * Procedural humanoid skeleton driven by MediaPipe + Kalidokit.
 * No VRM file needed — builds skeleton entirely in code.
 * Renders a stick figure for visual feedback.
 */
export function SkeletonAvatar({ poseResultRef }: SkeletonAvatarProps) {
  const showSkeleton = useARStore((s) => s.showSkeleton);
  const setBoneMs = useARStore((s) => s.setBoneMs);
  const { camera } = useThree();

  const groupRef = useRef<THREE.Group>(null);
  const humanoidRef = useRef<HumanoidSkeleton | null>(null);
  const lineRef = useRef<THREE.LineSegments>(null);
  const targetQuat = useRef(new THREE.Quaternion());
  const tempWorldPos = useRef(new THREE.Vector3());

  // Create skeleton once
  const humanoid = useMemo(() => createHumanoidSkeleton(), []);

  // Line geometry for stick figure (2 points per segment)
  const lineGeometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(NUM_SEGMENTS * 2 * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  // Attach skeleton to group on mount
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    group.add(humanoid.root);
    humanoidRef.current = humanoid;

    return () => {
      group.remove(humanoid.root);
    };
  }, [humanoid]);

  // Per-frame: drive bones + update stick figure
  useFrame(() => {
    const skel = humanoidRef.current;
    const pose = poseResultRef.current;
    if (!skel || !pose) return;

    const start = performance.now();
    const aspect =
      camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1;

    // --- Position root (hips) from landmarks ---
    const lHip = pose.landmarks[23];
    const rHip = pose.landmarks[24];
    if (lHip && rHip && (lHip.visibility ?? 0) > 0.3 && (rHip.visibility ?? 0) > 0.3) {
      const midHip = landmarkToWorld(
        {
          x: (lHip.x + rHip.x) / 2,
          y: (lHip.y + rHip.y) / 2,
          z: ((lHip.z ?? 0) + (rHip.z ?? 0)) / 2,
        } as Parameters<typeof landmarkToWorld>[0],
        aspect,
        AR_FOV,
      );
      // Scale to match scene depth
      const depth = 2;
      skel.root.position.lerp(
        new THREE.Vector3(midHip.x * depth, midHip.y * depth, -depth),
        BONE_SLERP_FACTOR,
      );
    }

    // --- Solve pose with Kalidokit ---
    const poseRig = Kalidokit.Pose.solve(
      pose.worldLandmarks,
      pose.landmarks,
      { runtime: "mediapipe", enableLegs: true },
    );

    if (poseRig) {
      // Apply rotations to each bone
      for (const [kalidoName, vrmBoneName] of Object.entries(KALIDOKIT_TO_VRM)) {
        const bone = skel.bones.get(vrmBoneName);
        if (!bone) continue;

        const rigData = poseRig[kalidoName as keyof typeof poseRig] as
          | { rotation?: { x: number; y: number; z: number } }
          | undefined;

        if (!rigData?.rotation) continue;

        const { x, y, z } = rigData.rotation;
        targetQuat.current.setFromEuler(new THREE.Euler(x, y, z));
        bone.quaternion.slerp(targetQuat.current, BONE_SLERP_FACTOR);
      }
    }

    // --- Update stick figure line positions ---
    const line = lineRef.current;
    if (line && showSkeleton) {
      const posAttr = lineGeometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;

      for (let i = 0; i < BONE_CONNECTIONS.length; i++) {
        const [nameA, nameB] = BONE_CONNECTIONS[i]!;
        const boneA = skel.bones.get(nameA as VRMBoneName);
        const boneB = skel.bones.get(nameB as VRMBoneName);

        if (boneA && boneB) {
          boneA.getWorldPosition(tempWorldPos.current);
          arr[i * 6 + 0] = tempWorldPos.current.x;
          arr[i * 6 + 1] = tempWorldPos.current.y;
          arr[i * 6 + 2] = tempWorldPos.current.z;

          boneB.getWorldPosition(tempWorldPos.current);
          arr[i * 6 + 3] = tempWorldPos.current.x;
          arr[i * 6 + 4] = tempWorldPos.current.y;
          arr[i * 6 + 5] = tempWorldPos.current.z;
        }
      }

      posAttr.needsUpdate = true;
    }

    setBoneMs(Math.round(performance.now() - start));
  });

  return (
    <group ref={groupRef}>
      {showSkeleton && (
        <lineSegments ref={lineRef} geometry={lineGeometry}>
          <lineBasicMaterial color={0x00ff88} linewidth={2} />
        </lineSegments>
      )}
    </group>
  );
}
