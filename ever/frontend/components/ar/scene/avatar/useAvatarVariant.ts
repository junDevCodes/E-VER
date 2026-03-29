/**
 * 아바타 GLB/VRM 로딩 + VRM 호환 humanoid 준비.
 */
import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import type { VRM } from '@pixiv/three-vrm';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  createAvatarLoaderExtension,
  prepareAvatarScene,
  prepareNativeVRM,
} from '@/lib/ar/avatar/avatarLoader';
import { createHumanoidBoneBindings } from '@/lib/ar/avatar/humanoidBindings';
import { createVRMCompat, type VRMCompatHumanoid } from '@/lib/ar/avatar/VRMCompat';
import type { GarmentBoneBindingMap } from '@/lib/ar/garment/garmentInstance';

interface UseAvatarVariantParams {
  url: string;
}

interface UseAvatarVariantResult {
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

/** 아바타 GLB/VRM을 로드하고 VRM 호환 humanoid를 준비한다. */
export function useAvatarVariant({
  url,
}: UseAvatarVariantParams): UseAvatarVariantResult {
  const extendAvatarLoader = useMemo(() => createAvatarLoaderExtension(url), [url]);
  const gltf = useGLTF(url, '/draco/', true, extendAvatarLoader);
  const vrm = (gltf.userData?.vrm as VRM) ?? null;
  const scene = useMemo(
    () => {
      if (vrm) {
        prepareNativeVRM(vrm);
        return vrm.scene as THREE.Group;
      }

      return cloneAvatarScene(gltf.scene as THREE.Group);
    },
    [gltf.scene, vrm],
  );

  const humanoid = useMemo(() => createVRMCompat(scene, vrm), [scene, vrm]);
  const bones = useMemo(() => createHumanoidBoneBindings(humanoid), [humanoid]);

  return {
    scene,
    humanoid,
    bones,
  };
}
