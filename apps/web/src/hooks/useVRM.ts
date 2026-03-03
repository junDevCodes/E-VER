import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRM } from "@pixiv/three-vrm";

interface UseVRMReturn {
  vrm: VRM | null;
  loading: boolean;
  error: string | null;
}

/**
 * Loads a VRM model from a URL using GLTFLoader + VRMLoaderPlugin.
 * Returns the VRM instance for bone manipulation.
 */
export function useVRM(url: string | null): UseVRMReturn {
  const [vrm, setVrm] = useState<VRM | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef<GLTFLoader | null>(null);

  useEffect(() => {
    if (!url) {
      setVrm(null);
      return;
    }

    if (!loaderRef.current) {
      const loader = new GLTFLoader();
      loader.register((parser) => new VRMLoaderPlugin(parser));
      loaderRef.current = loader;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    loaderRef.current.load(
      url,
      (gltf) => {
        if (cancelled) return;
        const vrmInstance = gltf.userData["vrm"] as VRM | undefined;
        if (!vrmInstance) {
          setError("No VRM data found in model");
          setLoading(false);
          return;
        }

        // Rotate VRM to face camera (VRM default faces +Z, camera looks at -Z)
        vrmInstance.scene.rotation.y = Math.PI;

        // Make VRM invisible by default (we only use it for skeleton)
        vrmInstance.scene.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.visible = false;
          }
        });

        setVrm(vrmInstance);
        setLoading(false);
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load VRM model",
        );
        setLoading(false);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [url]);

  return { vrm, loading, error };
}
