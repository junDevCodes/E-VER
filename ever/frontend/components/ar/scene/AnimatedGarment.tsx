'use client';

/**
 * 아바타 + 의류 렌더링 오케스트레이터.
 *
 * 현재 표준 경로:
 * 1. body preset 로드
 * 2. garment 로드 후 avatar skeleton에 재바인딩
 * 3. 화면 위치/스케일은 normalized landmark 기반으로 보정
 * 4. 본 회전은 world landmark 우선, normalized landmark 폴백으로 적용
 */

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  applyLandmarkPoseToGarment,
  resetPoseState,
  useGarmentVariant,
  usePoseApplicationRefs,
} from '@/components/ar/scene/garment';
import { useAvatarVariant } from '@/components/ar/scene/avatar/useAvatarVariant';
import { computeGarmentGroupYaw } from '@/lib/ar/garment/fitMotion';
import {
  applyTrackedModelTransform,
  createTrackedModelTransformScratch,
  updateTrackedModelTransform,
} from '@/lib/ar/garment/trackedModelTransform';
import {
  applyFitProfileAlignment,
  computeGarmentFitProfile,
  rebindSkinnedMeshesToAvatar,
  type GarmentFitProfile,
} from '@/lib/ar/garment/garmentInstance';
import { useAppStore } from '@/lib/ar/store';
import type { GarmentScaleParams } from '@/types/ar-measurement';
import type { ClothParams } from '@/types/physics';
import type { PoseRig } from '@/types/pose';

interface AnimatedGarmentProps {
  url: string;
  bodyPresetUrl: string;
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseRig: PoseRig | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
  garmentScale?: GarmentScaleParams | null;
  enableRuntimeBoneFallback: boolean;
  physicsEnabled: boolean;
  physicsParams: ClothParams;
  physicsResetVersion: number;
}

const AVATAR_SERVICE_OPACITY = 0.12;
const AVATAR_DEBUG_OPACITY = 0.34;
const AVATAR_DEBUG_RENDER_ORDER = 8;

function applyAvatarDebugVisibility(scene: THREE.Group, debugMode: boolean): void {
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }

    if (child.name.startsWith('Collision')) {
      child.visible = false;
      return;
    }

    child.visible = true;
    child.renderOrder = debugMode ? AVATAR_DEBUG_RENDER_ORDER : 0;
    const materials = Array.isArray(child.material) ? child.material : [child.material];

    materials.forEach((material) => {
      if (
        !('transparent' in material) ||
        !('depthWrite' in material) ||
        !('depthTest' in material) ||
        !('side' in material)
      ) {
        return;
      }

      material.transparent = true;
      material.depthWrite = false;
      material.depthTest = !debugMode;
      material.side = debugMode ? THREE.DoubleSide : THREE.FrontSide;
      material.needsUpdate = true;

      if ('opacity' in material) {
        material.opacity = debugMode ? AVATAR_DEBUG_OPACITY : AVATAR_SERVICE_OPACITY;
      }
    });
  });
}

export function AnimatedGarment({
  url,
  bodyPresetUrl,
  landmarks,
  worldLandmarks,
  poseRig,
  poseFrameWidth,
  poseFrameHeight,
  garmentScale = null,
  enableRuntimeBoneFallback,
}: AnimatedGarmentProps) {
  const { viewport } = useThree();
  const debugMode = useAppStore((state) => state.debugMode);
  const setGarmentLoaded = useAppStore((state) => state.setGarmentLoaded);
  const setGarmentError = useAppStore((state) => state.setGarmentError);
  const rootGroupRef = useRef<THREE.Group>(null);
  const garmentGroupRef = useRef<THREE.Group>(null);
  const transformScratchRef = useRef(createTrackedModelTransformScratch());
  const poseApplicationRefs = usePoseApplicationRefs();

  // === 아바타 로딩 (VRM 또는 GLB) ===
  const { scene: avatarScene, bones: avatarBones } = useAvatarVariant({ url: bodyPresetUrl });
  const { garmentFitProfile, garmentInstance, renderMode } = useGarmentVariant({
    url,
    garmentScale,
    enableRuntimeBoneFallback,
    onLoaded: setGarmentLoaded,
    onError: setGarmentError,
  });

  // fitProfile 계산 (위치/스케일 매칭용)
  const fitProfileRef = useRef<GarmentFitProfile | null>(null);
  useEffect(() => {
    avatarScene.updateMatrixWorld(true);
    fitProfileRef.current = computeGarmentFitProfile(avatarScene, avatarBones, 1);
    console.info(
      '[아바타] fitProfile — referenceWidth:', fitProfileRef.current.referenceWidth.toFixed(4),
      'boundsSize:', fitProfileRef.current.boundsSize.toArray().map((v: number) => v.toFixed(3)),
    );
  }, [avatarBones, avatarScene]);

  // 서비스 화면에서는 바디 메쉬를 숨기고, 디버그에서만 반투명하게 노출한다.
  useEffect(() => {
    applyAvatarDebugVisibility(avatarScene, debugMode);
  }, [avatarScene, debugMode]);

  // 의류 루트 정렬과 스켈레톤 재바인딩은 같은 커밋에서 처리한다.
  // DetachedBind는 바인드 뒤 루트를 옮기면 의류가 어깨에서 이탈할 수 있다.
  useLayoutEffect(() => {
    if (!garmentGroupRef.current || !fitProfileRef.current || renderMode !== 'skinned') {
      return;
    }

    avatarScene.updateMatrixWorld(true);
    applyFitProfileAlignment(
      garmentFitProfile,
      fitProfileRef.current,
      garmentGroupRef.current,
      {
        scaleX: garmentScale?.scaleX ?? 1,
        scaleY: garmentScale?.scaleY ?? 1,
        scaleZ: garmentScale?.scaleZ ?? 1,
        scaleMultiplier: garmentScale?.fitEaseScale ?? 1,
      },
    );
    garmentGroupRef.current.updateMatrixWorld(true);

    if (garmentInstance.skinnedMeshes.length === 0) {
      return;
    }

    const reboundCount = rebindSkinnedMeshesToAvatar(
      garmentInstance.skinnedMeshes,
      avatarBones,
    );
    console.info(
      `[아바타 착의] 정렬 후 공유 스켈레톤 바인딩 완료: ${reboundCount}/${garmentInstance.skinnedMeshes.length}`,
    );
  }, [
    avatarBones,
    avatarScene,
    garmentFitProfile,
    garmentInstance.skinnedMeshes,
    garmentScale?.fitEaseScale,
    garmentScale?.scaleX,
    garmentScale?.scaleY,
    garmentScale?.scaleZ,
    renderMode,
  ]);

  // 아바타/의류가 교체될 때 포즈 상태를 정리한다.
  useEffect(() => {
    return () => {
      resetPoseState(avatarBones, poseApplicationRefs);
    };
  }, [avatarBones, poseApplicationRefs]);

  // === 프레임 루프 ===
  useFrame(() => {
    const hasTrackingLandmarks = Boolean(landmarks && landmarks.length >= 33);
    const landmarkPoseSource =
      worldLandmarks && worldLandmarks.length >= 33 ? worldLandmarks : landmarks;
    const landmarkCoordinateSpace =
      worldLandmarks && worldLandmarks.length >= 33 ? 'world' : 'normalized';
    const hasLandmarkPose = Boolean(landmarkPoseSource && landmarkPoseSource.length >= 33);
    const bodyYaw = computeGarmentGroupYaw(poseRig);

    // 위치/스케일 매칭
    if (hasTrackingLandmarks && landmarks && fitProfileRef.current && rootGroupRef.current) {
      updateTrackedModelTransform(
        fitProfileRef.current,
        landmarks,
        viewport.width,
        viewport.height,
        transformScratchRef.current,
        {
          sourceWidth: poseFrameWidth,
          sourceHeight: poseFrameHeight,
          bodyYaw,
          worldLandmarks,
        },
      );
      applyTrackedModelTransform(rootGroupRef.current, transformScratchRef.current);
    }

    // 본 회전의 표준 경로는 direct landmark solver다.
    if (hasLandmarkPose && landmarkPoseSource) {
      applyLandmarkPoseToGarment(
        landmarkPoseSource,
        avatarBones,
        poseApplicationRefs,
        { coordinateSpace: landmarkCoordinateSpace },
      );
    } else {
      resetPoseState(avatarBones, poseApplicationRefs);
    }
  });

  return (
    <group ref={rootGroupRef}>
      <primitive object={avatarScene} />
      {renderMode === 'skinned' ? (
        <group ref={garmentGroupRef}>
          <primitive object={garmentInstance.scene} />
        </group>
      ) : null}
    </group>
  );
}
