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

      // Image upload: show 2D overlay immediately, start 3D conversion in background
      setConversionStatus("converting");

      // Background: attempt backend 3D conversion
      try {
        console.log("[garment] Starting 3D conversion via backend...");
        const formData = new FormData();
        formData.append("image", file);

        const response = await fetch(CONVERT_URL, {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          console.warn("[garment] Backend returned", response.status);
          setConversionStatus("done");
          return;
        }

        const glbBlob = await response.blob();
        console.log("[garment] GLB received:", glbBlob.size, "bytes");
        const glbUrl = URL.createObjectURL(glbBlob);

        setGarmentGlbUrl(glbUrl);
        setConversionStatus("done");
      } catch (err) {
        console.warn("[garment] Backend unavailable, using 2D overlay:", err);
        setConversionStatus("done");
      }
    },
    [setGarmentImageUrl, setGarmentGlbUrl, setConversionStatus],
  );

  return {
    convertGarment,
    isConverting: garment.conversionStatus === "converting",
  };
}
