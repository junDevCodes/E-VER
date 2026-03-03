import { useRef, useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { createTorsoGeometry, updateTorsoVertices } from "../../lib/torsoMesh";
import { AR_FOV } from "./ARScene";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

interface GarmentMesh3DProps {
  garmentImageUrl: string;
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
}

/**
 * Renders a garment image on a 3D torso mesh that deforms with body pose.
 *
 * - Builds a subdivided curved mesh between shoulders and hips
 * - UV-maps the garment texture onto it
 * - Updates vertex positions every frame from pose landmarks
 * - Uses MeshStandardMaterial for 3D lighting/depth
 */
export function GarmentMesh3D({
  garmentImageUrl,
  poseResultRef,
}: GarmentMesh3DProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const textureRef = useRef<THREE.Texture | null>(null);
  const poseReady = useRef(false);

  const geometry = useMemo(() => createTorsoGeometry(), []);

  // Load garment texture
  useEffect(() => {
    const loader = new THREE.TextureLoader();
    loader.load(garmentImageUrl, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      textureRef.current = tex;

      const mesh = meshRef.current;
      if (mesh) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.map = tex;
        mat.needsUpdate = true;
      }
    });

    return () => {
      if (textureRef.current) {
        textureRef.current.dispose();
        textureRef.current = null;
      }
    };
  }, [garmentImageUrl]);

  // Cleanup geometry on unmount
  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  // Per-frame: update mesh vertices from pose
  useFrame(() => {
    const mesh = meshRef.current;
    const pose = poseResultRef.current;
    if (!mesh || !pose) return;

    const aspect =
      camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1;

    const ok = updateTorsoVertices(geometry, pose.landmarks, aspect, AR_FOV);

    if (ok && !poseReady.current) {
      poseReady.current = true;
      mesh.visible = true;
    }
  });

  return (
    <mesh ref={meshRef} geometry={geometry} visible={false}>
      <meshStandardMaterial
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        roughness={0.85}
        metalness={0}
        toneMapped={false}
      />
    </mesh>
  );
}
