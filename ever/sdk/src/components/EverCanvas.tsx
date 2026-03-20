import React, { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { Environment, OrbitControls } from "@react-three/drei";

export interface EverCanvasProps {
  children: React.ReactNode;
  showEnvironment?: boolean;
}

/**
 * A wrapper around R3F <Canvas> specifically configured for optimal
 * 3D garment rendering and AR visualization.
 */
export const EverCanvas: React.FC<EverCanvasProps> = ({
  children,
  showEnvironment = true,
}) => {
  return (
    <Canvas
      camera={{ position: [0, 1.5, 3], fov: 45 }}
      style={{ width: "100%", height: "100%", position: "absolute", top: 0, left: 0 }}
      gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }}
    >
      <Suspense fallback={null}>
        {/*
          Optimal lighting for 3D clothing to blend into the AR background.
          Ambient light provides a base level, while directional light adds shadows/depth.
        */}
        <ambientLight intensity={0.7} />
        <directionalLight position={[2, 5, 2]} intensity={1.5} castShadow />
        <directionalLight position={[-2, 5, -2]} intensity={0.5} />

        {showEnvironment && <Environment preset="city" />}

        {children}

        {/* OrbitControls for development/debug purposes. Might be disabled in pure AR mode. */}
        <OrbitControls
          enablePan={false}
          minPolarAngle={Math.PI / 4}
          maxPolarAngle={Math.PI / 1.5}
          minDistance={1}
          maxDistance={5}
        />
      </Suspense>
    </Canvas>
  );
};
