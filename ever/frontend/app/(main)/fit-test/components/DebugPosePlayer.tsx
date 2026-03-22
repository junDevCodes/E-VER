'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

// ─── Bone groups ─────────────────────────────────────────────────────

interface BoneGroup {
  label: string
  bones: string[]
}

const BONE_GROUPS: BoneGroup[] = [
  {
    label: 'Spine',
    bones: ['c_spine0', 'c_spine1', 'c_spine2', 'c_spine3'],
  },
  {
    label: 'Neck / Head',
    bones: ['c_neck', 'c_head'],
  },
  {
    label: 'L Arm',
    bones: ['l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist'],
  },
  {
    label: 'R Arm',
    bones: ['r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist'],
  },
  {
    label: 'L Hand',
    bones: ['l_thumb0', 'l_thumb1', 'l_thumb2', 'l_index1', 'l_index2', 'l_middle1', 'l_middle2', 'l_ring1', 'l_ring2', 'l_pinky0', 'l_pinky1', 'l_pinky2'],
  },
  {
    label: 'R Hand',
    bones: ['r_thumb0', 'r_thumb1', 'r_thumb2', 'r_index1', 'r_index2', 'r_middle1', 'r_middle2', 'r_ring1', 'r_ring2', 'r_pinky0', 'r_pinky1', 'r_pinky2'],
  },
  {
    label: 'L Leg',
    bones: ['l_upleg', 'l_lowleg', 'l_foot'],
  },
  {
    label: 'R Leg',
    bones: ['r_upleg', 'r_lowleg', 'r_foot'],
  },
]

const AXES: ('x' | 'y' | 'z')[] = ['x', 'y', 'z']
const DEG2RAD = Math.PI / 180

// Slider key: "boneName_axis"
function sliderKey(bone: string, axis: string): string {
  return `${bone}_${axis}`
}

// ─── Component ───────────────────────────────────────────────────────

interface DebugPosePlayerProps {
  boneMap: Map<string, THREE.Bone> | null
}

export default function DebugPosePlayer({ boneMap }: DebugPosePlayerProps) {
  const restQuats = useRef<Map<string, THREE.Quaternion>>(new Map())
  const [values, setValues] = useState<Record<string, number>>({})
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(['L Arm', 'R Arm']))

  // Capture bind-pose quaternions
  useEffect(() => {
    if (!boneMap || restQuats.current.size > 0) return
    for (const [name, bone] of boneMap) {
      restQuats.current.set(name, bone.quaternion.clone())
    }
  }, [boneMap])

  const applyBone = useCallback(
    (boneName: string, newValues: Record<string, number>) => {
      if (!boneMap) return
      const bone = boneMap.get(boneName)
      const rest = restQuats.current.get(boneName)
      if (!bone || !rest) return

      const rx = (newValues[sliderKey(boneName, 'x')] ?? 0) * DEG2RAD
      const ry = (newValues[sliderKey(boneName, 'y')] ?? 0) * DEG2RAD
      const rz = (newValues[sliderKey(boneName, 'z')] ?? 0) * DEG2RAD

      const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'))
      bone.quaternion.copy(rest).multiply(delta)
    },
    [boneMap],
  )

  const handleSlider = useCallback(
    (boneName: string, axis: string, value: number) => {
      setValues((prev) => {
        const next = { ...prev, [sliderKey(boneName, axis)]: value }
        applyBone(boneName, next)
        return next
      })
    },
    [applyBone],
  )

  const resetBone = useCallback(
    (boneName: string) => {
      if (!boneMap) return
      const bone = boneMap.get(boneName)
      const rest = restQuats.current.get(boneName)
      if (!bone || !rest) return
      bone.quaternion.copy(rest)
      setValues((prev) => {
        const next = { ...prev }
        for (const a of AXES) {
          next[sliderKey(boneName, a)] = 0
        }
        return next
      })
    },
    [boneMap],
  )

  const resetAll = useCallback(() => {
    if (!boneMap) return
    for (const [name, bone] of boneMap) {
      const rest = restQuats.current.get(name)
      if (rest) bone.quaternion.copy(rest)
    }
    setValues({})
  }, [boneMap])

  const toggleGroup = useCallback((label: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }, [])

  const hasNonZero = (boneName: string): boolean => {
    return AXES.some((a) => (values[sliderKey(boneName, a)] ?? 0) !== 0)
  }

  return (
    <div className="absolute right-4 top-4 z-20 w-72 bg-gray-900/90 text-white rounded-lg p-3 text-sm max-h-[90vh] overflow-y-auto">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-bold text-base">Debug Pose</h3>
        <button
          onClick={resetAll}
          className="px-2 py-1 bg-red-600 hover:bg-red-500 rounded text-xs"
        >
          Reset All
        </button>
      </div>

      {/* Bone groups */}
      {BONE_GROUPS.map((group) => {
        const isOpen = openGroups.has(group.label)
        const activeBones = group.bones.filter(hasNonZero)
        return (
          <div key={group.label} className="border-t border-gray-700 pt-1 mt-1">
            {/* Group header */}
            <button
              onClick={() => toggleGroup(group.label)}
              className="flex items-center justify-between w-full text-left py-1 text-xs font-semibold text-gray-200 hover:text-white"
            >
              <span>
                {isOpen ? '▼' : '▶'} {group.label}
                {activeBones.length > 0 && (
                  <span className="ml-1 text-blue-400">({activeBones.length} active)</span>
                )}
              </span>
              <span className="text-gray-500">{group.bones.length} bones</span>
            </button>

            {/* Group content */}
            {isOpen && (
              <div className="pl-2 space-y-2 mt-1">
                {group.bones.map((boneName) => {
                  if (!boneMap?.has(boneName)) return null
                  const active = hasNonZero(boneName)
                  return (
                    <div
                      key={boneName}
                      className={`rounded p-1.5 ${active ? 'bg-gray-800/80' : ''}`}
                    >
                      <div className="flex items-center justify-between mb-0.5">
                        <span className={`text-[11px] font-mono ${active ? 'text-blue-300' : 'text-gray-400'}`}>
                          {boneName}
                        </span>
                        {active && (
                          <button
                            onClick={() => resetBone(boneName)}
                            className="text-[9px] text-gray-500 hover:text-red-400 px-1"
                          >
                            reset
                          </button>
                        )}
                      </div>
                      {AXES.map((axis) => {
                        const key = sliderKey(boneName, axis)
                        const val = values[key] ?? 0
                        return (
                          <div key={axis} className="flex items-center gap-1 h-5">
                            <span
                              className={`w-3 text-[10px] font-bold ${
                                axis === 'x'
                                  ? 'text-red-400'
                                  : axis === 'y'
                                    ? 'text-green-400'
                                    : 'text-blue-400'
                              }`}
                            >
                              {axis.toUpperCase()}
                            </span>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={1}
                              value={val}
                              onChange={(e) =>
                                handleSlider(boneName, axis, Number(e.target.value))
                              }
                              className="flex-1 h-1 accent-blue-500"
                            />
                            <span className="w-10 text-right text-[10px] text-gray-400 tabular-nums">
                              {val}°
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      {!boneMap && (
        <p className="text-yellow-400 text-xs mt-2">Waiting for model load...</p>
      )}
    </div>
  )
}
