import { useRef, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { landmarkToWorld } from "../../lib/coordinateTransform";
import { EMAFilter } from "../../lib/emaFilter";
import { AR_FOV } from "./ARScene";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

interface GarmentOverlay2DProps {
  garmentImageUrl: string;
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
}

/**
 * Renders a garment image as a textured plane in the R3F scene,
 * positioned/scaled/rotated to track the user's torso via pose landmarks.
 *
 * Landmark indices:
 *   11 = left shoulder, 12 = right shoulder
 *   23 = left hip, 24 = right hip
 */
export function GarmentOverlay2D({
  garmentImageUrl,
  poseResultRef,
}: GarmentOverlay2DProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();

  // EMA filters for smooth position/scale/rotation
  const filterX = useRef(new EMAFilter(0.5));
  const filterY = useRef(new EMAFilter(0.5));
  const filterScaleX = useRef(new EMAFilter(0.5));
  const filterScaleY = useRef(new EMAFilter(0.5));
  const filterRotZ = useRef(new EMAFilter(0.5));

  const textureRef = useRef<THREE.Texture | null>(null);

  // Load texture from garment image URL
  useEffect(() => {
    const loader = new THREE.TextureLoader();
    loader.load(garmentImageUrl, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      textureRef.current = tex;

      const mesh = meshRef.current;
      if (mesh) {
        const mat = mesh.material as THREE.MeshBasicMaterial;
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

  useFrame(() => {
    const mesh = meshRef.current;
    const pose = poseResultRef.current;
    if (!mesh || !pose) return;

    const aspect =
      camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1;

    const lShoulder = pose.landmarks[11];
    const rShoulder = pose.landmarks[12];
    const lHip = pose.landmarks[23];
    const rHip = pose.landmarks[24];

    if (!lShoulder || !rShoulder || !lHip || !rHip) return;

    // Check visibility — need all 4 anchor points
    const minVis = 0.3;
    if (
      (lShoulder.visibility ?? 0) < minVis ||
      (rShoulder.visibility ?? 0) < minVis ||
      (lHip.visibility ?? 0) < minVis ||
      (rHip.visibility ?? 0) < minVis
    ) {
      return;
    }

    // Convert landmarks to world coordinates
    const wLS = landmarkToWorld(lShoulder, aspect, AR_FOV);
    const wRS = landmarkToWorld(rShoulder, aspect, AR_FOV);
    const wLH = landmarkToWorld(lHip, aspect, AR_FOV);
    const wRH = landmarkToWorld(rHip, aspect, AR_FOV);

    // Center = midpoint of all 4 anchor points
    const cx = (wLS.x + wRS.x + wLH.x + wRH.x) / 4;
    const cy = (wLS.y + wRS.y + wLH.y + wRH.y) / 4;

    // Shoulder width → garment width (with padding)
    const shoulderWidth = Math.sqrt(
      (wLS.x - wRS.x) ** 2 + (wLS.y - wRS.y) ** 2,
    );

    // Shoulder-to-hip distance → garment height
    const midShoulderY = (wLS.y + wRS.y) / 2;
    const midHipY = (wLH.y + wRH.y) / 2;
    const midShoulderX = (wLS.x + wRS.x) / 2;
    const midHipX = (wLH.x + wRH.x) / 2;
    const torsoHeight = Math.sqrt(
      (midShoulderX - midHipX) ** 2 + (midShoulderY - midHipY) ** 2,
    );

    // Rotation from shoulder tilt
    const dx = wRS.x - wLS.x;
    const dy = wRS.y - wLS.y;
    const rotZ = Math.atan2(dy, dx);

    // Apply EMA smoothing
    const smoothX = filterX.current.update(cx);
    const smoothY = filterY.current.update(cy);
    const smoothScaleX = filterScaleX.current.update(shoulderWidth * 1.4);
    const smoothScaleY = filterScaleY.current.update(torsoHeight * 1.25);
    const smoothRotZ = filterRotZ.current.update(rotZ);

    mesh.position.set(smoothX, smoothY, -3);
    mesh.scale.set(smoothScaleX, smoothScaleY, 1);
    mesh.rotation.set(0, 0, smoothRotZ);
  });

  return (
    <mesh ref={meshRef} position={[0, 0, -3]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        transparent
        depthWrite={false}
        toneMapped={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
