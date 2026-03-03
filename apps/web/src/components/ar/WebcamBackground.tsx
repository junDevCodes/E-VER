import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

interface WebcamBackgroundProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

/**
 * Renders the webcam video as a full-screen background plane in the 3D scene.
 * - Positioned at z=-10 so 3D objects render in front
 * - Mirrored horizontally for selfie view
 * - depthWrite disabled so it doesn't interfere with 3D depth
 * - Lazy VideoTexture creation: only creates texture when video is ready
 */
export function WebcamBackground({ videoRef }: WebcamBackgroundProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const textureRef = useRef<THREE.VideoTexture | null>(null);
  const { camera } = useThree();

  useFrame(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;

    // Lazy texture creation — only when video is actually ready
    if (!textureRef.current) {
      const tex = new THREE.VideoTexture(video);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      textureRef.current = tex;

      const mesh = meshRef.current;
      if (mesh) {
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.map = tex;
        mat.needsUpdate = true;
      }
    }

    // Scale plane to fill camera view at z=-10
    const mesh = meshRef.current;
    if (!mesh || !(camera instanceof THREE.PerspectiveCamera)) return;

    const dist = 10;
    const fovRad = (camera.fov * Math.PI) / 180;
    const planeH = 2 * Math.tan(fovRad / 2) * dist;
    const planeW = planeH * camera.aspect;

    // Negative X preserves selfie mirror (matches landmarkToWorld's X negation)
    mesh.scale.set(-planeW, planeH, 1);
  });

  return (
    <mesh ref={meshRef} position={[0, 0, -10]} scale={[-1, 1, 1]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        depthWrite={false}
        toneMapped={false}
        side={THREE.FrontSide}
      />
    </mesh>
  );
}
