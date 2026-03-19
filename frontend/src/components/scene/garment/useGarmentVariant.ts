// 의류 GLB 로딩, 인스턴스 생성, fit profile 계산을 담당하는 훅

import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  applySleeveScale,
  computeGarmentFitProfile,
  createGarmentInstance,
  disposeGarmentInstance,
  type GarmentBoneBindingMap,
  type GarmentFitProfile,
  type GarmentInstance,
} from '@/lib/garment/garmentInstance';
import type { GarmentScaleParams } from '@/types/measurement';

interface GarmentBounds {
  center: THREE.Vector3;
  size: THREE.Vector3;
}

interface UseGarmentVariantParams {
  url: string;
  refShoulderWidth?: number;
  garmentScale?: GarmentScaleParams | null;
  enableRuntimeBoneFallback?: boolean;
  onLoaded: (loaded: boolean) => void;
  onError: (error: string | null) => void;
}

interface UseGarmentVariantResult {
  garmentInstance: GarmentInstance;
  garmentBounds: GarmentBounds | null;
  garmentFitProfile: GarmentFitProfile;
  bonesRef: React.MutableRefObject<GarmentBoneBindingMap>;
}

/** 의류 GLB를 로드하고 인스턴스/fit profile/바운딩을 관리한다. */
export function useGarmentVariant({
  url,
  refShoulderWidth,
  garmentScale = null,
  enableRuntimeBoneFallback = false,
  onLoaded,
  onError,
}: UseGarmentVariantParams): UseGarmentVariantResult {
  const { scene } = useGLTF(url, '/draco/');
  const bonesRef = useRef<GarmentBoneBindingMap>(new Map());
  const prevRotationsClearRef = useRef<() => void>(() => {});

  // 외부에서 prevRotations 초기화 콜백을 등록할 수 있도록 노출
  // (variant 변경 시 포즈 스무딩 상태도 초기화해야 하므로)
  const garmentInstance = useMemo(() => {
    prevRotationsClearRef.current();
    const instance = createGarmentInstance(scene, {
      enableRuntimeBoneFallback,
    });
    bonesRef.current = instance.bones;
    return instance;
  }, [enableRuntimeBoneFallback, scene]);

  const garmentFitProfile = useMemo(
    () =>
      computeGarmentFitProfile(
        garmentInstance.scene,
        garmentInstance.bones,
        refShoulderWidth ?? 1,
      ),
    [garmentInstance.bones, garmentInstance.scene, refShoulderWidth],
  );

  const garmentBounds = useMemo<GarmentBounds | null>(() => {
    if (garmentFitProfile.boundsSize.lengthSq() <= 0) {
      return null;
    }

    return {
      center: garmentFitProfile.boundsCenter.clone(),
      size: garmentFitProfile.boundsSize.clone(),
    };
  }, [garmentFitProfile]);

  // 소매 스케일 적용
  useEffect(() => {
    applySleeveScale(bonesRef.current, garmentScale?.sleeveScale ?? 1);
  }, [garmentInstance, garmentScale]);

  // 의류 로드 상태 알림 및 정리
  useEffect(() => {
    if (garmentInstance.skinnedMeshes.length === 0) {
      console.warn(
        '[애니메이션 의류] 아바타 착의용 본이 없어 3D 의류 렌더링을 중단합니다.',
      );

      onLoaded(false);
      onError(
        '아바타 착의용 본이 없는 의류입니다. 런타임 본 폴백은 실패 시에만 활성화됩니다.',
      );

      return () => {
        disposeGarmentInstance(garmentInstance);
        onLoaded(false);
      };
    }

    onLoaded(true);
    onError(null);

    return () => {
      disposeGarmentInstance(garmentInstance);
      onLoaded(false);
    };
  }, [garmentInstance, onError, onLoaded]);

  return {
    garmentInstance,
    garmentBounds,
    garmentFitProfile,
    bonesRef,
  };
}
