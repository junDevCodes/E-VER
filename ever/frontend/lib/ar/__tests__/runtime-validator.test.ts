import { describe, it, expect, vi } from 'vitest'
import { validateGlbScene, findSkinnedMeshes } from '../runtime-validator'

// ─── Mock helpers ──────────────────────────────────────────────────────

function makeBone(name: string) {
  return { name, isObject3D: true }
}

function makeSkeleton(boneNames: string[]) {
  return {
    bones: boneNames.map(makeBone),
    boneInverses: boneNames.map(() => ({})),
  }
}

/**
 * Build a mock scene with optional SkinnedMesh + bounding box.
 */
function mockScene(opts: {
  boneNames?: string[]
  bboxMin?: [number, number, number]
  bboxMax?: [number, number, number]
  hasSkinnedMesh?: boolean
}) {
  const {
    boneNames = [],
    bboxMin = [0, 0, 0],
    bboxMax = [1, 1, 1],
    hasSkinnedMesh = true,
  } = opts

  const skeleton = makeSkeleton(boneNames)
  const children: unknown[] = []

  if (hasSkinnedMesh) {
    children.push({
      isSkinnedMesh: true,
      skeleton,
      name: 'garment_mesh',
    })
  }

  const scene = {
    isGroup: true,
    traverse(cb: (obj: unknown) => void) {
      cb(scene)
      for (const child of children) {
        cb(child)
      }
    },
  }

  // Monkey-patch THREE.Box3.setFromObject & getSize
  // We can't use real Three.js in Node, so we mock the module
  return { scene, bboxMin, bboxMax }
}

// ─── Mock Three.js ─────────────────────────────────────────────────────

vi.mock('three', () => {
  class Vector3 {
    x = 0
    y = 0
    z = 0
  }

  class Box3 {
    min = new Vector3()
    max = new Vector3()

    // setFromObject stores bbox values from the scene's __bbox metadata
    setFromObject(obj: { __bboxMin?: number[]; __bboxMax?: number[] }) {
      const lo = obj.__bboxMin ?? [0, 0, 0]
      const hi = obj.__bboxMax ?? [1, 1, 1]
      this.min.x = lo[0]
      this.min.y = lo[1]
      this.min.z = lo[2]
      this.max.x = hi[0]
      this.max.y = hi[1]
      this.max.z = hi[2]
      return this
    }

    getSize(target: InstanceType<typeof Vector3>) {
      target.x = this.max.x - this.min.x
      target.y = this.max.y - this.min.y
      target.z = this.max.z - this.min.z
      return target
    }
  }

  return { Box3, Vector3 }
})

// ─── Helper to build scene with bbox metadata ──────────────────────────

function buildScene(opts: {
  boneNames?: string[]
  bboxMin?: [number, number, number]
  bboxMax?: [number, number, number]
  hasSkinnedMesh?: boolean
}) {
  const {
    boneNames = [],
    bboxMin = [0, 0, 0],
    bboxMax = [1, 1, 1],
    hasSkinnedMesh = true,
  } = opts

  const skeleton = makeSkeleton(boneNames)
  const children: unknown[] = []

  if (hasSkinnedMesh) {
    children.push({
      isSkinnedMesh: true,
      skeleton,
      name: 'garment_mesh',
    })
  }

  const scene = {
    isGroup: true,
    // bbox metadata for mocked Box3.setFromObject
    __bboxMin: bboxMin,
    __bboxMax: bboxMax,
    traverse(cb: (obj: unknown) => void) {
      cb(scene)
      for (const child of children) {
        cb(child)
      }
    },
  }

  return scene as unknown as THREE.Object3D
}

// ─── Import after mock ─────────────────────────────────────────────────

import type * as THREE from 'three'

// ─── Tests ─────────────────────────────────────────────────────────────

describe('findSkinnedMeshes', () => {
  it('returns empty for scene with no SkinnedMesh', () => {
    const scene = buildScene({ hasSkinnedMesh: false })
    expect(findSkinnedMeshes(scene)).toHaveLength(0)
  })

  it('returns SkinnedMesh when present', () => {
    const scene = buildScene({ boneNames: ['root'], hasSkinnedMesh: true })
    const meshes = findSkinnedMeshes(scene)
    expect(meshes).toHaveLength(1)
    expect(meshes[0].isSkinnedMesh).toBe(true)
  })
})

describe('validateGlbScene', () => {
  it('FAIL: no SkinnedMesh → pass=false', () => {
    const scene = buildScene({ hasSkinnedMesh: false })
    const result = validateGlbScene(scene)
    expect(result.pass).toBe(false)
    expect(result.checks[0].name).toBe('SkinnedMesh')
    expect(result.checks[0].pass).toBe(false)
  })

  it('PASS: valid SkinnedMesh with bones + normal scale', () => {
    const scene = buildScene({
      boneNames: ['root', 'c_spine0', 'c_spine1'],
      bboxMin: [-0.5, 0, -0.2],
      bboxMax: [0.5, 1.7, 0.2],
    })
    const result = validateGlbScene(scene)
    expect(result.pass).toBe(true)
    expect(result.checks.find((c) => c.name === 'SkinnedMesh')?.pass).toBe(true)
    expect(result.checks.find((c) => c.name === 'Skeleton')?.pass).toBe(true)
    expect(result.checks.find((c) => c.name === 'Scale')?.pass).toBe(true)
  })

  it('FAIL: scale too large (>10m)', () => {
    const scene = buildScene({
      boneNames: ['root'],
      bboxMin: [0, 0, 0],
      bboxMax: [100, 100, 100],
    })
    const result = validateGlbScene(scene)
    expect(result.pass).toBe(false)
    const scaleCheck = result.checks.find((c) => c.name === 'Scale')
    expect(scaleCheck?.pass).toBe(false)
  })

  it('FAIL: scale too small (<0.01m)', () => {
    const scene = buildScene({
      boneNames: ['root'],
      bboxMin: [0, 0, 0],
      bboxMax: [0.001, 0.001, 0.001],
    })
    const result = validateGlbScene(scene)
    expect(result.pass).toBe(false)
  })

  it('RequiredBones: upper — all present → pass', () => {
    const upperBones = [
      'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3', 'c_neck',
      'l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist',
      'r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist',
    ]
    const scene = buildScene({ boneNames: upperBones })
    const result = validateGlbScene(scene, 'upper')
    const bonesCheck = result.checks.find((c) => c.name === 'RequiredBones')
    expect(bonesCheck?.pass).toBe(true)
  })

  it('RequiredBones: upper — missing bones → fail', () => {
    const scene = buildScene({ boneNames: ['root', 'c_spine0'] })
    const result = validateGlbScene(scene, 'upper')
    const bonesCheck = result.checks.find((c) => c.name === 'RequiredBones')
    expect(bonesCheck?.pass).toBe(false)
    expect(bonesCheck?.detail).toContain('Missing')
  })

  it('RequiredBones: lower — all present → pass', () => {
    const lowerBones = [
      'root', 'c_spine0',
      'l_upleg', 'l_lowleg', 'l_foot',
      'r_upleg', 'r_lowleg', 'r_foot',
    ]
    const scene = buildScene({ boneNames: lowerBones })
    const result = validateGlbScene(scene, 'lower')
    const bonesCheck = result.checks.find((c) => c.name === 'RequiredBones')
    expect(bonesCheck?.pass).toBe(true)
  })

  it('no garmentType → skips RequiredBones check', () => {
    const scene = buildScene({ boneNames: ['root'] })
    const result = validateGlbScene(scene)
    expect(result.checks.find((c) => c.name === 'RequiredBones')).toBeUndefined()
  })

  it('extra bones beyond required → still pass', () => {
    const bones = [
      'root', 'c_spine0', 'c_spine1', 'c_spine2', 'c_spine3', 'c_neck',
      'l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist',
      'r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist',
      'l_thumb0', 'l_index1', // extra
    ]
    const scene = buildScene({ boneNames: bones })
    const result = validateGlbScene(scene, 'upper')
    expect(result.pass).toBe(true)
  })
})
