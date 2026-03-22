/**
 * AvatarLoader — loads rigged_avatar.glb and extracts skeleton data.
 *
 * Provides:
 *   - scene: the loaded Three.js scene graph
 *   - skinnedMesh: the first SkinnedMesh
 *   - skeleton: THREE.Skeleton with bones + boneInverses
 *   - boneMap: bone name → THREE.Bone lookup
 *   - bindMatrix: the mesh bind matrix (for garment rebinding)
 */

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { findSkinnedMeshes } from './runtime-validator'

export interface AvatarData {
  scene: THREE.Group
  skinnedMesh: THREE.SkinnedMesh
  skeleton: THREE.Skeleton
  bones: THREE.Bone[]
  boneMap: Map<string, THREE.Bone>
  bindMatrix: THREE.Matrix4
}

let _loader: GLTFLoader | null = null

function getLoader(): GLTFLoader {
  if (!_loader) {
    _loader = new GLTFLoader()
  }
  return _loader
}

/**
 * Load a rigged avatar GLB and extract skeleton data.
 *
 * @param url - Path to the avatar GLB (e.g. '/models/rigged_avatar.glb')
 * @returns AvatarData with skeleton, bones, and bind matrix
 * @throws If GLB has no SkinnedMesh
 */
export async function loadAvatar(url: string): Promise<AvatarData> {
  const gltf = await getLoader().loadAsync(url)
  const scene = gltf.scene

  const meshes = findSkinnedMeshes(scene)
  if (meshes.length === 0) {
    throw new Error(`Avatar GLB has no SkinnedMesh: ${url}`)
  }

  const skinnedMesh = meshes[0]
  const skeleton = skinnedMesh.skeleton
  const bones = skeleton.bones
  const bindMatrix = skinnedMesh.bindMatrix.clone()

  const boneMap = new Map<string, THREE.Bone>()
  for (const bone of bones) {
    boneMap.set(bone.name, bone)
  }

  return { scene, skinnedMesh, skeleton, bones, boneMap, bindMatrix }
}

/**
 * Dispose avatar resources.
 */
export function disposeAvatar(data: AvatarData): void {
  data.skinnedMesh.geometry.dispose()
  const mat = data.skinnedMesh.material
  if (Array.isArray(mat)) {
    mat.forEach((m) => m.dispose())
  } else {
    mat.dispose()
  }
}
