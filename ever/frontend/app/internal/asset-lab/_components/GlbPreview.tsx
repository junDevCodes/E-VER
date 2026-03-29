'use client'

import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { Center, OrbitControls, Stage } from '@react-three/drei'
import { useGLTF } from '@react-three/drei'

function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url, '/draco/')
  return <primitive object={scene} />
}

export default function GlbPreview({ url, title }: { url: string; title?: string }) {
  return (
    <div style={{ border: '1px solid rgba(28,44,61,0.12)', borderRadius: 8, overflow: 'hidden' }}>
      {title && (
        <div style={{ padding: '8px 12px', fontSize: 13, fontWeight: 600, borderBottom: '1px solid rgba(28,44,61,0.12)' }}>
          {title}
        </div>
      )}
      <div style={{ height: 400, background: '#f5f5f5' }}>
        <Canvas camera={{ position: [0, 0, 3], fov: 50 }}>
          <Suspense fallback={null}>
            <Stage adjustCamera intensity={0.5}>
              <Center>
                <Model url={url} />
              </Center>
            </Stage>
          </Suspense>
          <OrbitControls />
        </Canvas>
      </div>
    </div>
  )
}
