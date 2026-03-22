import { describe, it, expect, vi } from 'vitest'

// Mock Three.js before import
vi.mock('three', () => {
  class Matrix4 {}
  return { Matrix4 }
})

import { rebindGarment } from '../garment-binder'

function makeBone(name: string) {
  return { name }
}

function makeSkeleton(names: string[]) {
  return { bones: names.map(makeBone) }
}

function makeMesh(boneNames: string[]) {
  const skeleton = makeSkeleton(boneNames)
  let bound = false
  return {
    isSkinnedMesh: true,
    skeleton,
    bind: vi.fn(() => {
      bound = true
    }),
    get wasBound() {
      return bound
    },
  }
}

describe('rebindGarment', () => {
  const BONES = ['root', 'c_spine0', 'c_spine1', 'l_uparm', 'r_uparm']
  const avatarSkeleton = makeSkeleton(BONES) as any
  const bindMatrix = {} as any

  it('rebinds garment to avatar skeleton', () => {
    const mesh = makeMesh(BONES)
    const result = rebindGarment([mesh as any], avatarSkeleton, bindMatrix)
    expect(result.success).toBe(true)
    expect(result.meshCount).toBe(1)
    expect(mesh.bind).toHaveBeenCalledWith(avatarSkeleton, bindMatrix)
  })

  it('throws if garment has bone not in avatar', () => {
    const mesh = makeMesh(['root', 'unknown_bone'])
    expect(() =>
      rebindGarment([mesh as any], avatarSkeleton, bindMatrix),
    ).toThrow('not found in avatar skeleton')
  })

  it('throws if no meshes provided', () => {
    expect(() => rebindGarment([], avatarSkeleton, bindMatrix)).toThrow(
      'No garment meshes',
    )
  })

  it('warns if bone count differs', () => {
    const mesh = makeMesh(['root', 'c_spine0']) // fewer bones
    const result = rebindGarment([mesh as any], avatarSkeleton, bindMatrix)
    expect(result.warnings).toEqual(
      expect.arrayContaining([expect.stringContaining('Bone count mismatch')]),
    )
  })

  it('warns if bone order differs', () => {
    const mesh = makeMesh(['c_spine0', 'root', 'c_spine1', 'l_uparm', 'r_uparm'])
    const result = rebindGarment([mesh as any], avatarSkeleton, bindMatrix)
    expect(result.warnings).toEqual(
      expect.arrayContaining([expect.stringContaining('Bone order differs')]),
    )
  })

  it('handles multiple meshes', () => {
    const mesh1 = makeMesh(BONES)
    const mesh2 = makeMesh(BONES)
    const result = rebindGarment(
      [mesh1 as any, mesh2 as any],
      avatarSkeleton,
      bindMatrix,
    )
    expect(result.meshCount).toBe(2)
    expect(mesh1.bind).toHaveBeenCalled()
    expect(mesh2.bind).toHaveBeenCalled()
  })
})
