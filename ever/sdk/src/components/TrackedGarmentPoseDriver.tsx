import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useEffect, useRef } from "react";

import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import type {
  GarmentBoneBindingMap,
  GarmentFitProfile,
} from "../garment/garmentFitProfile";
import {
  resetPoseState,
  usePoseApplicationRefs,
} from "../garment/poseApplication";
import {
  createTrackedGarmentMotionState,
  resetTrackedGarmentMotionState,
  updateTrackedGarmentMotion,
} from "../garment/trackedGarmentMotion";
import type { GarmentRenderAdjustment } from "../types/garment";
import type { GarmentScaleParams } from "../types/measurement";

export interface TrackedGarmentPoseDriverProps {
  garmentRootRef: React.RefObject<THREE.Group | null>;
  boneBindingMap: GarmentBoneBindingMap;
  fitProfile: GarmentFitProfile | null;
  garmentScale: GarmentScaleParams | null;
  renderAdjustment?: GarmentRenderAdjustment | null;
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
}

export function TrackedGarmentPoseDriver({
  garmentRootRef,
  boneBindingMap,
  fitProfile,
  garmentScale,
  renderAdjustment = null,
  landmarks,
  worldLandmarks,
  poseFrameWidth,
  poseFrameHeight,
}: TrackedGarmentPoseDriverProps) {
  const { viewport } = useThree();
  const poseRefs = usePoseApplicationRefs();
  const motionStateRef = useRef(createTrackedGarmentMotionState());

  useEffect(() => {
    const garmentRoot = garmentRootRef.current;
    const currentMotionState = motionStateRef.current;

    if (garmentRoot) {
      garmentRoot.position.set(0, 0, 0);
      // 스케일은 초기화하지 않는다. useFrame이 다음 프레임에서
      // 토르소 기반 올바른 스케일을 즉시 적용하므로,
      // (1,1,1)로 리셋하면 원래 크기로 복구되는 깜빡임이 발생한다.
      garmentRoot.quaternion.identity();
    }

    resetPoseState(boneBindingMap, poseRefs);
    resetTrackedGarmentMotionState(currentMotionState);

    return () => {
      resetPoseState(boneBindingMap, poseRefs);
      resetTrackedGarmentMotionState(currentMotionState);
    };
    // fitProfile은 의존성에서 제외한다. fitProfile 변경 시 전체 모션 상태를
    // 리셋하면 스무딩 상태 손실로 스케일 점프가 발생한다.
    // fitProfile은 useFrame에서 매 프레임 자연스럽게 반영된다.
    // boneBindingMap 변경(의류 교체)만 리셋을 트리거한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boneBindingMap, garmentRootRef, poseRefs]);

  useFrame((_, delta) => {
    const garmentRoot = garmentRootRef.current;

    if (!garmentRoot || !fitProfile) {
      return;
    }

    updateTrackedGarmentMotion({
      fitProfile,
      garmentRoot,
      boneBindingMap,
      poseRefs,
      motionState: motionStateRef.current,
      landmarks,
      worldLandmarks,
      garmentScale,
      renderAdjustment,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      poseFrameWidth,
      poseFrameHeight,
      delta,
    });
  });

  return null;
}
