'use client'

import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { useEffect, useRef, useState, useCallback } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, Grid } from '@react-three/drei'
import {
  FacingDetector,
  YawFreezeController,
  applyTrackedModelTransform,
  createTrackedModelTransformScratch,
  normalizeBoneName,
  type PoseLandmarkLike,
  type PoseRig,
  type TrackingQuality,
  type FacingZone,
  usePoseTracker as useSdkPoseTracker,
  useWebcam as useSdkWebcam,
  updateTrackedModelTransform,
} from '@ssafy-mhk/e-ver'
import * as THREE from 'three'

import { loadAvatar, disposeAvatar, type AvatarData } from '@/lib/ar/avatar-loader'
import { loadGarment, disposeGarment, type GarmentData } from '@/lib/ar/garment-loader'
import { rebindGarment } from '@/lib/ar/garment-binder'
import type { GarmentType } from '@/lib/ar/mhr-bones'
import {
  captureBoneBinding,
  computeGarmentFitProfile,
  type GarmentBoneBindingMap,
  type GarmentFitProfile,
} from '@/lib/ar/garment/garmentInstance'
import {
  applyLandmarkPoseToGarment,
  resetPoseState,
  usePoseApplicationRefs,
  blendBonesToRest,
} from '@/components/ar/scene/garment/usePoseApplication'
import {
  createMockPoseLandmarks,
  createMockPoseRig,
  createMockSilhouetteWidths,
  isE2EMockMode,
} from '@/lib/ar/testing/e2e'
import { computeFrameRateIndependentBlendFactor } from '@/lib/ar/frameSmoothing'
import { useAppStore, type AppState } from '@/lib/ar/store'
import DebugPosePlayer from './DebugPosePlayer'
import PoseLandmarkOverlay from './PoseLandmarkOverlay'

// ─── Types ──────────────────────────────────────────────────────────

type FitTestMode = 'debug' | 'live'

// ─── Available models ───────────────────────────────────────────────

const AVATAR_URL = '/models/rigged_avatar.glb'

interface GarmentOption {
  label: string
  url: string
  type: GarmentType
  expectFail?: boolean
}

const GARMENT_OPTIONS: GarmentOption[] = [
  { label: 'garment_L_vol.glb (두께+리깅)', url: '/models/garment_L_vol.glb', type: 'upper' },
  { label: 'garment_L.glb (리깅됨)', url: '/models/garment_L.glb', type: 'upper' },
  { label: 'trellis2_output.glb (정적 — REJECT 예상)', url: '/models/trellis2_output.glb', type: 'upper', expectFail: true },
]

// ─── buildBoneBindingMap: avatar boneMap → GarmentBoneBindingMap ─────

function buildBoneBindingMap(
  avatarScene: THREE.Group,
  boneMap: Map<string, THREE.Bone>,
): GarmentBoneBindingMap {
  avatarScene.updateMatrixWorld(true)

  const bindingMap: GarmentBoneBindingMap = new Map()

  for (const [rawName, bone] of boneMap) {
    const standardName = normalizeBoneName(rawName)
    const binding = captureBoneBinding(bone)

    const key = standardName !== rawName && !bindingMap.has(standardName)
      ? standardName
      : rawName

    const existing = bindingMap.get(key)
    if (existing) {
      existing.push(binding)
    } else {
      bindingMap.set(key, [binding])
    }
  }

  return bindingMap
}

// ─── BackViewPIP: 후면 카메라 PIP ────────────────────────────────────

interface BackViewPIPProps {
  garmentRoot: THREE.Group
}

// 원본 에셋 기준 고정 파라미터 (브라우저 튜닝 완료)
const PIP_CAM_DIST = 2.0 * 0.6     // 1.2
const PIP_CAM_TARGET_Y = 0.9 + 0.3 // 1.2

function BackViewPIP({ garmentRoot }: BackViewPIPProps) {
  const { gl, scene, camera: mainCamera, size } = useThree()
  const pipCamRef = useRef<THREE.PerspectiveCamera>(null)
  const behindVec = useRef(new THREE.Vector3())
  const savedPos = useRef(new THREE.Vector3())
  const savedScale = useRef(new THREE.Vector3())

  useEffect(() => {
    const cam = new THREE.PerspectiveCamera(50, 1, 0.01, 100)
    pipCamRef.current = cam
    return () => { pipCamRef.current = null }
  }, [])

  useFrame(() => {
    const cam = pipCamRef.current
    if (!cam) return

    const w = size.width
    const h = size.height
    const pipW = Math.max(1, Math.floor(w * 0.22))
    const pipH = Math.max(1, Math.floor(h * 0.28))
    const pipX = w - pipW - 16
    const pipY = 16

    // ⚠ INVARIANT: priority=1 → R3F 자동 렌더 비활성화됨.
    //   메인 씬 렌더를 여기서 직접 수행해야 한다 (이중 렌더 아님).
    //   PoseDriver(priority=0) 이후에 실행되어야 position/scale이 최신 상태임.

    // ── ① 메인 렌더 (live transform 그대로) ──
    const prevAutoClear = gl.autoClear
    // eslint-disable-next-line react-hooks/immutability -- Three.js WebGLRenderer requires mutable autoClear
    gl.autoClear = true
    gl.render(scene, mainCamera)

    // ── ② PIP 렌더: garmentRoot를 원본 에셋 기준으로 임시 복원 ──
    //    position → origin, scale → 1, quaternion은 유지 (회전 추종)
    savedPos.current.copy(garmentRoot.position)
    savedScale.current.copy(garmentRoot.scale)

    garmentRoot.position.set(0, 0, 0)
    garmentRoot.scale.set(1, 1, 1)
    garmentRoot.updateMatrixWorld(true)

    // PIP 카메라: quaternion 기준 "뒤쪽"에 고정 거리 배치
    behindVec.current.set(0, 0, -PIP_CAM_DIST).applyQuaternion(garmentRoot.quaternion)
    cam.position.set(behindVec.current.x, PIP_CAM_TARGET_Y, behindVec.current.z)
    cam.up.set(0, 1, 0)
    cam.lookAt(0, PIP_CAM_TARGET_Y, 0)
    cam.updateMatrixWorld()
    cam.aspect = pipW / pipH
    cam.updateProjectionMatrix()

    // eslint-disable-next-line react-hooks/immutability -- Three.js WebGLRenderer requires mutable autoClear
    gl.autoClear = false
    const prevScissorTest = gl.getScissorTest()
    gl.setViewport(pipX, pipY, pipW, pipH)
    gl.setScissor(pipX, pipY, pipW, pipH)
    gl.setScissorTest(true)
    gl.setClearColor(0x111827, 1)
    gl.clear(true, true, false)
    gl.render(scene, cam)

    // ── live transform 복원 ──
    garmentRoot.position.copy(savedPos.current)
    garmentRoot.scale.copy(savedScale.current)
    garmentRoot.updateMatrixWorld(true)

    gl.setViewport(0, 0, w, h)
    gl.setScissor(0, 0, w, h)
    gl.setScissorTest(prevScissorTest)
    // eslint-disable-next-line react-hooks/immutability -- restoring original value
    gl.autoClear = prevAutoClear
  }, 1)

  return null
}

// ─── FPS Counter ────────────────────────────────────────────────────

function FpsCounter({ onFps }: { onFps: (fps: number) => void }) {
  const frames = useRef(0)
  const lastTime = useRef(0)

  useFrame(() => {
    frames.current++
    const now = performance.now()
    const delta = now - lastTime.current
    if (delta >= 1000) {
      onFps(Math.round((frames.current * 1000) / delta))
      frames.current = 0
      lastTime.current = now
    }
  })

  return null
}

// ─── PoseDriver: 라이브 모드 포즈+위치 적용 + 3상태 facing ──────────

const HAND_EXCLUDE = new Set(['LeftHand', 'RightHand'])
const TORSO_BONES = new Set(['Hips', 'Spine', 'Chest'])

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function getLocalizedWebcamError(message: string | null): string | null {
  switch (message) {
    case 'Camera permission was denied.':
      return '카메라 권한이 거부되었습니다.'
    case 'No available camera was found.':
      return '사용 가능한 카메라를 찾을 수 없습니다.'
    case 'The camera is already in use by another app.':
      return '카메라가 이미 다른 앱에서 사용 중입니다.'
    case 'The requested camera settings are not supported.':
      return '요청한 카메라 설정을 지원하지 않습니다.'
    case 'This browser does not support camera access.':
      return '이 브라우저는 카메라 접근을 지원하지 않습니다.'
    case 'Failed to start the camera.':
      return '카메라를 시작하지 못했습니다.'
    default:
      return message
  }
}

function toNormalizedLandmarks(
  landmarks: PoseLandmarkLike[] | null,
): NormalizedLandmark[] | null {
  if (!landmarks) {
    return null
  }

  return landmarks.map((landmark) => ({
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: typeof landmark.visibility === 'number' ? landmark.visibility : 0,
  }))
}

function createMockTrackingQuality(updatedAt: number | null = Date.now()): TrackingQuality {
  return {
    level: 'good',
    reasons: [],
    updatedAt,
  }
}

interface FacingInfo {
  zone: FacingZone
  bodyYaw: number
  bodyPitch: number
  pitchClamped: boolean
}

interface PoseDriverProps {
  boneBindingMap: GarmentBoneBindingMap
  fitProfile: GarmentFitProfile
  garmentRoot: THREE.Group
  onFacingChange?: (info: FacingInfo) => void
}

const DISPLAY_YAW_MAX_SPEED = 20
const ROOT_TILT_BLEND_FACTOR = 0.28
const ROOT_PITCH_INFLUENCE = 0.55
const ROOT_ROLL_INFLUENCE = 0.7
const ROOT_PITCH_LIMIT = (24 * Math.PI) / 180
const ROOT_ROLL_LIMIT = (22 * Math.PI) / 180
const ROOT_ROTATION_EULER = new THREE.Euler(0, 0, 0, 'YXZ')

function normalizeAngle(angle: number): number {
  let normalized = angle

  while (normalized <= -Math.PI) {
    normalized += Math.PI * 2
  }

  while (normalized > Math.PI) {
    normalized -= Math.PI * 2
  }

  return normalized
}

function stepAngleToward(current: number, target: number, maxStep: number): number {
  const delta = normalizeAngle(target - current)

  if (Math.abs(delta) <= maxStep) {
    return normalizeAngle(target)
  }

  return normalizeAngle(current + Math.sign(delta) * maxStep)
}

function PoseDriver({ boneBindingMap, fitProfile, garmentRoot, onFacingChange }: PoseDriverProps) {
  const { viewport } = useThree()
  const poseRefs = usePoseApplicationRefs()
  const transformScratchRef = useRef(createTrackedModelTransformScratch())
  const facingDetectorRef = useRef(new FacingDetector())
  const yawFreezeControllerRef = useRef(new YawFreezeController())
  const prevZoneRef = useRef<FacingZone | null>(null)
  const displayYawRef = useRef<number | null>(null)
  const displayPitchRef = useRef<number | null>(null)
  const displayRollRef = useRef<number | null>(null)

  const landmarks = useAppStore((s: AppState) => s.landmarks)
  const poseFrameWidth = useAppStore((s: AppState) => s.poseFrameWidth)
  const poseFrameHeight = useAppStore((s: AppState) => s.poseFrameHeight)

  // boneBindingMap/fitProfile 변경 시 포즈 상태 + facing 리셋
  useEffect(() => {
    return () => {
      resetPoseState(boneBindingMap, poseRefs)
      facingDetectorRef.current.reset()
      yawFreezeControllerRef.current.reset()
      prevZoneRef.current = null
      displayYawRef.current = null
      displayPitchRef.current = null
      displayRollRef.current = null
    }
  }, [boneBindingMap, poseRefs])

  useFrame((_, delta) => {
    if (!landmarks || landmarks.length < 33) {
      return
    }

    const scratch = transformScratchRef.current

    // 1. root transform 항상 먼저 (yaw 계산 위해)
    //    bodyYaw 생략 → resolveEffectiveBodyYaw가 inferredBodyYaw 자동 선택 (D3)
    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      viewport.width,
      viewport.height,
      scratch,
      {
        sourceWidth: poseFrameWidth,
        sourceHeight: poseFrameHeight,
        deltaSeconds: delta,
      },
    )

    // 2. pitch 계산 (scratch 좌표 사용)
    const deltaY = scratch.shoulderCenter.y - scratch.hipCenter.y
    const dist = scratch.shoulderCenter.distanceTo(scratch.hipCenter)
    const pitch = Math.acos(clamp(Math.abs(deltaY) / Math.max(dist, 0.001), 0, 1))

    // 3. yaw 보정: effectiveYaw는 위치 보정 좌표계 (정면≈±π, 후면≈0)
    //    facing/rotation용으로 변환: 정면=0, 후면=±π
    const rawYaw = scratch.effectiveYaw
    const yaw = rawYaw > 0 ? rawYaw - Math.PI : rawYaw + Math.PI

    // 4. facing 판정 (yaw + pitch)
    const facing = facingDetectorRef.current.update(landmarks, yaw, pitch)
    const stableYaw = facing.bodyYaw

    // facing 변경 시 콜백
    if (facing.zone !== prevZoneRef.current) {
      prevZoneRef.current = facing.zone
      onFacingChange?.({
        zone: facing.zone,
        bodyYaw: facing.bodyYaw,
        bodyPitch: facing.bodyPitch,
        pitchClamped: facing.pitchClamped,
      })
    }

    // 5. root 적용 (D4: PoseDriver에서 직접)
    const maxYawStep = DISPLAY_YAW_MAX_SPEED * delta
    const nextDisplayYaw = displayYawRef.current === null
      ? stableYaw
      : stepAngleToward(displayYawRef.current, stableYaw, maxYawStep)
    const yawFreezeState = yawFreezeControllerRef.current.update(
      facing.zone,
      stableYaw,
    )
    const isYawFrozen = yawFreezeState.isFrozen
    const tiltZoneWeight = facing.zone === 'side' ? 0.6 : 1
    const targetPitch = clamp(
      scratch.bodyPitch * ROOT_PITCH_INFLUENCE,
      -ROOT_PITCH_LIMIT,
      ROOT_PITCH_LIMIT,
    )
    const targetRoll = clamp(
      scratch.bodyRoll * ROOT_ROLL_INFLUENCE * tiltZoneWeight,
      -ROOT_ROLL_LIMIT,
      ROOT_ROLL_LIMIT,
    )

    if (facing.zone !== 'back') {
      if (!isYawFrozen) {
        applyTrackedModelTransform(garmentRoot, scratch)                        // position/scale
        const rootTiltBlendFactor = computeFrameRateIndependentBlendFactor(
          ROOT_TILT_BLEND_FACTOR,
          delta,
        )
        displayPitchRef.current = displayPitchRef.current === null
          ? targetPitch
          : THREE.MathUtils.lerp(
              displayPitchRef.current,
              targetPitch,
              rootTiltBlendFactor,
            )
        displayRollRef.current = displayRollRef.current === null
          ? targetRoll
          : THREE.MathUtils.lerp(
              displayRollRef.current,
              targetRoll,
              rootTiltBlendFactor,
            )
      }

      const displayYaw = isYawFrozen
        ? (yawFreezeState.frozenYaw ?? nextDisplayYaw)
        : nextDisplayYaw
      displayYawRef.current = displayYaw
      garmentRoot.quaternion.setFromEuler(
        ROOT_ROTATION_EULER.set(
          displayPitchRef.current ?? 0,
          displayYaw,
          displayRollRef.current ?? 0,
        ),
      )
    }
    // back 또는 yaw freeze: root + bone 모두 freeze (마지막 안정 위치 유지)

    // 6. bone 적용 (zone + pitchClamped 독립 처리)
    if (facing.zone === 'front' && !isYawFrozen) {
      // 정상 추적
      applyLandmarkPoseToGarment(
        landmarks,
        boneBindingMap,
        poseRefs,
        {
          coordinateSpace: 'normalized',
          excludeBones: HAND_EXCLUDE,
        },
      )
      // pitchClamped면 몸통만 rest 블렌딩 (D1: 팔은 유지)
      if (facing.pitchClamped) {
        const pitchBlendFactor = clamp((Math.abs(pitch) - 0.436) / 0.175, 0, 1)
        blendBonesToRest(boneBindingMap, pitchBlendFactor, delta, TORSO_BONES)
      }
    } else if (facing.zone === 'side' && !isYawFrozen) {
      // 포즈 먼저 적용 (front와 동일) → 그 위에 rest 블렌딩
      applyLandmarkPoseToGarment(
        landmarks,
        boneBindingMap,
        poseRefs,
        {
          coordinateSpace: 'normalized',
          excludeBones: HAND_EXCLUDE,
        },
      )
      // yaw 기반 전체 본 rest 블렌딩: 80°(1.396rad) → 0, 100°(1.745rad) → 1
      const yawBlend = clamp((Math.abs(stableYaw) - 1.396) / 0.349, 0, 1)
      blendBonesToRest(boneBindingMap, yawBlend, delta)
    }
    // back: 아무것도 하지 않음 (freeze)
  })

  return null
}

// ─── Inner R3F Scene ────────────────────────────────────────────────

interface SceneContentProps {
  garmentUrl: string
  garmentType: GarmentType
  loadKey: number
  mode: FitTestMode
  onBoneMapReady: (boneMap: Map<string, THREE.Bone>) => void
  onBoneBindingMapReady: (map: GarmentBoneBindingMap) => void
  onFitProfileReady: (fp: GarmentFitProfile) => void
  onGarmentRootReady: (root: THREE.Group) => void
  onError: (msg: string) => void
  onStatus: (msg: string) => void
  onFps: (fps: number) => void
}

function SceneContent({
  garmentUrl,
  garmentType,
  loadKey,
  mode,
  onBoneMapReady,
  onBoneBindingMapReady,
  onFitProfileReady,
  onGarmentRootReady,
  onError,
  onStatus,
  onFps,
}: SceneContentProps) {
  const { scene } = useThree()
  const avatarRef = useRef<AvatarData | null>(null)
  const garmentRef = useRef<GarmentData | null>(null)
  const garmentRootRef = useRef<THREE.Group | null>(null)

  useEffect(() => {
    let disposed = false

    async function init() {
      // Clean up previous garment
      if (garmentRef.current) {
        scene.remove(garmentRef.current.scene)
        disposeGarment(garmentRef.current)
        garmentRef.current = null
      }
      if (garmentRootRef.current) {
        scene.remove(garmentRootRef.current)
        garmentRootRef.current = null
      }

      try {
        // 1. Load avatar (only once)
        if (!avatarRef.current) {
          onStatus('Loading avatar...')
          const avatar = await loadAvatar(AVATAR_URL)
          if (disposed) {
            disposeAvatar(avatar)
            return
          }
          avatarRef.current = avatar

          // Semi-transparent avatar (debug에서만 보이고, live에서는 숨김)
          avatar.scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh
            if (mesh.isMesh && mesh.material) {
              const mat = mesh.material as THREE.MeshStandardMaterial
              if (mat.isMeshStandardMaterial) {
                mat.transparent = true
                mat.opacity = 0.3
                mat.depthWrite = false
              }
            }
          })
          scene.add(avatar.scene)
        }

        // 2. Load garment
        onStatus(`Loading garment: ${garmentUrl}...`)
        onError('')
        const garment = await loadGarment(garmentUrl, garmentType)
        if (disposed) {
          disposeGarment(garment)
          return
        }
        garmentRef.current = garment

        // 3. Rebind
        const avatar = avatarRef.current!
        const result = rebindGarment(
          garment.meshes,
          avatar.skeleton,
          avatar.bindMatrix,
        )

        // garment을 group으로 감싸서 위치/스케일 적용 가능하게
        const rootGroup = new THREE.Group()
        rootGroup.add(garment.scene)
        scene.add(rootGroup)
        garmentRootRef.current = rootGroup

        // boneMap (debug용)
        onBoneMapReady(avatar.boneMap)

        // boneBindingMap (live용)
        const bindingMap = buildBoneBindingMap(avatar.scene, avatar.boneMap)
        onBoneBindingMapReady(bindingMap)

        // fitProfile (위치 추종용)
        const fp = computeGarmentFitProfile(avatar.scene, bindingMap, 1)
        onFitProfileReady(fp)
        onGarmentRootReady(rootGroup)

        const warnStr =
          result.warnings.length > 0
            ? ` (warnings: ${result.warnings.join('; ')})`
            : ''
        onStatus(
          `Ready — ${result.boneCount} bones, ${result.meshCount} mesh(es)${warnStr}`,
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        onError(msg)
        onStatus('Load failed')
        if (garmentRef.current) {
          scene.remove(garmentRef.current.scene)
          disposeGarment(garmentRef.current)
          garmentRef.current = null
        }
      }
    }

    init()

    return () => {
      disposed = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey])

  // avatar visibility: live에서는 숨김, debug에서는 반투명
  useEffect(() => {
    const avatar = avatarRef.current
    if (!avatar) return
    avatar.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh && mesh.material) {
        const mat = mesh.material as THREE.MeshStandardMaterial
        if (mat.isMeshStandardMaterial) {
          mat.visible = mode === 'debug'
        }
      }
    })
  }, [mode])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (avatarRef.current) {
        scene.remove(avatarRef.current.scene)
        disposeAvatar(avatarRef.current)
      }
      if (garmentRootRef.current) {
        scene.remove(garmentRootRef.current)
      }
      if (garmentRef.current) {
        disposeGarment(garmentRef.current)
      }
    }
  }, [scene])

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 10, 5]} intensity={1.0} castShadow />
      <directionalLight position={[-5, 5, -5]} intensity={0.4} />
      {mode === 'debug' && (
        <OrbitControls
          makeDefault
          target={[0, 0.9, 0]}
          minDistance={0.5}
          maxDistance={5}
          minPolarAngle={0}
          maxPolarAngle={Math.PI * 0.85}
        />
      )}
      {mode === 'debug' && (
        <Grid
          args={[10, 10]}
          position={[0, 0, 0]}
          cellSize={0.1}
          cellThickness={0.5}
          cellColor="#444"
          sectionSize={1}
          sectionThickness={1}
          sectionColor="#666"
          fadeDistance={5}
          infiniteGrid
        />
      )}
      <FpsCounter onFps={onFps} />
    </>
  )
}

// ─── Main Component ─────────────────────────────────────────────────

export default function TryOnScene() {
  const [boneMap, setBoneMap] = useState<Map<string, THREE.Bone> | null>(null)
  const [boneBindingMap, setBoneBindingMap] = useState<GarmentBoneBindingMap | null>(null)
  const [fitProfile, setFitProfile] = useState<GarmentFitProfile | null>(null)
  const [garmentRoot, setGarmentRoot] = useState<THREE.Group | null>(null)
  const [status, setStatus] = useState('Initializing...')
  const [error, setError] = useState<string | null>(null)
  const [fps, setFps] = useState(0)
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [loadKey, setLoadKey] = useState(0)
  const [mode, setMode] = useState<FitTestMode>('debug')
  const [facingInfo, setFacingInfo] = useState<FacingInfo>({
    zone: 'front', bodyYaw: 0, bodyPitch: 0, pitchClamped: false,
  })
  const [showLandmarks, setShowLandmarks] = useState(false)
  const [showBackView, setShowBackView] = useState(true)

  const selected = GARMENT_OPTIONS[selectedIdx]
  const e2eMockMode = isE2EMockMode()
  const setWebcamReady = useAppStore((s: AppState) => s.setWebcamReady)
  const setWebcamError = useAppStore((s: AppState) => s.setWebcamError)
  const setPoseTrackingState = useAppStore((s: AppState) => s.setPoseTrackingState)

  // ── 웹캠 (live 모드에서만 활성) ──
  const { videoRef } = useSdkWebcam({
    width: 1280,
    height: 720,
    facingMode: 'user',
    enabled: mode === 'live',
    mockMode: e2eMockMode,
    onReadyChange: setWebcamReady,
    onErrorChange: (message) => {
      setWebcamError(getLocalizedWebcamError(message))
    },
  })

  // ── 포즈 추적 (live 모드에서만 활성) ──
  const tracker = useSdkPoseTracker(videoRef, {
    enabled: mode === 'live' && !e2eMockMode,
    modelComplexity: 'lite',
    outputSegmentationMasks: false,
  })

  useEffect(() => {
    if (mode !== 'live') {
      setPoseTrackingState({
        landmarks: null,
        poseRig: null,
        poseConfidence: 0,
        poseFps: 0,
        isTracking: false,
        silhouetteWidths: null,
        poseFrameWidth: 0,
        poseFrameHeight: 0,
        detectedPersonCount: 0,
        lockedPersonId: null,
        trackingQuality: {
          level: 'idle',
          reasons: ['no_person_detected'],
          updatedAt: Date.now(),
        },
      })
      return
    }

    if (e2eMockMode) {
      const publishMockFrame = (): void => {
        const mockLandmarks = createMockPoseLandmarks()
        const mockPoseRig = createMockPoseRig()
        const mockSilhouetteWidths = createMockSilhouetteWidths()

        setPoseTrackingState({
          landmarks: mockLandmarks,
          poseRig: mockPoseRig,
          poseConfidence: 0.98,
          poseFps: 30,
          isTracking: true,
          silhouetteWidths: mockSilhouetteWidths,
          poseFrameWidth: 1280,
          poseFrameHeight: 720,
          detectedPersonCount: 1,
          lockedPersonId: 'pose-0',
          trackingQuality: createMockTrackingQuality(),
        })
      }

      publishMockFrame()
      const intervalId = window.setInterval(publishMockFrame, 50)

      return () => {
        window.clearInterval(intervalId)
      }
    }

    setPoseTrackingState({
      landmarks: toNormalizedLandmarks(tracker.landmarks),
      poseRig: tracker.poseRig as PoseRig | null,
      poseConfidence: tracker.confidence,
      poseFps: tracker.fps,
      isTracking: tracker.isTracking,
      silhouetteWidths: tracker.silhouetteWidths,
      poseFrameWidth: tracker.poseFrameWidth,
      poseFrameHeight: tracker.poseFrameHeight,
      detectedPersonCount: tracker.detectedPersonCount,
      lockedPersonId: tracker.lockedPersonId,
      trackingQuality: tracker.trackingQuality,
    })
  }, [
    e2eMockMode,
    mode,
    setPoseTrackingState,
    tracker.confidence,
    tracker.detectedPersonCount,
    tracker.fps,
    tracker.isTracking,
    tracker.landmarks,
    tracker.lockedPersonId,
    tracker.poseFrameHeight,
    tracker.poseFrameWidth,
    tracker.poseRig,
    tracker.silhouetteWidths,
    tracker.trackingQuality,
  ])

  // ── Callbacks ──
  const handleBoneMapReady = useCallback((map: Map<string, THREE.Bone>) => {
    setBoneMap(map)
  }, [])

  const handleBoneBindingMapReady = useCallback((map: GarmentBoneBindingMap) => {
    setBoneBindingMap(map)
  }, [])

  const handleFitProfileReady = useCallback((fp: GarmentFitProfile) => {
    setFitProfile(fp)
  }, [])

  const handleGarmentRootReady = useCallback((root: THREE.Group) => {
    setGarmentRoot(root)
  }, [])

  const handleFacingChange = useCallback((info: FacingInfo) => {
    setFacingInfo(info)
  }, [])

  const handleError = useCallback((msg: string) => {
    if (msg) setError(msg)
    else setError(null)
  }, [])

  const handleStatus = useCallback((msg: string) => {
    setStatus(msg)
  }, [])

  const handleGarmentChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const idx = Number(e.target.value)
      setSelectedIdx(idx)
      setError(null)
      setBoneMap(null)
      setBoneBindingMap(null)
      setFitProfile(null)
      setGarmentRoot(null)
      setLoadKey((k) => k + 1)
    },
    [],
  )

  const handleModeToggle = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'debug' ? 'live' : 'debug'
      if (next === 'debug') {
        // live → debug: garmentRoot transform 완전 초기화
        if (garmentRoot) {
          garmentRoot.position.set(0, 0, 0)
          garmentRoot.scale.set(1, 1, 1)
          garmentRoot.quaternion.identity()
        }
        // bone rotation은 PoseDriver cleanup effect에서 resetPoseState로 복원됨
      }
      return next
    })
  }, [garmentRoot])

  const webcamError = useAppStore((s: AppState) => s.webcamError)
  const isTracking = useAppStore((s: AppState) => s.isTracking)

  return (
    <div className="relative w-full h-full bg-gray-950">
      {/* Status bar */}
      <div className="absolute left-4 top-4 z-20 space-y-2">
        {/* Mode toggle */}
        <div className="bg-gray-900/90 text-white rounded-lg px-3 py-2 text-xs">
          <button
            onClick={handleModeToggle}
            className={`w-full rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'live'
                ? 'bg-green-600 hover:bg-green-700'
                : 'bg-gray-700 hover:bg-gray-600'
            }`}
          >
            {mode === 'debug' ? 'Switch to LIVE' : 'Switch to DEBUG'}
          </button>
          <div className="mt-1 text-[10px] text-gray-400 text-center">
            Mode: <span className={mode === 'live' ? 'text-green-400' : 'text-gray-300'}>{mode.toUpperCase()}</span>
          </div>
          {mode === 'live' && (
            <button
              onClick={() => setShowLandmarks((v) => !v)}
              className={`w-full mt-1 rounded px-3 py-1 text-xs font-medium transition-colors ${
                showLandmarks
                  ? 'bg-cyan-600 hover:bg-cyan-700'
                  : 'bg-gray-700 hover:bg-gray-600'
              }`}
            >
              Skeleton {showLandmarks ? 'ON' : 'OFF'}
            </button>
          )}
          <button
            onClick={() => setShowBackView((v) => !v)}
            className={`w-full mt-1 rounded px-3 py-1 text-xs font-medium transition-colors ${
              showBackView
                ? 'bg-purple-600 hover:bg-purple-700'
                : 'bg-gray-700 hover:bg-gray-600'
            }`}
          >
            Back View {showBackView ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Garment selector */}
        <div className="bg-gray-900/90 text-white rounded-lg px-3 py-2 text-xs">
          <label className="block text-gray-400 mb-1">Garment Model</label>
          <select
            value={selectedIdx}
            onChange={handleGarmentChange}
            className="bg-gray-800 text-white rounded px-2 py-1 text-xs w-full"
          >
            {GARMENT_OPTIONS.map((opt, i) => (
              <option key={opt.url} value={i}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Status + FPS */}
        <div className="bg-gray-900/90 text-white rounded-lg px-3 py-2 text-xs max-w-sm">
          {error ? (
            <div className="space-y-1">
              <div className="text-red-400 font-bold">
                {selected.expectFail ? '✓ REJECTED (expected)' : '✗ ERROR'}
              </div>
              <div className="text-red-300 text-[10px] whitespace-pre-wrap max-h-32 overflow-y-auto">
                {error}
              </div>
            </div>
          ) : (
            <span className="text-gray-300">{status}</span>
          )}
          <div className="mt-1 text-gray-500">
            FPS: <span className={fps >= 30 ? 'text-green-400' : 'text-yellow-400'}>{fps}</span>
          </div>
          {mode === 'live' && (
            <div className="mt-1 text-gray-500 space-y-0.5">
              <div>
                Tracking: <span className={isTracking ? 'text-green-400' : 'text-yellow-400'}>{isTracking ? 'ON' : 'OFF'}</span>
                {' | '}
                Facing: <span className={
                  facingInfo.zone === 'front' ? 'text-green-400' :
                  facingInfo.zone === 'side' ? 'text-yellow-400' : 'text-red-400'
                }>{facingInfo.zone.toUpperCase()}{facingInfo.zone === 'back' ? ' (frozen)' : ''}</span>
              </div>
              <div className="text-[10px] font-mono">
                YAW: {(facingInfo.bodyYaw * 180 / Math.PI).toFixed(1)}° [{facingInfo.zone}]
              </div>
              <div className="text-[10px] font-mono">
                PITCH: {(facingInfo.bodyPitch * 180 / Math.PI).toFixed(1)}° [<span className={facingInfo.pitchClamped ? 'text-red-400' : 'text-green-400'}>{facingInfo.pitchClamped ? 'CLAMPED' : 'OK'}</span>]
              </div>
            </div>
          )}
          {mode === 'live' && webcamError && (
            <div className="mt-1 text-red-400 text-[10px]">{webcamError}</div>
          )}
        </div>
      </div>

      {/* R3F Canvas */}
      <Canvas
        camera={{ position: [0, 1, 2.5], fov: 50, near: 0.01, far: 100 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
        className="w-full h-full"
      >
        <SceneContent
          garmentUrl={selected.url}
          garmentType={selected.type}
          loadKey={loadKey}
          mode={mode}
          onBoneMapReady={handleBoneMapReady}
          onBoneBindingMapReady={handleBoneBindingMapReady}
          onFitProfileReady={handleFitProfileReady}
          onGarmentRootReady={handleGarmentRootReady}
          onError={handleError}
          onStatus={handleStatus}
          onFps={setFps}
        />
        {/* PoseDriver: live 모드 + 데이터 준비 완료 시에만 활성 */}
        {mode === 'live' && boneBindingMap && fitProfile && garmentRoot && (
          <PoseDriver
            boneBindingMap={boneBindingMap}
            fitProfile={fitProfile}
            garmentRoot={garmentRoot}
            onFacingChange={handleFacingChange}
          />
        )}
        {showBackView && garmentRoot && (
          <BackViewPIP garmentRoot={garmentRoot} />
        )}
      </Canvas>

      {/* PIP 테두리 + 라벨 (CSS 오버레이) */}
      {showBackView && (
        <div
          className="absolute bottom-4 right-4 z-10 pointer-events-none"
          style={{ width: '22%', height: '28%' }}
        >
          <div className="w-full h-full border border-gray-600 rounded-lg overflow-hidden">
            <div className="absolute top-1 left-2 text-[10px] text-gray-400 font-mono">
              BACK VIEW
            </div>
          </div>
        </div>
      )}

      {/* Pose landmark overlay (live 모드 디버그용) */}
      {mode === 'live' && <PoseLandmarkOverlay visible={showLandmarks} />}

      {/* Debug pose controls (debug 모드에서만 표시) */}
      {mode === 'debug' && <DebugPosePlayer boneMap={boneMap} />}
    </div>
  )
}
