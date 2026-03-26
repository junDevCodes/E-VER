/**
 * GPU resource disposal utilities for Three.js scenes.
 *
 * Traverses the entire scene graph and disposes all geometry,
 * materials, and textures to prevent GPU memory leaks.
 */

import * as THREE from 'three'

/**
 * Dispose all GPU resources in a scene graph.
 * Handles: Geometry, Material (single + array), Textures (map, normalMap, etc.)
 */
export function disposeSceneResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return

    // Geometry
    mesh.geometry?.dispose()

    // Materials
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]

    for (const mat of materials) {
      if (!mat) continue
      disposeMaterialTextures(mat as THREE.MeshStandardMaterial)
      mat.dispose()
    }
  })
}

/** Dispose all texture maps attached to a material. */
function disposeMaterialTextures(mat: THREE.MeshStandardMaterial): void {
  const textureProps: (keyof THREE.MeshStandardMaterial)[] = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'alphaMap',
    'envMap',
    'lightMap',
    'bumpMap',
    'displacementMap',
  ]

  for (const prop of textureProps) {
    const tex = mat[prop]
    if (tex && tex instanceof THREE.Texture) {
      tex.dispose()
    }
  }
}
