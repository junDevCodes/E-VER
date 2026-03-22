/**
 * GarmentLoader — loads garment GLBs with DRACO support + runtime validation.
 *
 * Pipeline: GLTFLoader.loadAsync → validateGlbScene → extract SkinnedMeshes
 * Throws on validation failure (no SkinnedMesh, missing bones, bad scale).
 */

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { type GarmentType } from './mhr-bones'
import { validateGlbScene, findSkinnedMeshes } from './runtime-validator'

export interface GarmentData {
  scene: THREE.Group
  meshes: THREE.SkinnedMesh[]
  garmentType: GarmentType
}

let _loader: GLTFLoader | null = null

function getLoader(): GLTFLoader {
  if (!_loader) {
    _loader = new GLTFLoader()
    const draco = new DRACOLoader()
    draco.setDecoderPath(
      'https://www.gstatic.com/draco/versioned/decoders/1.5.7/',
    )
    _loader.setDRACOLoader(draco)
  }
  return _loader
}

/**
 * Load a garment GLB, validate it, and return SkinnedMeshes.
 *
 * @param url - Path to garment GLB (e.g. '/models/garment_L.glb')
 * @param garmentType - 'upper' | 'lower' | 'full' — determines required bones
 * @returns GarmentData with validated meshes
 * @throws If validation fails (no SkinnedMesh, missing bones, bad scale)
 */
export async function loadGarment(
  url: string,
  garmentType: GarmentType = 'upper',
): Promise<GarmentData> {
  const gltf = await getLoader().loadAsync(url)
  const scene = gltf.scene

  const result = validateGlbScene(scene, garmentType)
  if (!result.pass) {
    const fails = result.checks
      .filter((c) => !c.pass)
      .map((c) => `  - ${c.name}: ${c.detail}`)
      .join('\n')
    throw new Error(`Garment validation failed (${url}):\n${fails}`)
  }

  const meshes = findSkinnedMeshes(scene)

  return { scene, meshes, garmentType }
}

/**
 * Dispose garment GPU resources (geometry + materials).
 */
export function disposeGarment(data: GarmentData): void {
  for (const mesh of data.meshes) {
    mesh.geometry.dispose()
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => m.dispose())
    } else {
      mesh.material.dispose()
    }
  }
}
