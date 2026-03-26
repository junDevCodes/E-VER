'use client';

/**
 * 쇼케이스 피팅에서 사용하는 리깅 의류 렌더링 모드.
 *
 * garments 폴더의 GLB를 로드해 포즈 추적 결과를 적용한다.
 */

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { TrackedGarmentPoseDriver } from '@/components/ar/scene/garment/TrackedGarmentPoseDriver';
import { useAvatarVariant } from '@/components/ar/scene/avatar/useAvatarVariant';
import {
  computeGarmentFitProfile,
  type GarmentFitProfile,
} from '@/lib/ar/garment/garmentInstance';
import { useAppStore } from '@/lib/ar/store';
import type { GarmentScaleParams } from '@/types/ar-measurement';
import type { ClothParams } from '@/types/physics';

interface AnimatedGarmentProps {
  url: string;
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
  garmentScale?: GarmentScaleParams | null;
  enableRuntimeBoneFallback: boolean;
  physicsEnabled: boolean;
  physicsParams: ClothParams;
  physicsResetVersion: number;
}

export function AnimatedGarment({
  url,
  landmarks,
  worldLandmarks,
  poseFrameWidth,
  poseFrameHeight,
}: AnimatedGarmentProps) {
  const debugMode = useAppStore((state) => state.debugMode);
  const setGarmentLoaded = useAppStore((state) => state.setGarmentLoaded);
  const setGarmentError = useAppStore((state) => state.setGarmentError);
  const rootGroupRef = useRef<THREE.Group>(null);
  const [fitProfile, setFitProfile] = useState<GarmentFitProfile | null>(null);

  // 전달된 피팅 에셋 GLB를 아바타 로더로 로드해 본 구조를 재사용한다.
  const { scene: clothingScene, bones: clothingBones } = useAvatarVariant({
    url,
  });

  // fitProfile 계산 (위치·스케일 기준점)
  useLayoutEffect(() => {
    clothingScene.updateMatrixWorld(true);
    const nextFitProfile = computeGarmentFitProfile(clothingScene, clothingBones, 1);
    setFitProfile(nextFitProfile);
    console.info(
      '[의류 단독] fitProfile — referenceWidth:',
      nextFitProfile.referenceWidth.toFixed(4),
      'boundsSize:',
      nextFitProfile.boundsSize.toArray().map((v: number) => v.toFixed(3)),
    );
  }, [clothingBones, clothingScene]);

  // 의류 머터리얼: 서비스 모드에서 원본 그대로, 디버그에서 반투명
  useEffect(() => {
    clothingScene.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) {
        return;
      }
      if (child.name.startsWith('Collision')) {
        child.visible = false;
        return;
      }
      child.visible = true;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((mat) => {
        if (!('opacity' in mat)) {
          return;
        }
        if (debugMode) {
          mat.transparent = true;
          mat.opacity = 0.34;
          mat.depthWrite = false;
          mat.side = THREE.DoubleSide;
        } else {
          mat.transparent = false;
          mat.opacity = 1.0;
          mat.depthWrite = true;
          mat.side = THREE.FrontSide;
        }
        mat.needsUpdate = true;
      });
    });
  }, [clothingScene, debugMode]);

  // 로드 완료 알림
  useEffect(() => {
    setGarmentLoaded(true);
    setGarmentError(null);
    return () => setGarmentLoaded(false);
  }, [setGarmentError, setGarmentLoaded]);

  return (
    <group ref={rootGroupRef}>
      <primitive object={clothingScene} />
      <TrackedGarmentPoseDriver
        garmentRootRef={rootGroupRef}
        boneBindingMap={clothingBones}
        fitProfile={fitProfile}
        landmarks={landmarks}
        worldLandmarks={worldLandmarks}
        poseFrameWidth={poseFrameWidth}
        poseFrameHeight={poseFrameHeight}
      />
    </group>
  );
}
