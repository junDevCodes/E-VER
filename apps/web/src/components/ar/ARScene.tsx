import { Canvas } from "@react-three/fiber";
import type { ReactNode } from "react";

/** Default camera FOV matching MediaPipe's assumed perspective */
export const AR_FOV = 50;

interface ARSceneProps {
  children: ReactNode;
}

/**
 * Root R3F Canvas for AR rendering.
 * - Transparent background (webcam is rendered as a background plane)
 * - PerspectiveCamera with FOV 50
 * - Basic ambient + directional lighting
 */
export function ARScene({ children }: ARSceneProps) {
  return (
    <Canvas
      camera={{ fov: AR_FOV, near: 0.1, far: 100, position: [0, 0, 0] }}
      gl={{ alpha: true, antialias: true, preserveDrawingBuffer: false }}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
      }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[0, 2, 3]} intensity={0.8} />
      {children}
    </Canvas>
  );
}
