'use client'

import { useEffect, type ReactNode, type RefObject } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import type { PoseMapperResult } from '@/lib/ar/mhr-skeleton'

// ─── AR Lights ───

function ARLights() {
  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[2, 4, 3]} intensity={0.8} />
    </>
  )
}

// ─── AR Camera sync (orthographic bounds to viewport size) ───

function ARCameraSync() {
  const { camera, size } = useThree()

  useEffect(() => {
    // R3F orthographic camera exposes left/right/top/bottom as any
    const cam = camera as any
    if (cam.isOrthographicCamera) {
      const halfW = size.width / 2
      const halfH = size.height / 2
      cam.left = -halfW
      cam.right = halfW
      cam.top = halfH
      cam.bottom = -halfH
      cam.near = 0.1
      cam.far = 100
      cam.position.set(0, 0, 5)
      cam.updateProjectionMatrix()
    }
  }, [camera, size])

  return null
}

// ─── PoseConsumer: reads PoseMapper result in useFrame (GA-2-04) ───
// Placeholder — GA-4 will connect this to actual Bone quaternions

function PoseConsumer({ resultRef }: { resultRef: RefObject<PoseMapperResult | null> }) {
  useFrame(() => {
    // GA-4: will apply resultRef.current.boneRotations to Bone objects here
    // For now, no-op — result is available for DebugFab via the ref
  })
  return null
}

// ─── Main ARScene component ───

interface ARSceneProps {
  children?: ReactNode
  poseMapperResultRef?: RefObject<PoseMapperResult | null>
}

export default function ARScene({ children, poseMapperResultRef }: ARSceneProps) {
  return (
    <div className="absolute inset-0 w-full h-full z-10 pointer-events-none">
      <Canvas
        className="pointer-events-auto"
        orthographic
        camera={{
          position: [0, 0, 5],
          near: 0.1,
          far: 100,
          zoom: 1,
        }}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
        }}
        style={{ background: 'transparent' }}
      >
        <ARCameraSync />
        <ARLights />
        {poseMapperResultRef && <PoseConsumer resultRef={poseMapperResultRef} />}
        {children}
      </Canvas>
    </div>
  )
}
