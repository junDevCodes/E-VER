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

export interface TrackedGarmentPoseDriverProps {
  garmentRootRef: React.RefObject<THREE.Group | null>;
  boneBindingMap: GarmentBoneBindingMap;
  fitProfile: GarmentFitProfile | null;
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
}

export function TrackedGarmentPoseDriver({
  garmentRootRef,
  boneBindingMap,
  fitProfile,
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
      garmentRoot.scale.set(1, 1, 1);
      garmentRoot.quaternion.identity();
    }

    resetPoseState(boneBindingMap, poseRefs);
    resetTrackedGarmentMotionState(currentMotionState);

    return () => {
      resetPoseState(boneBindingMap, poseRefs);
      resetTrackedGarmentMotionState(currentMotionState);
    };
  }, [boneBindingMap, fitProfile, garmentRootRef, poseRefs]);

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
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      poseFrameWidth,
      poseFrameHeight,
      delta,
    });
  });

  return null;
}
