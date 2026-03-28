import React, { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { Environment, OrbitControls } from "@react-three/drei";
import { EverProvider } from "./EverProvider";

export interface EverCanvasProps {
  children: React.ReactNode;
  showEnvironment?: boolean;
  useDefaultLights?: boolean;
  enableOrbitControls?: boolean;
}

/**
 * A wrapper around R3F <Canvas> specifically configured for optimal
 * 3D garment rendering and AR visualization.
 */
export const EverCanvas: React.FC<EverCanvasProps> = ({
  children,
  showEnvironment = true,
  useDefaultLights = true,
  enableOrbitControls = true,
}) => {
  return (
    <EverProvider>
      <Canvas
        camera={{ position: [0, 1.5, 3], fov: 45 }}
        style={{ width: "100%", height: "100%", position: "absolute", top: 0, left: 0 }}
        gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }}
      >
        <Suspense fallback={null}>
          {useDefaultLights ? (
            <>
              <ambientLight intensity={0.7} />
              <directionalLight position={[2, 5, 2]} intensity={1.5} castShadow />
              <directionalLight position={[-2, 5, -2]} intensity={0.5} />
            </>
          ) : null}

          {showEnvironment && <Environment preset="city" />}

          {children}

          {enableOrbitControls ? (
            <OrbitControls
              enablePan={false}
              minPolarAngle={Math.PI / 4}
              maxPolarAngle={Math.PI / 1.5}
              minDistance={1}
              maxDistance={5}
            />
          ) : null}
        </Suspense>
      </Canvas>
    </EverProvider>
  );
};
