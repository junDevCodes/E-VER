/**
 * Unit tests for asset-loader.ts
 *
 * Tests pure utility functions: buildBoneMap, findSkinnedMeshes, validateMHRArmature.
 * Network/IndexedDB tests are excluded (browser-only APIs).
 */
import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  buildBoneMap,
  findSkinnedMeshes,
  validateMHRArmature,
} from '../asset-loader'
import { CONTROLLED_BONES } from '../mhr-skeleton'

// ─── Helpers ────────────────────────────────────────────────────────

function createBone(name: string, parent?: THREE.Bone): THREE.Bone {
  const bone = new THREE.Bone()
  bone.name = name
  if (parent) parent.add(bone)
  return bone
}

function createMHRSkeleton(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'armature'

  const root = createBone('root')
  group.add(root)

  // Spine chain
  const spine0 = createBone('c_spine0', root)
  const spine1 = createBone('c_spine1', spine0)
  const spine2 = createBone('c_spine2', spine1)
  const spine3 = createBone('c_spine3', spine2)
  const neck = createBone('c_neck', spine3)
  createBone('c_head', neck)

  // Left arm
  const lClavicle = createBone('l_clavicle', spine3)
  const lUparm = createBone('l_uparm', lClavicle)
  const lLowarm = createBone('l_lowarm', lUparm)
  const lWristTwist = createBone('l_wrist_twist', lLowarm)
  createBone('l_wrist', lWristTwist)

  // Right arm
  const rClavicle = createBone('r_clavicle', spine3)
  const rUparm = createBone('r_uparm', rClavicle)
  const rLowarm = createBone('r_lowarm', rUparm)
  const rWristTwist = createBone('r_wrist_twist', rLowarm)
  createBone('r_wrist', rWristTwist)

  // Left leg
  const lUpleg = createBone('l_upleg', root)
  const lLowleg = createBone('l_lowleg', lUpleg)
  createBone('l_foot', lLowleg)

  // Right leg
  const rUpleg = createBone('r_upleg', root)
  const rLowleg = createBone('r_lowleg', rUpleg)
  createBone('r_foot', rLowleg)

  return group
}

function createSkinnedMeshScene(): THREE.Group {
  const group = new THREE.Group()

  // Regular mesh (not skinned)
  const regularMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial(),
  )
  regularMesh.name = 'regular_mesh'
  group.add(regularMesh)

  // Skinned mesh 1
  const skeleton1 = new THREE.Skeleton([new THREE.Bone()])
  const geometry1 = new THREE.BufferGeometry()
  geometry1.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3))
  geometry1.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0], 4))
  geometry1.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1], 4))
  const skinnedMesh1 = new THREE.SkinnedMesh(geometry1, new THREE.MeshBasicMaterial())
  skinnedMesh1.name = 'body_mesh'
  skinnedMesh1.bind(skeleton1)
  group.add(skinnedMesh1)

  // Skinned mesh 2
  const skeleton2 = new THREE.Skeleton([new THREE.Bone()])
  const geometry2 = new THREE.BufferGeometry()
  geometry2.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3))
  geometry2.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0], 4))
  geometry2.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1], 4))
  const skinnedMesh2 = new THREE.SkinnedMesh(geometry2, new THREE.MeshBasicMaterial())
  skinnedMesh2.name = 'garment_mesh'
  skinnedMesh2.bind(skeleton2)
  group.add(skinnedMesh2)

  return group
}

// ─── Tests ──────────────────────────────────────────────────────────

describe('buildBoneMap', () => {
  it('collects all bones by name from a hierarchy', () => {
    const scene = createMHRSkeleton()
    const map = buildBoneMap(scene)

    expect(map.has('root')).toBe(true)
    expect(map.has('c_spine0')).toBe(true)
    expect(map.has('c_head')).toBe(true)
    expect(map.has('l_uparm')).toBe(true)
    expect(map.has('r_foot')).toBe(true)
    expect(map.get('root')).toBeInstanceOf(THREE.Bone)
  })

  it('includes all MHR controlled bones', () => {
    const scene = createMHRSkeleton()
    const map = buildBoneMap(scene)

    for (const boneName of CONTROLLED_BONES) {
      expect(map.has(boneName)).toBe(true)
    }
  })

  it('includes intermediate bones (spine1~3, clavicle, wrist_twist)', () => {
    const scene = createMHRSkeleton()
    const map = buildBoneMap(scene)

    expect(map.has('c_spine1')).toBe(true)
    expect(map.has('c_spine2')).toBe(true)
    expect(map.has('c_spine3')).toBe(true)
    expect(map.has('l_clavicle')).toBe(true)
    expect(map.has('r_clavicle')).toBe(true)
    expect(map.has('l_wrist_twist')).toBe(true)
    expect(map.has('r_wrist_twist')).toBe(true)
  })

  it('returns empty map for group with no bones', () => {
    const group = new THREE.Group()
    group.add(new THREE.Mesh())
    const map = buildBoneMap(group)
    expect(map.size).toBe(0)
  })

  it('bone count matches expected MHR skeleton count', () => {
    const scene = createMHRSkeleton()
    const map = buildBoneMap(scene)
    // Our test skeleton: root + spine0~3 + neck + head + l/r_clavicle
    // + l/r_uparm + l/r_lowarm + l/r_wrist_twist + l/r_wrist
    // + l/r_upleg + l/r_lowleg + l/r_foot = 23 bones
    expect(map.size).toBe(23)
  })
})

describe('findSkinnedMeshes', () => {
  it('finds SkinnedMesh objects but not regular Mesh', () => {
    const scene = createSkinnedMeshScene()
    const meshes = findSkinnedMeshes(scene)

    expect(meshes).toHaveLength(2)
    expect(meshes[0].name).toBe('body_mesh')
    expect(meshes[1].name).toBe('garment_mesh')
  })

  it('returns empty array when no SkinnedMesh present', () => {
    const group = new THREE.Group()
    group.add(new THREE.Mesh())
    const meshes = findSkinnedMeshes(group)
    expect(meshes).toHaveLength(0)
  })
})

describe('validateMHRArmature', () => {
  it('validates complete MHR armature as valid', () => {
    const scene = createMHRSkeleton()
    const map = buildBoneMap(scene)
    const result = validateMHRArmature(map, CONTROLLED_BONES)

    expect(result.valid).toBe(true)
    expect(result.missing).toHaveLength(0)
    expect(result.found).toHaveLength(CONTROLLED_BONES.length)
  })

  it('detects missing bones in incomplete armature', () => {
    const group = new THREE.Group()
    const root = createBone('root')
    createBone('c_spine0', root)
    group.add(root)

    const map = buildBoneMap(group)
    const result = validateMHRArmature(map, CONTROLLED_BONES)

    expect(result.valid).toBe(false)
    expect(result.missing.length).toBeGreaterThan(0)
    expect(result.missing).toContain('c_head')
    expect(result.missing).toContain('l_uparm')
    expect(result.found).toContain('root')
    expect(result.found).toContain('c_spine0')
  })

  it('validates empty bone map as invalid', () => {
    const map = new Map<string, THREE.Bone>()
    const result = validateMHRArmature(map, CONTROLLED_BONES)

    expect(result.valid).toBe(false)
    expect(result.missing).toHaveLength(CONTROLLED_BONES.length)
    expect(result.found).toHaveLength(0)
  })

  it('validates against custom bone list', () => {
    const group = new THREE.Group()
    const root = createBone('root')
    createBone('c_spine0', root)
    group.add(root)

    const map = buildBoneMap(group)
    const customBones = ['root', 'c_spine0'] as const
    const result = validateMHRArmature(map, customBones)

    expect(result.valid).toBe(true)
    expect(result.found).toEqual(['root', 'c_spine0'])
  })
})
