import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { landmarkToWorld } from "../../lib/coordinateTransform";
import { AR_FOV } from "./ARScene";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

interface GarmentModelProps {
  glbUrl: string;
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
}

/** Depth multiplier matching torsoMesh.ts */
const MESH_DEPTH = 3;

/** Forward offset so garment renders in front of body */
const CLOTH_OFFSET = 0.06;

/** Minimum landmark visibility to consider valid */
const MIN_VISIBILITY = 0.3;

/**
 * Loads a garment GLB and positions it on the body using pose landmarks.
 *
 * No VRM dependency — uses shoulder (11/12) and hip (23/24) landmarks
 * to compute position, scale, and rotation each frame.
 */
export function GarmentModel({ glbUrl, poseResultRef }: GarmentModelProps) {
  const groupRef = useRef<THREE.Group>(null);
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { camera } = useThree();

  // Load GLB directly — no VRM binding
  useEffect(() => {
    if (!glbUrl) {
      setScene(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const loader = new GLTFLoader();
    loader.load(
      glbUrl,
      (gltf) => {
        if (cancelled) return;
        setScene(gltf.scene);
        setLoading(false);
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load garment GLB",
        );
        setLoading(false);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [glbUrl]);

  // Attach loaded scene to group
  useEffect(() => {
    const group = groupRef.current;
    if (!group || !scene) return;

    while (group.children.length > 0) {
      group.remove(group.children[0]!);
    }

    // Hide skeleton helpers, bones, and proxy geometry — only show garment meshes
    scene.traverse((child) => {
      if (
        child instanceof THREE.Bone ||
        child instanceof THREE.SkeletonHelper ||
        child.type === "Bone" ||
        child.name.toLowerCase().includes("proxy") ||
        child.name.toLowerCase().includes("armature")
      ) {
        child.visible = false;
      }
    });

    group.add(scene);

    return () => {
      group.remove(scene);
    };
  }, [scene]);

  // Per-frame: position, scale, rotate based on pose landmarks
  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;

    const pose = poseResultRef.current;
    if (!pose) {
      group.visible = false;
      return;
    }

    const lm = pose.landmarks;
    const lShoulder = lm[11];
    const rShoulder = lm[12];
    const lHip = lm[23];
    const rHip = lm[24];

    if (!lShoulder || !rShoulder || !lHip || !rHip) {
      group.visible = false;
      return;
    }

    if (
      (lShoulder.visibility ?? 0) < MIN_VISIBILITY ||
      (rShoulder.visibility ?? 0) < MIN_VISIBILITY ||
      (lHip.visibility ?? 0) < MIN_VISIBILITY ||
      (rHip.visibility ?? 0) < MIN_VISIBILITY
    ) {
      group.visible = false;
      return;
    }

    const aspect =
      camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1;

    // Center from 4 anchor points (shoulders + hips)
    const center = {
      x: (lShoulder.x + rShoulder.x + lHip.x + rHip.x) / 4,
      y: (lShoulder.y + rShoulder.y + lHip.y + rHip.y) / 4,
      z:
        ((lShoulder.z ?? 0) +
          (rShoulder.z ?? 0) +
          (lHip.z ?? 0) +
          (rHip.z ?? 0)) /
        4,
    } as NormalizedLandmark;

    const worldCenter = landmarkToWorld(center, aspect, AR_FOV);

    group.position.set(
      worldCenter.x * MESH_DEPTH,
      worldCenter.y * MESH_DEPTH,
      -MESH_DEPTH + CLOTH_OFFSET,
    );

    // Scale based on shoulder width in world space
    const wLS = landmarkToWorld(lShoulder, aspect, AR_FOV);
    const wRS = landmarkToWorld(rShoulder, aspect, AR_FOV);
    const shoulderWidthWorld =
      Math.sqrt((wLS.x - wRS.x) ** 2 + (wLS.y - wRS.y) ** 2) * MESH_DEPTH;

    group.scale.setScalar(shoulderWidthWorld);

    // Z rotation from shoulder tilt (LS→RS direction: LS has +x in world due to mirror)
    const dx = wLS.x - wRS.x;
    const dy = wLS.y - wRS.y;
    group.rotation.set(0, 0, Math.atan2(dy, dx));

    group.visible = true;
  });

  if (loading || error) return null;

  return <group ref={groupRef} />;
}
