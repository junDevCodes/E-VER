'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, Grid } from '@react-three/drei'
import * as THREE from 'three'

import { loadAvatar, disposeAvatar, type AvatarData } from '@/lib/ar/avatar-loader'
import { loadGarment, disposeGarment, type GarmentData } from '@/lib/ar/garment-loader'
import { rebindGarment } from '@/lib/ar/garment-binder'
import type { GarmentType } from '@/lib/ar/mhr-bones'
import DebugPosePlayer from './DebugPosePlayer'

// ─── Available models ────────────────────────────────────────────────

const AVATAR_URL = '/models/rigged_avatar.glb'

interface GarmentOption {
  label: string
  url: string
  type: GarmentType
  expectFail?: boolean
}

const GARMENT_OPTIONS: GarmentOption[] = [
  { label: 'garment_L_vol.glb (두께+리깅)', url: '/models/garment_L_vol.glb', type: 'upper' },
  { label: 'garment_L.glb (리깅됨)', url: '/models/garment_L.glb', type: 'upper' },
  { label: 'trellis2_output.glb (정적 — REJECT 예상)', url: '/models/trellis2_output.glb', type: 'upper', expectFail: true },
]

// ─── FPS Counter ─────────────────────────────────────────────────────

function FpsCounter({ onFps }: { onFps: (fps: number) => void }) {
  const frames = useRef(0)
  const lastTime = useRef(performance.now())

  useFrame(() => {
    frames.current++
    const now = performance.now()
    const delta = now - lastTime.current
    if (delta >= 1000) {
      onFps(Math.round((frames.current * 1000) / delta))
      frames.current = 0
      lastTime.current = now
    }
  })

  return null
}

// ─── Inner R3F Scene ─────────────────────────────────────────────────

interface SceneContentProps {
  garmentUrl: string
  garmentType: GarmentType
  loadKey: number
  onBoneMapReady: (boneMap: Map<string, THREE.Bone>) => void
  onError: (msg: string) => void
  onStatus: (msg: string) => void
  onFps: (fps: number) => void
}

function SceneContent({
  garmentUrl,
  garmentType,
  loadKey,
  onBoneMapReady,
  onError,
  onStatus,
  onFps,
}: SceneContentProps) {
  const { scene } = useThree()
  const avatarRef = useRef<AvatarData | null>(null)
  const garmentRef = useRef<GarmentData | null>(null)

  useEffect(() => {
    let disposed = false

    async function init() {
      // Clean up previous garment
      if (garmentRef.current) {
        scene.remove(garmentRef.current.scene)
        disposeGarment(garmentRef.current)
        garmentRef.current = null
      }

      try {
        // 1. Load avatar (only once)
        if (!avatarRef.current) {
          onStatus('Loading avatar...')
          const avatar = await loadAvatar(AVATAR_URL)
          if (disposed) {
            disposeAvatar(avatar)
            return
          }
          avatarRef.current = avatar

          // Semi-transparent avatar
          avatar.scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh
            if (mesh.isMesh && mesh.material) {
              const mat = mesh.material as THREE.MeshStandardMaterial
              if (mat.isMeshStandardMaterial) {
                mat.transparent = true
                mat.opacity = 0.3
                mat.depthWrite = false
              }
            }
          })
          scene.add(avatar.scene)
        }

        // 2. Load garment
        onStatus(`Loading garment: ${garmentUrl}...`)
        onError('')
        const garment = await loadGarment(garmentUrl, garmentType)
        if (disposed) {
          disposeGarment(garment)
          return
        }
        garmentRef.current = garment

        // 3. Rebind
        const avatar = avatarRef.current!
        const result = rebindGarment(
          garment.meshes,
          avatar.skeleton,
          avatar.bindMatrix,
        )
        scene.add(garment.scene)
        onBoneMapReady(avatar.boneMap)

        const warnStr =
          result.warnings.length > 0
            ? ` (warnings: ${result.warnings.join('; ')})`
            : ''
        onStatus(
          `Ready — ${result.boneCount} bones, ${result.meshCount} mesh(es)${warnStr}`,
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        onError(msg)
        onStatus('Load failed')
        // Clean up partially-loaded garment to prevent GPU resource leak
        if (garmentRef.current) {
          scene.remove(garmentRef.current.scene)
          disposeGarment(garmentRef.current)
          garmentRef.current = null
        }
      }
    }

    init()

    return () => {
      disposed = true
    }
    // deps: loadKey만 사용 — garmentUrl/garmentType은 selectedIdx 변경 시
    // loadKey 증가를 통해 간접 트리거됨. 직접 deps에 넣으면 무한 리로드 위험.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (avatarRef.current) {
        scene.remove(avatarRef.current.scene)
        disposeAvatar(avatarRef.current)
      }
      if (garmentRef.current) {
        scene.remove(garmentRef.current.scene)
        disposeGarment(garmentRef.current)
      }
    }
  }, [scene])

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 10, 5]} intensity={1.0} castShadow />
      <directionalLight position={[-5, 5, -5]} intensity={0.4} />
      <OrbitControls
        makeDefault
        target={[0, 0.9, 0]}
        minDistance={0.5}
        maxDistance={5}
        minPolarAngle={0}
        maxPolarAngle={Math.PI * 0.85}
      />
      <Grid
        args={[10, 10]}
        position={[0, 0, 0]}
        cellSize={0.1}
        cellThickness={0.5}
        cellColor="#444"
        sectionSize={1}
        sectionThickness={1}
        sectionColor="#666"
        fadeDistance={5}
        infiniteGrid
      />
      <FpsCounter onFps={onFps} />
    </>
  )
}

// ─── Main Component ──────────────────────────────────────────────────

export default function TryOnScene() {
  const [boneMap, setBoneMap] = useState<Map<string, THREE.Bone> | null>(null)
  const [status, setStatus] = useState('Initializing...')
  const [error, setError] = useState<string | null>(null)
  const [fps, setFps] = useState(0)
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [loadKey, setLoadKey] = useState(0)

  const selected = GARMENT_OPTIONS[selectedIdx]

  const handleBoneMapReady = useCallback((map: Map<string, THREE.Bone>) => {
    setBoneMap(map)
  }, [])

  const handleError = useCallback((msg: string) => {
    if (msg) setError(msg)
    else setError(null)
  }, [])

  const handleStatus = useCallback((msg: string) => {
    setStatus(msg)
  }, [])

  const handleGarmentChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const idx = Number(e.target.value)
      setSelectedIdx(idx)
      setError(null)
      setBoneMap(null)
      setLoadKey((k) => k + 1)
    },
    [],
  )

  return (
    <div className="relative w-full h-full bg-gray-950">
      {/* Status bar */}
      <div className="absolute left-4 top-4 z-20 space-y-2">
        {/* Garment selector */}
        <div className="bg-gray-900/90 text-white rounded-lg px-3 py-2 text-xs">
          <label className="block text-gray-400 mb-1">Garment Model</label>
          <select
            value={selectedIdx}
            onChange={handleGarmentChange}
            className="bg-gray-800 text-white rounded px-2 py-1 text-xs w-full"
          >
            {GARMENT_OPTIONS.map((opt, i) => (
              <option key={opt.url} value={i}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Status + FPS */}
        <div className="bg-gray-900/90 text-white rounded-lg px-3 py-2 text-xs max-w-sm">
          {error ? (
            <div className="space-y-1">
              <div className="text-red-400 font-bold">
                {selected.expectFail ? '✓ REJECTED (expected)' : '✗ ERROR'}
              </div>
              <div className="text-red-300 text-[10px] whitespace-pre-wrap max-h-32 overflow-y-auto">
                {error}
              </div>
            </div>
          ) : (
            <span className="text-gray-300">{status}</span>
          )}
          <div className="mt-1 text-gray-500">
            FPS: <span className={fps >= 30 ? 'text-green-400' : 'text-yellow-400'}>{fps}</span>
          </div>
        </div>
      </div>

      {/* R3F Canvas */}
      <Canvas
        camera={{ position: [0, 1, 2.5], fov: 50, near: 0.01, far: 100 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
        className="w-full h-full"
      >
        <SceneContent
          garmentUrl={selected.url}
          garmentType={selected.type}
          loadKey={loadKey}
          onBoneMapReady={handleBoneMapReady}
          onError={handleError}
          onStatus={handleStatus}
          onFps={setFps}
        />
      </Canvas>

      {/* Debug pose controls */}
      <DebugPosePlayer boneMap={boneMap} />
    </div>
  )
}
