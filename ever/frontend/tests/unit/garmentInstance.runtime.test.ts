import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";

describe("garmentInstance runtime skinning", () => {
  it("일반 메시에 런타임 스키닝을 적용해야 한다", async () => {
    vi.resetModules();
    vi.doMock("@/lib/ar/rigging/simpleSkinning", () => ({
      createSimpleSkinning: (mesh: THREE.Mesh) => {
        const skinned = new THREE.SkinnedMesh(mesh.geometry, mesh.material);
        const bone = new THREE.Bone();
        bone.name = "RightUpperArm";
        skinned.add(bone);
        skinned.bind(new THREE.Skeleton([bone]));
        return skinned;
      },
    }));

    const { createGarmentInstance } = await import("@/lib/ar/garment/garmentInstance");
    const scene = new THREE.Group();
    scene.add(
      new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()),
    );

    const instance = createGarmentInstance(scene, {
      enableRuntimeBoneFallback: true,
    });

    expect(instance.skinnedMeshes).toHaveLength(1);
    expect(instance.bones.get("RightUpperArm")).toHaveLength(1);

    vi.doUnmock("@/lib/ar/rigging/simpleSkinning");
    vi.resetModules();
  });

  it("정점 수가 많아도 런타임 스키닝 경로를 유지해야 한다", async () => {
    vi.resetModules();
    const createSimpleSkinning = vi.fn((mesh: THREE.Mesh) => {
      const skinned = new THREE.SkinnedMesh(mesh.geometry, mesh.material);
      const bone = new THREE.Bone();
      bone.name = "Chest";
      skinned.add(bone);
      skinned.bind(new THREE.Skeleton([bone]));
      return skinned;
    });

    vi.doMock("@/lib/ar/rigging/simpleSkinning", () => ({
      createSimpleSkinning,
    }));

    const { createGarmentInstance } = await import("@/lib/ar/garment/garmentInstance");
    const scene = new THREE.Group();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(new Float32Array(300001 * 3), 3),
    );
    scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));

    const instance = createGarmentInstance(scene, {
      enableRuntimeBoneFallback: true,
    });

    expect(createSimpleSkinning).toHaveBeenCalledTimes(1);
    expect(instance.skinnedMeshes).toHaveLength(1);
    expect(instance.bones.get("Chest")).toHaveLength(1);

    vi.doUnmock("@/lib/ar/rigging/simpleSkinning");
    vi.resetModules();
  });
});
