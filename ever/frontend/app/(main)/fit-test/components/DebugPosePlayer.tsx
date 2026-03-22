'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { BONE_CONFIGS, POSE_PRESETS, type BoneConfig } from '@/lib/ar/bone-config'

// ─── Bone groups (display order) ─────────────────────────────────────

interface BoneGroup {
  label: string
  bones: string[]
}

const BONE_GROUPS: BoneGroup[] = [
  { label: 'Spine', bones: ['c_spine0', 'c_spine1', 'c_spine2', 'c_spine3'] },
  { label: 'Neck / Head', bones: ['c_neck', 'c_head'] },
  { label: 'L Arm', bones: ['l_clavicle', 'l_uparm', 'l_lowarm', 'l_wrist_twist', 'l_wrist'] },
  { label: 'R Arm', bones: ['r_clavicle', 'r_uparm', 'r_lowarm', 'r_wrist_twist', 'r_wrist'] },
  { label: 'L Leg', bones: ['l_upleg', 'l_lowleg', 'l_foot'] },
  { label: 'R Leg', bones: ['r_upleg', 'r_lowleg', 'r_foot'] },
]

const AXES: ('x' | 'y' | 'z')[] = ['x', 'y', 'z']
const DEG2RAD = Math.PI / 180

function sk(bone: string, axis: string): string {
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
  const [romEnabled, setRomEnabled] = useState(false)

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

      const rx = (newValues[sk(boneName, 'x')] ?? 0) * DEG2RAD
      const ry = (newValues[sk(boneName, 'y')] ?? 0) * DEG2RAD
      const rz = (newValues[sk(boneName, 'z')] ?? 0) * DEG2RAD

      const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'))
      bone.quaternion.copy(rest).multiply(delta)
    },
    [boneMap],
  )

  const handleSlider = useCallback(
    (boneName: string, axis: string, value: number) => {
      setValues((prev) => {
        const next = { ...prev, [sk(boneName, axis)]: value }
        applyBone(boneName, next)
        return next
      })
    },
    [applyBone],
  )

  // Clamp existing values when ROM is toggled ON
  const handleRomToggle = useCallback(
    (enabled: boolean) => {
      setRomEnabled(enabled)
      if (!enabled || !boneMap) return
      setValues((prev) => {
        const next = { ...prev }
        let changed = false
        for (const [key, val] of Object.entries(next)) {
          const [boneName, axis] = [key.slice(0, key.lastIndexOf('_')), key.slice(key.lastIndexOf('_') + 1)]
          const cfg = BONE_CONFIGS[boneName]
          if (!cfg) continue
          const axisCfg = cfg[axis as 'x' | 'y' | 'z']
          if (!axisCfg) continue
          const [min, max] = axisCfg.range
          const clamped = Math.max(min, Math.min(max, val))
          if (clamped !== val) {
            next[key] = clamped
            changed = true
          }
        }
        if (changed) {
          // Re-apply all affected bones
          const affectedBones = new Set(Object.keys(next).map((k) => k.slice(0, k.lastIndexOf('_'))))
          for (const boneName of affectedBones) {
            applyBone(boneName, next)
          }
        }
        return next
      })
    },
    [boneMap, applyBone],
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
        for (const a of AXES) next[sk(boneName, a)] = 0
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

  const applyPreset = useCallback(
    (preset: typeof POSE_PRESETS[number]) => {
      if (!boneMap) return
      for (const [name, bone] of boneMap) {
        const rest = restQuats.current.get(name)
        if (rest) bone.quaternion.copy(rest)
      }
      const next: Record<string, number> = {}
      for (const [boneName, axes] of Object.entries(preset.values)) {
        for (const [axis, deg] of Object.entries(axes)) {
          next[sk(boneName, axis)] = deg as number
        }
      }
      setValues(next)
      const affectedBones = new Set(Object.keys(preset.values))
      for (const boneName of affectedBones) {
        applyBone(boneName, next)
      }
    },
    [boneMap, applyBone],
  )

  const toggleGroup = useCallback((label: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }, [])

  const hasNonZero = (boneName: string): boolean =>
    AXES.some((a) => (values[sk(boneName, a)] ?? 0) !== 0)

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

      {/* ROM Toggle */}
      <label className="flex items-center gap-2 mb-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={romEnabled}
          onChange={(e) => handleRomToggle(e.target.checked)}
          className="accent-orange-500"
        />
        <span className="text-xs">
          ROM Limits {romEnabled ? (
            <span className="text-orange-400 font-semibold">ON</span>
          ) : (
            <span className="text-gray-500">OFF</span>
          )}
        </span>
      </label>

      {/* Presets */}
      <div className="flex flex-wrap gap-1 mb-2">
        {POSE_PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => applyPreset(p)}
            className="px-2 py-1 bg-blue-600 hover:bg-blue-500 rounded text-xs"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Bone groups */}
      {BONE_GROUPS.map((group) => {
        const isOpen = openGroups.has(group.label)
        const activeCount = group.bones.filter(hasNonZero).length
        return (
          <div key={group.label} className="border-t border-gray-700 pt-1 mt-1">
            <button
              onClick={() => toggleGroup(group.label)}
              className="flex items-center justify-between w-full text-left py-1 text-xs font-semibold text-gray-200 hover:text-white"
            >
              <span>
                {isOpen ? '▼' : '▶'} {group.label}
                {activeCount > 0 && (
                  <span className="ml-1 text-blue-400">({activeCount})</span>
                )}
              </span>
              <span className="text-gray-500">{group.bones.length}</span>
            </button>

            {isOpen && (
              <div className="pl-1 space-y-2 mt-1">
                {group.bones.map((boneName) => {
                  if (!boneMap?.has(boneName)) return null
                  const cfg = BONE_CONFIGS[boneName]
                  const active = hasNonZero(boneName)
                  return (
                    <BoneSliders
                      key={boneName}
                      boneName={boneName}
                      config={cfg}
                      active={active}
                      romEnabled={romEnabled}
                      values={values}
                      onSlider={handleSlider}
                      onReset={resetBone}
                    />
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

// ─── BoneSliders sub-component ───────────────────────────────────────

function BoneSliders({
  boneName,
  config,
  active,
  romEnabled,
  values,
  onSlider,
  onReset,
}: {
  boneName: string
  config: BoneConfig | undefined
  active: boolean
  romEnabled: boolean
  values: Record<string, number>
  onSlider: (bone: string, axis: string, value: number) => void
  onReset: (bone: string) => void
}) {
  return (
    <div className={`rounded p-1.5 ${active ? 'bg-gray-800/80' : ''}`}>
      <div className="flex items-center justify-between mb-0.5">
        <span className={`text-[11px] font-mono ${active ? 'text-blue-300' : 'text-gray-400'}`}>
          {config?.label ?? boneName}
        </span>
        {active && (
          <button
            onClick={() => onReset(boneName)}
            className="text-[9px] text-gray-500 hover:text-red-400 px-1"
          >
            reset
          </button>
        )}
      </div>
      {AXES.map((axis) => {
        const key = sk(boneName, axis)
        const val = values[key] ?? 0
        const axisCfg = config?.[axis]
        const romRange = axisCfg?.range ?? [-180, 180]
        const [min, max] = romEnabled ? romRange : [-180, 180]
        const atMin = romEnabled && val <= romRange[0]
        const atMax = romEnabled && val >= romRange[1]
        const label = axisCfg?.label ?? axis.toUpperCase()
        const rangeLabel = romEnabled ? `[${romRange[0]}, ${romRange[1]}]` : ''

        return (
          <div key={axis} className="flex items-center gap-1 h-5">
            <span
              className={`w-3 text-[10px] font-bold ${
                axis === 'x' ? 'text-red-400' : axis === 'y' ? 'text-green-400' : 'text-blue-400'
              }`}
              title={`${label} ${rangeLabel}`}
            >
              {axis.toUpperCase()}
            </span>
            <span className="w-16 text-[9px] text-gray-500 truncate" title={`${label} ${rangeLabel}`}>
              {label}
            </span>
            <input
              type="range"
              min={min}
              max={max}
              step={1}
              value={Math.max(min, Math.min(max, val))}
              onChange={(e) => onSlider(boneName, axis, Number(e.target.value))}
              className={`flex-1 h-1 ${
                atMin || atMax ? 'accent-orange-500' : 'accent-blue-500'
              }`}
            />
            <span
              className={`w-10 text-right text-[10px] tabular-nums ${
                atMin || atMax ? 'text-orange-400 font-bold' : 'text-gray-400'
              }`}
            >
              {Math.max(min, Math.min(max, val))}°
            </span>
          </div>
        )
      })}
    </div>
  )
}
