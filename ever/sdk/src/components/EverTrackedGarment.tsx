"use client";

import { useEffect, useMemo, useRef } from "react";

import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import type { PoseLandmarkLike } from "../types/pose";
import type { GarmentRenderAdjustment } from "../types/garment";
import type { GarmentScaleParams } from "../types/measurement";
import {
  computeGarmentFitProfile,
  type GarmentFitProfile,
} from "../garment/garmentFitProfile";
import { useAvatarVariant } from "../hooks/useAvatarVariant";
import { TrackedGarmentPoseDriver } from "./TrackedGarmentPoseDriver";

export interface GarmentLoadState {
  loaded: boolean;
  error: string | null;
}

export interface EverTrackedGarmentProps {
  url: string;
  landmarks: PoseLandmarkLike[] | null;
  worldLandmarks: PoseLandmarkLike[] | null;
  poseFrameWidth: number;
  poseFrameHeight: number;
  garmentScale?: GarmentScaleParams | null;
  renderAdjustment?: GarmentRenderAdjustment | null;
  debugMaterials?: boolean;
  onLoadStateChange?: (state: GarmentLoadState) => void;
}

function toNormalizedLandmarks(
  landmarks: PoseLandmarkLike[] | null,
): NormalizedLandmark[] | null {
  if (!landmarks) {
    return null;
  }

  return landmarks.map((landmark) => ({
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: typeof landmark.visibility === "number" ? landmark.visibility : 0,
  }));
}

export function EverTrackedGarment({
  url,
  landmarks,
  worldLandmarks,
  poseFrameWidth,
  poseFrameHeight,
  garmentScale = null,
  renderAdjustment = null,
  debugMaterials = false,
  onLoadStateChange,
}: EverTrackedGarmentProps) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const { scene: clothingScene, bones: clothingBones } = useAvatarVariant({
    url,
  });
  const normalizedLandmarks = useMemo(
    () => toNormalizedLandmarks(landmarks),
    [landmarks],
  );
  const normalizedWorldLandmarks = useMemo(
    () => toNormalizedLandmarks(worldLandmarks),
    [worldLandmarks],
  );

  const fitProfile = useMemo<GarmentFitProfile>(() => {
    clothingScene.updateMatrixWorld(true);
    return computeGarmentFitProfile(clothingScene, clothingBones, 1);
  }, [clothingBones, clothingScene]);

  useEffect(() => {
    clothingScene.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) {
        return;
      }

      if (child.name.startsWith("Collision")) {
        child.visible = false;
        return;
      }

      child.visible = true;
      const materials = Array.isArray(child.material) ? child.material : [child.material];

      materials.forEach((material) => {
        if (!("opacity" in material)) {
          return;
        }

        if (debugMaterials) {
          material.transparent = true;
          material.opacity = 0.34;
          material.depthWrite = false;
          material.side = THREE.DoubleSide;
        } else {
          material.transparent = false;
          material.opacity = 1;
          material.depthWrite = true;
          material.side = THREE.FrontSide;
        }

        material.needsUpdate = true;
      });
    });
  }, [clothingScene, debugMaterials]);

  useEffect(() => {
    onLoadStateChange?.({ loaded: true, error: null });

    return () => {
      onLoadStateChange?.({ loaded: false, error: null });
    };
  }, [onLoadStateChange, url]);

  return (
    <group ref={rootGroupRef}>
      <primitive object={clothingScene} />
      <TrackedGarmentPoseDriver
        garmentRootRef={rootGroupRef}
        boneBindingMap={clothingBones}
        fitProfile={fitProfile}
        garmentScale={garmentScale}
        renderAdjustment={renderAdjustment}
        landmarks={normalizedLandmarks}
        worldLandmarks={normalizedWorldLandmarks}
        poseFrameWidth={poseFrameWidth}
        poseFrameHeight={poseFrameHeight}
      />
    </group>
  );
}
