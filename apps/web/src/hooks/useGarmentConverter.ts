import { useCallback } from "react";
import { useARStore } from "../stores/arStore";

const CONVERT_URL = "/api/convert-garment";

interface UseGarmentConverterReturn {
  convertGarment: (file: File) => Promise<void>;
  isConverting: boolean;
}

/**
 * Hook to handle garment file uploads.
 * - Image files: immediately set imageUrl + status "done" for 2D overlay
 * - GLB/GLTF files: load directly as 3D model
 * - Background: attempt backend 2D→3D conversion (non-blocking, optional)
 */
export function useGarmentConverter(): UseGarmentConverterReturn {
  const { garment, setGarmentGlbUrl, setConversionStatus, setGarmentImageUrl } =
    useARStore();

  const convertGarment = useCallback(
    async (file: File) => {
      // Create preview URL
      const imageUrl = URL.createObjectURL(file);
      setGarmentImageUrl(imageUrl);

      // If it's already a GLB, load directly
      if (file.name.endsWith(".glb") || file.name.endsWith(".gltf")) {
        const glbUrl = URL.createObjectURL(file);
        setGarmentGlbUrl(glbUrl);
        setConversionStatus("done");
        return;
      }

      // Image upload: immediately mark as done so 2D overlay works right away
      setConversionStatus("done");

      // Background: attempt backend 3D conversion (non-blocking)
      try {
        const formData = new FormData();
        formData.append("image", file);

        const response = await fetch(CONVERT_URL, {
          method: "POST",
          body: formData,
        });

        if (!response.ok) return;

        const glbBlob = await response.blob();
        const glbUrl = URL.createObjectURL(glbBlob);

        setGarmentGlbUrl(glbUrl);
      } catch {
        // Backend unavailable — 2D overlay continues working
      }
    },
    [setGarmentImageUrl, setGarmentGlbUrl, setConversionStatus],
  );

  return {
    convertGarment,
    isConverting: garment.conversionStatus === "converting",
  };
}
