import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { VRM } from "@pixiv/three-vrm";

interface UseGarmentBindingReturn {
  garmentScene: THREE.Group | null;
  loading: boolean;
  error: string | null;
}

/**
 * Loads a rigged GLB garment and binds its skeleton to the VRM skeleton.
 *
 * The backend produces a GLB with SkinnedMesh whose bones are named
 * to match VRM humanoid bone names. This hook:
 * 1. Loads the GLB
 * 2. Finds SkinnedMesh objects
 * 3. Rebinds their skeletons to use the VRM's actual bone nodes
 */
export function useGarmentBinding(
  glbUrl: string | null,
  vrm: VRM | null,
): UseGarmentBindingReturn {
  const [garmentScene, setGarmentScene] = useState<THREE.Group | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(new GLTFLoader());

  useEffect(() => {
    if (!glbUrl) {
      setGarmentScene(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    loaderRef.current.load(
      glbUrl,
      (gltf) => {
        if (cancelled) return;

        const scene = gltf.scene;

        // If we have a VRM, rebind garment skeleton to VRM bones
        if (vrm) {
          rebindToVRM(scene, vrm);
        }

        setGarmentScene(scene);
        setLoading(false);
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load garment GLB",
        );
        setLoading(false);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [glbUrl, vrm]);

  return { garmentScene, loading, error };
}

/**
 * Rebind all SkinnedMesh objects in the garment to use VRM skeleton bones.
 * The garment's bone names should match VRM humanoid bone names.
 */
function rebindToVRM(scene: THREE.Group, vrm: VRM): void {
  // Build a map of VRM bone names → actual Three.js bone objects
  const vrmBoneMap = new Map<string, THREE.Bone>();

  vrm.scene.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      vrmBoneMap.set(obj.name, obj);
    }
  });

  scene.traverse((child) => {
    if (!(child instanceof THREE.SkinnedMesh)) return;

    const skinnedMesh = child;
    const oldSkeleton = skinnedMesh.skeleton;

    if (!oldSkeleton || oldSkeleton.bones.length === 0) return;

    // Try to match each garment bone to a VRM bone by name
    const newBones: THREE.Bone[] = [];
    const newInverses: THREE.Matrix4[] = [];
    let matched = 0;

    for (let i = 0; i < oldSkeleton.bones.length; i++) {
      const oldBone = oldSkeleton.bones[i]!;
      const vrmBone = vrmBoneMap.get(oldBone.name);

      if (vrmBone) {
        newBones.push(vrmBone);
        // Recompute inverse bind matrix from VRM bone's world position
        const inv = new THREE.Matrix4();
        inv.copy(vrmBone.matrixWorld).invert();
        newInverses.push(inv);
        matched++;
      } else {
        // Keep original bone if no match found
        newBones.push(oldBone);
        newInverses.push(
          oldSkeleton.boneInverses[i] ?? new THREE.Matrix4(),
        );
      }
    }

    if (matched > 0) {
      // Create new skeleton with VRM bones
      const newSkeleton = new THREE.Skeleton(newBones, newInverses);
      skinnedMesh.bind(newSkeleton);
    }
  });
}
