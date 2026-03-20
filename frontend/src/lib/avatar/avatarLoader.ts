import type { VRM } from '@pixiv/three-vrm';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import * as THREE from 'three';

const NATIVE_VRM_PREPARED_FLAG = '__nativeVRMPrepared';
type UseGLTFSignature = typeof import('@react-three/drei')['useGLTF'];
type AvatarLoader = Parameters<NonNullable<Parameters<UseGLTFSignature>[3]>>[0];
type AvatarLoaderParser = Parameters<Parameters<AvatarLoader['register']>[0]>[0];
type AvatarLoaderPlugin = ReturnType<Parameters<AvatarLoader['register']>[0]>;
type VRMPluginParser = ConstructorParameters<typeof VRMLoaderPlugin>[0];

export type AvatarAssetKind = 'vrm' | 'gltf';

function extractAssetPath(url: string): string {
  try {
    return new URL(url, 'https://avatar.local').pathname;
  } catch {
    return url;
  }
}

/** 아바타 URL이 true VRM 자산인지 판별한다. */
export function isVRMAssetUrl(url: string): boolean {
  return extractAssetPath(url).toLowerCase().endsWith('.vrm');
}

/** 아바타 자산 종류를 판별한다. */
export function getAvatarAssetKind(url: string): AvatarAssetKind {
  return isVRMAssetUrl(url) ? 'vrm' : 'gltf';
}

/** VRM 자산일 때만 GLTFLoader에 VRM 플러그인을 등록한다. */
export function configureAvatarLoader(loader: AvatarLoader, url: string): void {
  if (!isVRMAssetUrl(url)) {
    return;
  }

  loader.register((parser) =>
    // three-stdlib의 GLTF 타입과 three-vrm이 참조하는 GLTF 타입이 달라
    // 확장 플러그인만 브리지 캐스트로 연결한다.
    new VRMLoaderPlugin(
      parser as AvatarLoaderParser as unknown as VRMPluginParser,
    ) as unknown as AvatarLoaderPlugin,
  );
}

/** useGLTF 확장 훅에서 재사용할 loader 확장 함수를 생성한다. */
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

/** 아바타 씬 전체에 공통 렌더 상태를 적용한다. */
export function prepareAvatarScene(scene: THREE.Object3D): void {
  scene.traverse((obj) => {
    obj.frustumCulled = false;
  });
}

/** true VRM 자산에 필요한 회전/렌더 초기화를 한 번만 적용한다. */
export function prepareNativeVRM(vrm: VRM): void {
  const vrmSceneUserData = vrm.scene.userData as Record<string, unknown>;

  if (!vrmSceneUserData[NATIVE_VRM_PREPARED_FLAG]) {
    VRMUtils.rotateVRM0(vrm);
    vrmSceneUserData[NATIVE_VRM_PREPARED_FLAG] = true;
  }

  prepareAvatarScene(vrm.scene);
}
