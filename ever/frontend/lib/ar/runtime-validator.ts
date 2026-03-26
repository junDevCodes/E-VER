/**
 * Runtime GLB asset validator.
 *
 * Validates loaded Three.js scenes for:
 *   1. SkinnedMesh existence
 *   2. Skeleton bone count
 *   3. Garment-type required bones (via mhr-bones.ts contract)
 *   4. Bounding box scale sanity (0.01m ~ 10m)
 */

import * as THREE from 'three'
import { type GarmentType, GARMENT_REQUIRED_BONES } from './mhr-bones'

export interface ValidationCheck {
  name: string
  pass: boolean
  detail: string
}

export interface ValidationResult {
  pass: boolean
  checks: ValidationCheck[]
}

/**
 * Find all SkinnedMesh objects in a scene graph.
 */
export function findSkinnedMeshes(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const result: THREE.SkinnedMesh[] = []
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      result.push(obj as THREE.SkinnedMesh)
    }
  })
  return result
}

/**
 * Validate a loaded GLB scene for runtime use.
 *
 * @param scene - The loaded GLTF scene (THREE.Group)
 * @param garmentType - If provided, checks garment-type required bones
 * @returns ValidationResult with per-check details
 */
export function validateGlbScene(
  scene: THREE.Object3D,
  garmentType?: GarmentType,
): ValidationResult {
  const checks: ValidationCheck[] = []

  // 1. SkinnedMesh existence
  const meshes = findSkinnedMeshes(scene)
  checks.push({
    name: 'SkinnedMesh',
    pass: meshes.length > 0,
    detail:
      meshes.length > 0
        ? `Found ${meshes.length} SkinnedMesh(es)`
        : 'No SkinnedMesh found — static mesh cannot be posed',
  })

  if (meshes.length === 0) {
    return { pass: false, checks }
  }

  // 2. Skeleton bone count
  const skeleton = meshes[0].skeleton
  const boneCount = skeleton.bones.length
  checks.push({
    name: 'Skeleton',
    pass: boneCount > 0,
    detail:
      boneCount > 0
        ? `${boneCount} bones in skeleton`
        : 'Skeleton has 0 bones',
  })

  // 3. Required bones (garment type)
  if (garmentType) {
    const required = GARMENT_REQUIRED_BONES[garmentType]
    const boneNames = new Set(skeleton.bones.map((b) => b.name))
    const missing = required.filter((b) => !boneNames.has(b))
    checks.push({
      name: 'RequiredBones',
      pass: missing.length === 0,
      detail:
        missing.length === 0
          ? `All ${required.length} required ${garmentType} bones present`
          : `Missing ${missing.length}/${required.length} bone(s): ${missing.join(', ')}`,
    })
  }

  // 4. Scale sanity (bounding box max dimension 0.01m ~ 10m)
  const bbox = new THREE.Box3().setFromObject(scene)
  const size = bbox.getSize(new THREE.Vector3())
  const maxDim = Math.max(size.x, size.y, size.z)
  const scaleOk = maxDim > 0.01 && maxDim < 10
  checks.push({
    name: 'Scale',
    pass: scaleOk,
    detail: scaleOk
      ? `Max dimension: ${maxDim.toFixed(3)}m (valid)`
      : `Max dimension ${maxDim.toFixed(3)}m outside range [0.01, 10]m`,
  })

  return {
    pass: checks.every((c) => c.pass),
    checks,
  }
}
