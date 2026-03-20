// 의류 GLB 로딩, 인스턴스 생성, fit profile 계산을 담당하는 훅

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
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
  bonesRef: MutableRefObject<GarmentBoneBindingMap>;
  renderMode: 'skinned' | 'empty';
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
    return createGarmentInstance(scene, {
      enableRuntimeBoneFallback,
    });
  }, [enableRuntimeBoneFallback, scene]);

  useEffect(() => {
    prevRotationsClearRef.current();
    bonesRef.current = garmentInstance.bones;
  }, [garmentInstance]);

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
  const renderMode = useMemo<'skinned' | 'empty'>(() => {
    if (garmentInstance.skinnedMeshes.length > 0) {
      return 'skinned';
    }

    return 'empty';
  }, [garmentInstance.skinnedMeshes.length]);

  // 소매 스케일 적용
  useEffect(() => {
    applySleeveScale(bonesRef.current, garmentScale?.sleeveScale ?? 1);
  }, [garmentInstance, garmentScale]);

  // 의류 로드 상태 알림 및 정리
  useEffect(() => {
    if (renderMode === 'empty') {
      console.warn(
        '[애니메이션 의류] 렌더 가능한 메시가 없어 3D 의류 렌더링을 중단합니다.',
      );

      onLoaded(false);
      onError(
        '렌더 가능한 의류 메시를 찾지 못했습니다.',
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
  }, [garmentInstance, onError, onLoaded, renderMode]);

  return {
    garmentInstance,
    garmentBounds,
    garmentFitProfile,
    bonesRef,
    renderMode,
  };
}
