import type { VRM } from "@pixiv/three-vrm";
import { VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import * as THREE from "three";

const NATIVE_VRM_PREPARED_FLAG = "__nativeVRMPrepared";
type UseGLTFSignature = typeof import("@react-three/drei")["useGLTF"];
type AvatarLoader = Parameters<NonNullable<Parameters<UseGLTFSignature>[3]>>[0];
type AvatarLoaderParser = Parameters<Parameters<AvatarLoader["register"]>[0]>[0];
type AvatarLoaderPlugin = ReturnType<Parameters<AvatarLoader["register"]>[0]>;
type VRMPluginParser = ConstructorParameters<typeof VRMLoaderPlugin>[0];

export type AvatarAssetKind = "vrm" | "gltf";

function extractAssetPath(url: string): string {
  try {
    return new URL(url, "https://avatar.local").pathname;
  } catch {
    return url;
  }
}

export function isVRMAssetUrl(url: string): boolean {
  return extractAssetPath(url).toLowerCase().endsWith(".vrm");
}

export function getAvatarAssetKind(url: string): AvatarAssetKind {
  return isVRMAssetUrl(url) ? "vrm" : "gltf";
}

export function configureAvatarLoader(loader: AvatarLoader, url: string): void {
  if (!isVRMAssetUrl(url)) {
    return;
  }

  loader.register(
    (parser) =>
      new VRMLoaderPlugin(
        parser as AvatarLoaderParser as unknown as VRMPluginParser,
      ) as unknown as AvatarLoaderPlugin,
  );
}

export function createAvatarLoaderExtension(
  url: string,
): ((loader: AvatarLoader) => void) | undefined {
  if (!isVRMAssetUrl(url)) {
    return undefined;
  }

  return (loader: AvatarLoader) => {
    configureAvatarLoader(loader, url);
  };
}

export function prepareAvatarScene(scene: THREE.Object3D): void {
  scene.traverse((obj) => {
    obj.frustumCulled = false;
  });
}

export function prepareNativeVRM(vrm: VRM): void {
  const vrmSceneUserData = vrm.scene.userData as Record<string, unknown>;

  if (!vrmSceneUserData[NATIVE_VRM_PREPARED_FLAG]) {
    VRMUtils.rotateVRM0(vrm);
    vrmSceneUserData[NATIVE_VRM_PREPARED_FLAG] = true;
  }

  prepareAvatarScene(vrm.scene);
}
