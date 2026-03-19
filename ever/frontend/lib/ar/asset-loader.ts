/**
 * GLB asset loader with IndexedDB caching.
 *
 * Handles avatar and garment GLB loading with:
 * - IndexedDB blob caching (skip re-downloading 35MB+ files)
 * - GLTFLoader + optional DRACOLoader
 * - Bone map extraction for SkinnedMesh animation
 * - Progress callbacks
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

// ─── Constants ──────────────────────────────────────────────────────

const IDB_NAME = 'ever-ar-cache'
const IDB_VERSION = 1
const IDB_STORE = 'glb-blobs'

/** Default avatar GLB URL (public/ in dev, CDN in prod) */
export const AVATAR_GLB_URL = '/models/rigged_avatar.glb'

/** Default garment GLB URL (placeholder) */
export const DEFAULT_GARMENT_GLB_URL = '/models/trellis2_output.glb'

// ─── Types ──────────────────────────────────────────────────────────

export type AssetLoadState = 'idle' | 'loading' | 'ready' | 'error'

export interface AssetLoadProgress {
  loaded: number
  total: number
  percent: number
}

export interface LoadGLBOptions {
  onProgress?: (progress: AssetLoadProgress) => void
  useDraco?: boolean
  dracoDecoderPath?: string
  skipCache?: boolean
}

export interface LoadGLBResult {
  gltf: GLTF
  fromCache: boolean
}

export interface ArmatureValidation {
  valid: boolean
  missing: string[]
  found: string[]
}

// ─── IndexedDB Cache ────────────────────────────────────────────────

function openCacheDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'))
      return
    }
    const request = indexedDB.open(IDB_NAME, IDB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function getCachedBlob(key: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openCacheDB()
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const store = tx.objectStore(IDB_STORE)
      const req = store.get(key)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => resolve(null)
      tx.oncomplete = () => db.close()
    })
  } catch {
    return null
  }
}

async function setCachedBlob(key: string, data: ArrayBuffer): Promise<void> {
  try {
    const db = await openCacheDB()
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      const store = tx.objectStore(IDB_STORE)
      store.put(data, key)
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        resolve()
      }
    })
  } catch {
    // Cache write failure is non-fatal
  }
}

// ─── Loader singleton ───────────────────────────────────────────────

let _gltfLoader: GLTFLoader | null = null
let _dracoLoader: DRACOLoader | null = null

function getGLTFLoader(useDraco: boolean, dracoDecoderPath?: string): GLTFLoader {
  if (!_gltfLoader) {
    _gltfLoader = new GLTFLoader()
  }
  if (useDraco && !_dracoLoader) {
    _dracoLoader = new DRACOLoader()
    _dracoLoader.setDecoderPath(dracoDecoderPath || '/draco/')
    _gltfLoader.setDRACOLoader(_dracoLoader)
  }
  return _gltfLoader
}

// ─── Core loader ────────────────────────────────────────────────────

/**
 * Load a GLB file with IndexedDB caching.
 * First load: fetch → cache → parse.
 * Subsequent loads: cache → parse (skip network).
 */
export async function loadGLBWithCache(
  url: string,
  options: LoadGLBOptions = {},
): Promise<LoadGLBResult> {
  const { onProgress, useDraco = false, dracoDecoderPath, skipCache = false } = options
  const loader = getGLTFLoader(useDraco, dracoDecoderPath)

  // Try cache first
  if (!skipCache) {
    const cached = await getCachedBlob(url)
    if (cached) {
      onProgress?.({ loaded: cached.byteLength, total: cached.byteLength, percent: 100 })
      const gltf = await parseGLB(loader, cached)
      return { gltf, fromCache: true }
    }
  }

  // Fetch with progress
  const arrayBuffer = await fetchWithProgress(url, onProgress)

  // Cache the blob (non-blocking)
  if (!skipCache) {
    setCachedBlob(url, arrayBuffer).catch(() => {})
  }

  // Parse
  const gltf = await parseGLB(loader, arrayBuffer)
  return { gltf, fromCache: false }
}

async function fetchWithProgress(
  url: string,
  onProgress?: (progress: AssetLoadProgress) => void,
): Promise<ArrayBuffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`)

  const contentLength = response.headers.get('content-length')
  const total = contentLength ? parseInt(contentLength, 10) : 0

  if (!response.body || !total) {
    const buffer = await response.arrayBuffer()
    onProgress?.({ loaded: buffer.byteLength, total: buffer.byteLength, percent: 100 })
    return buffer
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    onProgress?.({ loaded, total, percent: Math.round((loaded / total) * 100) })
  }

  const result = new Uint8Array(loaded)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  return result.buffer as ArrayBuffer
}

function parseGLB(loader: GLTFLoader, buffer: ArrayBuffer): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject)
  })
}

// ─── Bone map utilities ─────────────────────────────────────────────

/**
 * Traverse a loaded GLTF scene and collect all Bone objects by name.
 */
export function buildBoneMap(root: THREE.Object3D): Map<string, THREE.Bone> {
  const map = new Map<string, THREE.Bone>()
  root.traverse((child) => {
    if ((child as THREE.Bone).isBone) {
      map.set(child.name, child as THREE.Bone)
    }
  })
  return map
}

/**
 * Find all SkinnedMesh objects in a scene.
 */
export function findSkinnedMeshes(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((child) => {
    if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
      meshes.push(child as THREE.SkinnedMesh)
    }
  })
  return meshes
}

/**
 * Validate that a loaded model has bones matching the MHR controlled bone set.
 * Returns which bones are present and which are missing.
 */
export function validateMHRArmature(
  boneMap: Map<string, THREE.Bone>,
  requiredBones: readonly string[],
): ArmatureValidation {
  const missing: string[] = []
  const found: string[] = []
  for (const name of requiredBones) {
    if (boneMap.has(name)) {
      found.push(name)
    } else {
      missing.push(name)
    }
  }
  return { valid: missing.length === 0, missing, found }
}

/**
 * Clear the IndexedDB GLB cache.
 */
export async function clearAssetCache(): Promise<void> {
  try {
    const db = await openCacheDB()
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      const store = tx.objectStore(IDB_STORE)
      store.clear()
      tx.oncomplete = () => {
        db.close()
        resolve()
      }
      tx.onerror = () => {
        db.close()
        resolve()
      }
    })
  } catch {
    // Non-fatal
  }
}

/**
 * Dispose of loader singletons (cleanup).
 */
export function disposeLoaders(): void {
  if (_dracoLoader) {
    _dracoLoader.dispose()
    _dracoLoader = null
  }
  _gltfLoader = null
}
