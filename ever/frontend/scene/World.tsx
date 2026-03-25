"use client";

import { Center, OrbitControls, Stage } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { EverProvider, GarmentModel, useEverStore } from "@ssafy-mhk/e-ver";
import { Lights } from "./components/environment/Lights";

function PreviewStand() {
  return (
    <group position={[0, -0.2, 0]}>
      <mesh position={[0, -0.95, 0]} receiveShadow>
        <cylinderGeometry args={[0.65, 0.8, 0.12, 48]} />
        <meshStandardMaterial
          color="#d9dcc8"
          metalness={0.05}
          roughness={0.9}
        />
      </mesh>
      <mesh castShadow>
        <capsuleGeometry args={[0.38, 1.4, 12, 24]} />
        <meshStandardMaterial
          color="#f0e7d6"
          metalness={0.02}
          roughness={0.92}
        />
      </mesh>
    </group>
  );
}

export default function World() {
  const activeGarmentUrl = useEverStore((state) => state.activeGarmentUrl);

  useFrame(() => {});

  return (
    <EverProvider>
      <>
        <OrbitControls
          makeDefault
          minPolarAngle={0}
          maxPolarAngle={Math.PI / 1.75}
        />
        <Lights />

        <Stage
          intensity={0.6}
          environment="city"
          shadows={{ type: "contact", opacity: 0.2 }}
        >
          <Center>
            {activeGarmentUrl ? (
              <group position={[0, -0.85, 0]}>
                <GarmentModel url={activeGarmentUrl} />
              </group>
            ) : (
              <PreviewStand />
            )}
          </Center>
        </Stage>
      </>
    </EverProvider>
  );
}
