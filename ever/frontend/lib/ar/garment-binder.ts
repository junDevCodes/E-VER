/**
 * GarmentBinder — rebinds garment SkinnedMesh(es) to the avatar skeleton.
 *
 * Both garment and avatar use the same MHR 126-bone armature, so bone indices
 * match 1:1. This module validates that assumption before calling bind().
 */

import * as THREE from 'three'

export interface RebindResult {
  success: boolean
  meshCount: number
  boneCount: number
  warnings: string[]
}

/**
 * Rebind garment SkinnedMesh(es) to the avatar's skeleton.
 *
 * After rebinding, posing the avatar skeleton also poses the garment.
 *
 * @param garmentMeshes - SkinnedMeshes from garment-loader
 * @param avatarSkeleton - Skeleton from avatar-loader
 * @param bindMatrix - Bind matrix from avatar-loader
 * @returns RebindResult with diagnostics
 * @throws If garment bones are not a subset of avatar bones
 */
export function rebindGarment(
  garmentMeshes: THREE.SkinnedMesh[],
  avatarSkeleton: THREE.Skeleton,
  bindMatrix: THREE.Matrix4,
): RebindResult {
  const warnings: string[] = []

  if (garmentMeshes.length === 0) {
    throw new Error('No garment meshes to rebind')
  }

  const avatarBoneNames = new Set(avatarSkeleton.bones.map((b) => b.name))

  for (const mesh of garmentMeshes) {
    const garmentBones = mesh.skeleton.bones
    const missing = garmentBones
      .map((b) => b.name)
      .filter((name) => !avatarBoneNames.has(name))

    if (missing.length > 0) {
      throw new Error(
        `Garment bone(s) not found in avatar skeleton: ${missing.join(', ')}`,
      )
    }

    // Verify bone count matches (both should be 126 for MHR)
    if (garmentBones.length !== avatarSkeleton.bones.length) {
      warnings.push(
        `Bone count mismatch: garment=${garmentBones.length}, avatar=${avatarSkeleton.bones.length}`,
      )
    }

    // Verify bone order matches (index-based skinning requires same order)
    let orderMismatch = false
    for (let i = 0; i < garmentBones.length; i++) {
      if (garmentBones[i].name !== avatarSkeleton.bones[i]?.name) {
        orderMismatch = true
        break
      }
    }
    if (orderMismatch) {
      throw new Error(
        'Bone order differs between garment and avatar — index-based skinning will produce corrupted mesh. ' +
          'Ensure garment and avatar are exported from the same armature with identical joint order.',
      )
    }

    mesh.bind(avatarSkeleton, bindMatrix)
  }

  return {
    success: true,
    meshCount: garmentMeshes.length,
    boneCount: avatarSkeleton.bones.length,
    warnings,
  }
}
