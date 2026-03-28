import { useMemo } from "react";

import { useGLTF } from "@react-three/drei";
import type { VRM } from "@pixiv/three-vrm";
import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

import {
  createAvatarLoaderExtension,
  prepareAvatarScene,
  prepareNativeVRM,
} from "../avatar/avatarLoader";
import { createHumanoidBoneBindings } from "../avatar/humanoidBindings";
import {
  createVRMCompat,
  type VRMCompatHumanoid,
} from "../avatar/VRMCompat";
import type { GarmentBoneBindingMap } from "../garment/garmentFitProfile";

export interface UseAvatarVariantParams {
  url: string;
}

export interface UseAvatarVariantResult {
  scene: THREE.Group;
  humanoid: VRMCompatHumanoid;
  bones: GarmentBoneBindingMap;
}

function cloneAvatarScene(scene: THREE.Group): THREE.Group {
  const clonedScene = cloneSkeleton(scene) as THREE.Group;
  prepareAvatarScene(clonedScene);

  clonedScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) {
      return;
    }

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((material) => material.clone());
      return;
    }

    obj.material = obj.material.clone();
  });

  return clonedScene;
}

export function useAvatarVariant({
  url,
}: UseAvatarVariantParams): UseAvatarVariantResult {
  const extendAvatarLoader = useMemo(() => createAvatarLoaderExtension(url), [url]);
  const gltf = useGLTF(url, "/draco/", true, extendAvatarLoader);
  const vrm = (gltf.userData?.vrm as VRM) ?? null;
  const scene = useMemo(() => {
    if (vrm) {
      prepareNativeVRM(vrm);
      return vrm.scene as THREE.Group;
    }

    return cloneAvatarScene(gltf.scene as THREE.Group);
  }, [gltf.scene, vrm]);

  const humanoid = useMemo(() => createVRMCompat(scene, vrm), [scene, vrm]);
  const bones = useMemo(() => createHumanoidBoneBindings(humanoid), [humanoid]);

  return {
    scene,
    humanoid,
    bones,
  };
}
