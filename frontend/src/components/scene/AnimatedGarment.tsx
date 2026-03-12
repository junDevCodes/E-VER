'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ClothPhysicsEffect } from '@/components/scene/ClothPhysicsEffect';
import {
  applyBoneRotation,
  applySleeveScale,
  computeGarmentFitProfile,
  createGarmentInstance,
  disposeGarmentInstance,
  resetBoneRotations,
  type GarmentBoneBindingMap,
} from '@/lib/garment/garmentInstance';
import {
  computeGarmentRootQuaternion,
  computeGarmentGroupYaw,
  computeStableShoulderWidth,
} from '@/lib/garment/fitMotion';
import {
  landmarkDistance,
  landmarkToThreePosition,
  midpointToThree,
} from '@/lib/pose/coordinateTransform';
import { getBoneRotation } from '@/lib/pose/boneMapping';
import { useAppStore } from '@/lib/store';
import type { GarmentScaleParams } from '@/types/measurement';
import type { ClothParams } from '@/types/physics';
import { DEFAULT_SMOOTHING, LANDMARK, type PoseRig } from '@/types/pose';

interface AnimatedGarmentProps {
  url: string;
  poseRig: PoseRig | null;
  worldLandmarks?: NormalizedLandmark[] | null;
  refShoulderWidth?: number;
  measurementScale?: GarmentScaleParams | null;
  physicsEnabled: boolean;
  physicsParams: ClothParams;
  physicsResetVersion: number;
}

interface PrevRotation {
  x: number;
  y: number;
  z: number;
}

const DEFAULT_SHOULDER_SCALE_MULTIPLIER = 1.35;
const BONE_ANCHORED_SCALE_MULTIPLIER = 1.05;
const GARMENT_VERTICAL_OFFSET_RATIO = 0.05;
const BONE_ANCHORED_VERTICAL_OFFSET_RATIO = 0;
const IDLE_GARMENT_HEIGHT_RATIO = 0.58;
const IDLE_GARMENT_Y_OFFSET_RATIO = -0.04;
const GROUP_ROTATION_ALPHA = 0.3;
const SCALE_SMOOTHING_ALPHA = 0.3;
const BONE_ROTATION_ALPHA = 0.3;
const WIDTH_SCALE_BLEND_RATIO = 0.62;
const DEBUG_MARKER_RADIUS = 0.04;
const DEBUG_MARKER_DEPTH = 0.12;
const IDENTITY_QUATERNION = new THREE.Quaternion();

const BONE_VISIBILITY_MAP: Record<string, readonly number[]> = {
  Hips: [LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP],
  Spine: [
    LANDMARK.LEFT_SHOULDER,
    LANDMARK.RIGHT_SHOULDER,
    LANDMARK.LEFT_HIP,
    LANDMARK.RIGHT_HIP,
  ],
  Chest: [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER],
  LeftShoulder: [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_ELBOW],
  LeftUpperArm: [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_ELBOW],
  LeftLowerArm: [LANDMARK.LEFT_ELBOW, LANDMARK.LEFT_WRIST],
  RightShoulder: [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_ELBOW],
  RightUpperArm: [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_ELBOW],
  RightLowerArm: [LANDMARK.RIGHT_ELBOW, LANDMARK.RIGHT_WRIST],
  LeftUpperLeg: [LANDMARK.LEFT_HIP, LANDMARK.LEFT_KNEE],
  LeftLowerLeg: [LANDMARK.LEFT_KNEE, LANDMARK.LEFT_ANKLE],
  RightUpperLeg: [LANDMARK.RIGHT_HIP, LANDMARK.RIGHT_KNEE],
  RightLowerLeg: [LANDMARK.RIGHT_KNEE, LANDMARK.RIGHT_ANKLE],
};

function createMidpointLandmark(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
): NormalizedLandmark {
  return {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
    z: ((a.z ?? 0) + (b.z ?? 0)) * 0.5,
    visibility: Math.min(a.visibility ?? 1, b.visibility ?? 1),
  };
}

function updateDebugMarker(
  marker: THREE.Mesh | null,
  landmark: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
  target: THREE.Vector3,
): void {
  if (!marker) {
    return;
  }

  landmarkToThreePosition(landmark, viewportWidth, viewportHeight, true, target);
  target.z = DEBUG_MARKER_DEPTH;
  marker.position.copy(target);
}

function isBoneVisible(
  boneName: string,
  landmarks: NormalizedLandmark[],
): boolean {
  const landmarkIndices = BONE_VISIBILITY_MAP[boneName];

  if (!landmarkIndices) {
    return true;
  }

  return landmarkIndices.every(
    (landmarkIndex) =>
      (landmarks[landmarkIndex]?.visibility ?? 0) >=
      DEFAULT_SMOOTHING.visibilityThreshold,
  );
}

export function AnimatedGarment({
  url,
  poseRig,
  worldLandmarks = null,
  refShoulderWidth,
  measurementScale = null,
  physicsEnabled,
  physicsParams,
  physicsResetVersion,
}: AnimatedGarmentProps) {
  const groupRef = useRef<THREE.Group>(null);
  const bonesRef = useRef<GarmentBoneBindingMap>(new Map());
  const prevRotationsRef = useRef<Map<string, PrevRotation>>(new Map());
  const baseScaleRef = useRef(1);
  const hasLoggedScaleRef = useRef(false);
  const tempPositionRef = useRef(new THREE.Vector3());
  const tempEulerRef = useRef(new THREE.Euler());
  const tempBoneQuaternionRef = useRef(new THREE.Quaternion());
  const tempGroupQuaternionRef = useRef(new THREE.Quaternion());
  const leftShoulderPositionRef = useRef(new THREE.Vector3());
  const rightShoulderPositionRef = useRef(new THREE.Vector3());
  const leftHipPositionRef = useRef(new THREE.Vector3());
  const rightHipPositionRef = useRef(new THREE.Vector3());
  const tempMarkerPositionRef = useRef(new THREE.Vector3());
  const leftShoulderMarkerRef = useRef<THREE.Mesh>(null);
  const rightShoulderMarkerRef = useRef<THREE.Mesh>(null);
  const leftHipMarkerRef = useRef<THREE.Mesh>(null);
  const rightHipMarkerRef = useRef<THREE.Mesh>(null);

  const { scene } = useGLTF(url, '/draco/');
  const { viewport } = useThree();
  const landmarks = useAppStore((state) => state.landmarks);
  const debugMode = useAppStore((state) => state.debugMode);
  const garmentScaleHint = useAppStore((state) => state.garmentScaleHint);
  const setGarmentLoaded = useAppStore((state) => state.setGarmentLoaded);
  const setGarmentError = useAppStore((state) => state.setGarmentError);

  const garmentInstance = useMemo(() => {
    prevRotationsRef.current.clear();
    const instance = createGarmentInstance(scene);
    bonesRef.current = instance.bones;
    return instance;
  }, [scene]);

  const garmentFitProfile = useMemo(
    () =>
      computeGarmentFitProfile(
        garmentInstance.scene,
        garmentInstance.bones,
        refShoulderWidth ?? 1,
      ),
    [garmentInstance.bones, garmentInstance.scene, refShoulderWidth],
  );

  const garmentBounds = useMemo(() => {
    if (garmentFitProfile.boundsSize.lengthSq() <= 0) {
      return null;
    }

    return {
      center: garmentFitProfile.boundsCenter.clone(),
      size: garmentFitProfile.boundsSize.clone(),
    };
  }, [garmentFitProfile]);

  const garmentOffset = useMemo<[number, number, number]>(
    () => [
      -garmentFitProfile.anchor.x,
      -garmentFitProfile.anchor.y,
      -garmentFitProfile.anchor.z,
    ],
    [garmentFitProfile.anchor],
  );

  const normalizedBoundsCenter = useMemo(
    () => garmentFitProfile.boundsCenter.clone().sub(garmentFitProfile.anchor),
    [garmentFitProfile.anchor, garmentFitProfile.boundsCenter],
  );

  const computedRefWidth = refShoulderWidth ?? garmentFitProfile.referenceWidth;
  const computedRefTorsoHeight = garmentFitProfile.referenceTorsoHeight;

  const idleScale = useMemo(() => {
    if (computedRefTorsoHeight <= 0) {
      return 1;
    }

    return THREE.MathUtils.clamp(
      (viewport.height * IDLE_GARMENT_HEIGHT_RATIO) / computedRefTorsoHeight,
      0.8,
      6,
    );
  }, [computedRefTorsoHeight, viewport.height]);

  const fitScaleMultiplier =
    (measurementScale?.fitEaseScale ?? 1.02) * (garmentScaleHint ?? 1);

  useEffect(() => {
    baseScaleRef.current = 1;
    hasLoggedScaleRef.current = false;
    prevRotationsRef.current.clear();
  }, [url]);

  useEffect(() => {
    applySleeveScale(bonesRef.current, measurementScale?.sleeveScale ?? 1);
  }, [garmentInstance, measurementScale]);

  useEffect(() => {
    if (garmentInstance.skinnedMeshes.length === 0) {
      console.warn(
        '[애니메이션 의류] SkinnedMesh가 없어 천 물리를 적용하지 않습니다.',
      );
    }

    setGarmentLoaded(true);
    setGarmentError(null);

    return () => {
      disposeGarmentInstance(garmentInstance);
      setGarmentLoaded(false);
    };
  }, [garmentInstance, setGarmentError, setGarmentLoaded]);

  useFrame(() => {
    if (!groupRef.current) {
      return;
    }

    const hasTrackedPose = Boolean(poseRig && landmarks && landmarks.length >= 33);

    if (!hasTrackedPose || !landmarks) {
      resetBoneRotations(bonesRef.current);
      prevRotationsRef.current.clear();
      tempPositionRef.current.set(
        0,
        garmentFitProfile.hasBoneAnchors
          ? 0
          : computedRefTorsoHeight * IDLE_GARMENT_Y_OFFSET_RATIO,
        0,
      );
      groupRef.current.position.lerp(tempPositionRef.current, 0.15);
      baseScaleRef.current +=
        SCALE_SMOOTHING_ALPHA * (idleScale * fitScaleMultiplier - baseScaleRef.current);
      groupRef.current.scale.set(
        baseScaleRef.current * (measurementScale?.scaleX ?? 1),
        baseScaleRef.current * (measurementScale?.scaleY ?? 1),
        baseScaleRef.current * (measurementScale?.scaleZ ?? 1),
      );
      groupRef.current.quaternion.slerp(IDENTITY_QUATERNION, GROUP_ROTATION_ALPHA);
      return;
    }

    const leftShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
    const rightShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];
    const leftHip = landmarks[LANDMARK.LEFT_HIP];
    const rightHip = landmarks[LANDMARK.RIGHT_HIP];
    const shoulderMid = createMidpointLandmark(leftShoulder, rightShoulder);
    const hipMid = createMidpointLandmark(leftHip, rightHip);
    const torsoHeight = landmarkDistance(
      shoulderMid,
      hipMid,
      viewport.width,
      viewport.height,
    );

    midpointToThree(
      shoulderMid,
      hipMid,
      viewport.width,
      viewport.height,
      true,
      tempPositionRef.current,
    );
    tempPositionRef.current.y +=
      torsoHeight *
      (garmentFitProfile.hasBoneAnchors
        ? BONE_ANCHORED_VERTICAL_OFFSET_RATIO
        : GARMENT_VERTICAL_OFFSET_RATIO);
    tempPositionRef.current.z = 0;
    groupRef.current.position.lerp(tempPositionRef.current, 0.5);

    const bodyYaw = computeGarmentGroupYaw(poseRig);
    landmarkToThreePosition(
      leftShoulder,
      viewport.width,
      viewport.height,
      true,
      leftShoulderPositionRef.current,
    );
    landmarkToThreePosition(
      rightShoulder,
      viewport.width,
      viewport.height,
      true,
      rightShoulderPositionRef.current,
    );
    landmarkToThreePosition(
      leftHip,
      viewport.width,
      viewport.height,
      true,
      leftHipPositionRef.current,
    );
    landmarkToThreePosition(
      rightHip,
      viewport.width,
      viewport.height,
      true,
      rightHipPositionRef.current,
    );
    const targetGroupQuaternion = computeGarmentRootQuaternion(
      {
        leftShoulder: leftShoulderPositionRef.current,
        rightShoulder: rightShoulderPositionRef.current,
        leftHip: leftHipPositionRef.current,
        rightHip: rightHipPositionRef.current,
      },
      tempGroupQuaternionRef.current,
    );
    const userShoulderWidth = landmarkDistance(
      leftShoulder,
      rightShoulder,
      viewport.width,
      viewport.height,
    );
    const stableShoulderWidth = computeStableShoulderWidth({
      projectedShoulderWidth: userShoulderWidth,
      projectedTorsoHeight: torsoHeight,
      bodyYaw,
      worldLandmarks,
    });
    const widthScale = stableShoulderWidth / computedRefWidth;
    const torsoScale = torsoHeight / computedRefTorsoHeight;
    const bodyScale = garmentFitProfile.hasBoneAnchors
      ? THREE.MathUtils.lerp(torsoScale, widthScale, WIDTH_SCALE_BLEND_RATIO)
      : widthScale;
    const shoulderScaleMultiplier = garmentFitProfile.hasBoneAnchors
      ? BONE_ANCHORED_SCALE_MULTIPLIER
      : DEFAULT_SHOULDER_SCALE_MULTIPLIER;
    const targetScale = THREE.MathUtils.clamp(
      bodyScale * shoulderScaleMultiplier * fitScaleMultiplier,
      0.1,
      5,
    );
    baseScaleRef.current += SCALE_SMOOTHING_ALPHA * (targetScale - baseScaleRef.current);

    groupRef.current.scale.set(
      baseScaleRef.current * (measurementScale?.scaleX ?? 1),
      baseScaleRef.current * (measurementScale?.scaleY ?? 1),
      baseScaleRef.current * (measurementScale?.scaleZ ?? 1),
    );

    if (!hasLoggedScaleRef.current) {
      hasLoggedScaleRef.current = true;
      console.info(
        `[의류 스케일] 사용자 어깨폭=${userShoulderWidth.toFixed(3)}, ` +
          `몸통 높이=${torsoHeight.toFixed(3)}, ` +
          `의류 기준폭=${computedRefWidth.toFixed(3)}, ` +
          `의류 기준몸통=${computedRefTorsoHeight.toFixed(3)}, ` +
          `폭 스케일=${widthScale.toFixed(3)}, ` +
          `몸통 스케일=${torsoScale.toFixed(3)}, ` +
          `보정 계수=${shoulderScaleMultiplier.toFixed(2)}, ` +
          `여유치=${fitScaleMultiplier.toFixed(2)}, ` +
          `목표 스케일=${targetScale.toFixed(3)}, ` +
          `본 기준점 사용=${garmentFitProfile.hasBoneAnchors}, ` +
          `뷰포트=${viewport.width.toFixed(2)} x ${viewport.height.toFixed(2)}`,
      );
    }

    groupRef.current.quaternion.slerp(
      targetGroupQuaternion ?? IDENTITY_QUATERNION,
      GROUP_ROTATION_ALPHA,
    );

    if (debugMode) {
      updateDebugMarker(
        leftShoulderMarkerRef.current,
        leftShoulder,
        viewport.width,
        viewport.height,
        tempMarkerPositionRef.current,
      );
      updateDebugMarker(
        rightShoulderMarkerRef.current,
        rightShoulder,
        viewport.width,
        viewport.height,
        tempMarkerPositionRef.current,
      );
      updateDebugMarker(
        leftHipMarkerRef.current,
        leftHip,
        viewport.width,
        viewport.height,
        tempMarkerPositionRef.current,
      );
      updateDebugMarker(
        rightHipMarkerRef.current,
        rightHip,
        viewport.width,
        viewport.height,
        tempMarkerPositionRef.current,
      );
    }

    const trackedPoseRig = poseRig;

    if (!trackedPoseRig || bonesRef.current.size === 0) {
      return;
    }

    const targetEuler = tempEulerRef.current;
    for (const [boneName, bones] of bonesRef.current) {
      if (!isBoneVisible(boneName, landmarks)) {
        continue;
      }

      const rotation = getBoneRotation(boneName, trackedPoseRig);
      if (!rotation) {
        targetEuler.set(0, 0, 0);
        applyBoneRotation(bones, targetEuler, tempBoneQuaternionRef.current);
        continue;
      }

      targetEuler.set(rotation.x, rotation.y, rotation.z);
      const prev = prevRotationsRef.current.get(boneName);

      if (!prev) {
        applyBoneRotation(bones, targetEuler, tempBoneQuaternionRef.current);
        prevRotationsRef.current.set(boneName, {
          x: targetEuler.x,
          y: targetEuler.y,
          z: targetEuler.z,
        });
        continue;
      }

      prev.x += BONE_ROTATION_ALPHA * (targetEuler.x - prev.x);
      prev.y += BONE_ROTATION_ALPHA * (targetEuler.y - prev.y);
      prev.z += BONE_ROTATION_ALPHA * (targetEuler.z - prev.z);

      targetEuler.set(prev.x, prev.y, prev.z);
      applyBoneRotation(bones, targetEuler, tempBoneQuaternionRef.current);
    }
  }, -1);

  return (
    <group ref={groupRef}>
      <primitive object={garmentInstance.scene} position={garmentOffset} />
      {garmentInstance.skinnedMeshes.map((skinnedMesh) => (
        <ClothPhysicsEffect
          key={skinnedMesh.uuid}
          mesh={skinnedMesh}
          enabled={physicsEnabled}
          params={physicsParams}
          resetVersion={physicsResetVersion}
          collisionMarginScale={fitScaleMultiplier}
        />
      ))}

      {debugMode && garmentBounds ? (
        <>
          <mesh position={normalizedBoundsCenter} renderOrder={10}>
            <boxGeometry
              args={[garmentBounds.size.x, garmentBounds.size.y, garmentBounds.size.z]}
            />
            <meshBasicMaterial
              color='#67e8f9'
              depthTest={false}
              opacity={0.75}
              toneMapped={false}
              transparent
              wireframe
            />
          </mesh>

          <mesh ref={leftShoulderMarkerRef} renderOrder={11}>
            <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
            <meshBasicMaterial color='#22d3ee' depthTest={false} toneMapped={false} />
          </mesh>
          <mesh ref={rightShoulderMarkerRef} renderOrder={11}>
            <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
            <meshBasicMaterial color='#22d3ee' depthTest={false} toneMapped={false} />
          </mesh>
          <mesh ref={leftHipMarkerRef} renderOrder={11}>
            <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
            <meshBasicMaterial color='#fb923c' depthTest={false} toneMapped={false} />
          </mesh>
          <mesh ref={rightHipMarkerRef} renderOrder={11}>
            <sphereGeometry args={[DEBUG_MARKER_RADIUS, 12, 12]} />
            <meshBasicMaterial color='#fb923c' depthTest={false} toneMapped={false} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}
