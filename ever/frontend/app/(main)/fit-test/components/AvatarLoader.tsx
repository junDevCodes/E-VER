/**
 * AvatarLoader — R3F component that loads avatar + garment GLBs.
 *
 * GA-3: Loads rigged_avatar.glb (hidden) and garment GLB (visible).
 * Builds bone map for GA-4 PoseMapper binding.
 * Reports loading state for DebugFab display.
 */
'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  loadGLBWithCache,
  buildBoneMap,
  findSkinnedMeshes,
  validateMHRArmature,
  disposeLoaders,
  AVATAR_GLB_URL,
  DEFAULT_GARMENT_GLB_URL,
} from '@/lib/ar/asset-loader'
import type { AssetLoadProgress } from '@/lib/ar/asset-loader'
import { CONTROLLED_BONES } from '@/lib/ar/mhr-skeleton'

// ─── Types ──────────────────────────────────────────────────────────

export interface AssetState {
  avatarState: 'idle' | 'loading' | 'ready' | 'error'
  garmentState: 'idle' | 'loading' | 'ready' | 'error'
  avatarProgress: number
  garmentProgress: number
  boneCount: number
  skinnedMeshCount: number
  armatureValid: boolean
  armatureMissing: string[]
  avatarFromCache: boolean
  garmentFromCache: boolean
  error: string | null
}

export const INITIAL_ASSET_STATE: AssetState = {
  avatarState: 'idle',
  garmentState: 'idle',
  avatarProgress: 0,
  garmentProgress: 0,
  boneCount: 0,
  skinnedMeshCount: 0,
  armatureValid: false,
  armatureMissing: [],
  avatarFromCache: false,
  garmentFromCache: false,
  error: null,
}

interface AvatarLoaderProps {
  avatarUrl?: string
  garmentUrl?: string | null
  boneMapRef: React.MutableRefObject<Map<string, THREE.Bone>>
  skinnedMeshesRef: React.MutableRefObject<THREE.SkinnedMesh[]>
  onStateChange?: (state: AssetState) => void
}

// ─── Component ──────────────────────────────────────────────────────

export default function AvatarLoader({
  avatarUrl = AVATAR_GLB_URL,
  garmentUrl = DEFAULT_GARMENT_GLB_URL,
  boneMapRef,
  skinnedMeshesRef,
  onStateChange,
}: AvatarLoaderProps) {
  const { scene } = useThree()
  const avatarGroupRef = useRef<THREE.Group | null>(null)
  const garmentGroupRef = useRef<THREE.Group | null>(null)
  const stateRef = useRef<AssetState>({ ...INITIAL_ASSET_STATE })
  const mountedRef = useRef(true)

  const updateState = useCallback(
    (patch: Partial<AssetState>) => {
      stateRef.current = { ...stateRef.current, ...patch }
      onStateChange?.({ ...stateRef.current })
    },
    [onStateChange],
  )

  // ─── Avatar loading ───

  useEffect(() => {
    mountedRef.current = true
    let avatarScene: THREE.Group | null = null

    updateState({ avatarState: 'loading', avatarProgress: 0 })

    loadGLBWithCache(avatarUrl, {
      onProgress: (p: AssetLoadProgress) => {
        if (mountedRef.current) {
          updateState({ avatarProgress: p.percent })
        }
      },
    })
      .then(({ gltf, fromCache }) => {
        if (!mountedRef.current) return

        avatarScene = gltf.scene
        avatarScene.visible = false
        avatarScene.name = 'avatar-root'

        // Build bone map
        const boneMap = buildBoneMap(avatarScene)
        boneMapRef.current = boneMap

        // Validate armature
        const validation = validateMHRArmature(boneMap, CONTROLLED_BONES)

        // Find skinned meshes in avatar
        const meshes = findSkinnedMeshes(avatarScene)

        // Add to R3F scene
        scene.add(avatarScene)
        avatarGroupRef.current = avatarScene

        updateState({
          avatarState: 'ready',
          avatarProgress: 100,
          boneCount: boneMap.size,
          armatureValid: validation.valid,
          armatureMissing: validation.missing,
          avatarFromCache: fromCache,
        })

        // Log bone info for debugging
        if (process.env.NODE_ENV !== 'production') {
          console.log(
            `[AvatarLoader] Avatar loaded: ${boneMap.size} bones, ${meshes.length} skinned meshes, ` +
              `armature ${validation.valid ? 'VALID' : `INVALID (missing: ${validation.missing.join(', ')})`}, ` +
              `cache: ${fromCache}`,
          )
        }
      })
      .catch((err) => {
        if (!mountedRef.current) return
        const message = err instanceof Error ? err.message : String(err)
        updateState({
          avatarState: 'error',
          error: `Avatar load failed: ${message}`,
        })
        console.error('[AvatarLoader] Avatar load failed:', err)
      })

    return () => {
      mountedRef.current = false
      if (avatarScene && avatarGroupRef.current) {
        scene.remove(avatarGroupRef.current)
        avatarGroupRef.current = null
      }
      boneMapRef.current = new Map()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarUrl])

  // ─── Garment loading ───

  useEffect(() => {
    if (!garmentUrl) {
      updateState({ garmentState: 'idle' })
      return
    }

    let garmentScene: THREE.Group | null = null
    updateState({ garmentState: 'loading', garmentProgress: 0 })

    loadGLBWithCache(garmentUrl, {
      onProgress: (p: AssetLoadProgress) => {
        if (mountedRef.current) {
          updateState({ garmentProgress: p.percent })
        }
      },
    })
      .then(({ gltf, fromCache }) => {
        if (!mountedRef.current) return

        garmentScene = gltf.scene
        garmentScene.visible = true
        garmentScene.name = 'garment-root'

        // Find skinned meshes in garment
        const meshes = findSkinnedMeshes(garmentScene)
        skinnedMeshesRef.current = meshes

        // Check if garment has MHR-compatible armature
        const garmentBones = buildBoneMap(garmentScene)
        const validation = validateMHRArmature(garmentBones, CONTROLLED_BONES)

        // Add to R3F scene
        scene.add(garmentScene)
        garmentGroupRef.current = garmentScene

        updateState({
          garmentState: 'ready',
          garmentProgress: 100,
          skinnedMeshCount: meshes.length,
          garmentFromCache: fromCache,
        })

        if (process.env.NODE_ENV !== 'production') {
          console.log(
            `[AvatarLoader] Garment loaded: ${meshes.length} skinned meshes, ` +
              `${garmentBones.size} bones, armature ${validation.valid ? 'compatible' : 'static/incompatible'}, ` +
              `cache: ${fromCache}`,
          )
        }
      })
      .catch((err) => {
        if (!mountedRef.current) return
        const message = err instanceof Error ? err.message : String(err)
        updateState({
          garmentState: 'error',
          error: `Garment load failed: ${message}`,
        })
        console.error('[AvatarLoader] Garment load failed:', err)
      })

    return () => {
      if (garmentScene && garmentGroupRef.current) {
        scene.remove(garmentGroupRef.current)
        garmentGroupRef.current = null
      }
      skinnedMeshesRef.current = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [garmentUrl])

  // ─── Cleanup loaders on unmount ───

  useEffect(() => {
    return () => {
      disposeLoaders()
    }
  }, [])

  // R3F component — no JSX rendering (objects added imperatively to scene)
  return null
}
