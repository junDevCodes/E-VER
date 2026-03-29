import { describe, expect, it, vi } from 'vitest';
import { VRMUtils } from '@pixiv/three-vrm';
import * as THREE from 'three';
import {
  configureAvatarLoader,
  createAvatarLoaderExtension,
  getAvatarAssetKind,
  isVRMAssetUrl,
  prepareNativeVRM,
} from '@/lib/ar/avatar/avatarLoader';

describe('avatarLoader', () => {
  it('URL 확장자 기준으로 VRM 자산을 판별해야 한다', () => {
    expect(isVRMAssetUrl('/assets/avatar.vrm')).toBe(true);
    expect(isVRMAssetUrl('/assets/avatar.VRM?version=2#preview')).toBe(true);
    expect(isVRMAssetUrl('/assets/avatar.glb')).toBe(false);
    expect(getAvatarAssetKind('/assets/avatar.glb')).toBe('gltf');
    expect(getAvatarAssetKind('/assets/avatar.vrm')).toBe('vrm');
  });

  it('VRM 자산일 때만 loader 확장을 생성해야 한다', () => {
    const vrmExtension = createAvatarLoaderExtension('/assets/avatar.vrm');
    const glbExtension = createAvatarLoaderExtension('/assets/avatar.glb');

    expect(typeof vrmExtension).toBe('function');
    expect(glbExtension).toBeUndefined();
  });

  it('VRM 자산일 때만 GLTFLoader에 VRM 플러그인을 등록해야 한다', () => {
    const register = vi.fn();
    const vrmLoader = { register } as unknown as {
      register: (callback: unknown) => void;
    };
    const glbLoader = { register } as unknown as {
      register: (callback: unknown) => void;
    };

    configureAvatarLoader(vrmLoader as never, '/assets/avatar.vrm');
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenLastCalledWith(expect.any(Function));

    configureAvatarLoader(glbLoader as never, '/assets/avatar.glb');
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('true VRM 초기화는 rotateVRM0를 한 번만 적용해야 한다', () => {
    const rotateSpy = vi.spyOn(VRMUtils, 'rotateVRM0').mockImplementation(() => {});
    const scene = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial(),
    );
    scene.add(mesh);

    const vrm = {
      scene,
    } as unknown as Parameters<typeof prepareNativeVRM>[0];

    prepareNativeVRM(vrm);
    prepareNativeVRM(vrm);

    expect(rotateSpy).toHaveBeenCalledTimes(1);
    expect(scene.userData.__nativeVRMPrepared).toBe(true);
    expect(scene.frustumCulled).toBe(false);
    expect(mesh.frustumCulled).toBe(false);

    rotateSpy.mockRestore();
  });
});
