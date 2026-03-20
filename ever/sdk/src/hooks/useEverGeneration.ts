import { useState, useCallback, useMemo } from "react";
import { EverClient } from "../api/EverClient";
import type { GarmentData, GarmentStatus } from "../api/EverClient";

export type GenerationStatus = "idle" | "uploading" | "processing" | "ready" | "error";

export function useEverGeneration(baseUrl?: string) {
  const client = useMemo(() => new EverClient(baseUrl), [baseUrl]);
  
  const [status, setStatus] = useState<GenerationStatus>("idle");
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Full flow for generating an avatar from a photo blob.
   */
  const generateAvatar = useCallback(async (photo: Blob) => {
    setStatus("processing");
    setError(null);
    try {
      const response = await client.generateAvatar(photo);
      setResultUrl(response.avatar_url);
      setStatus("ready");
      return response.avatar_url;
    } catch (err: any) {
      setError(err.message || "Failed to generate avatar");
      setStatus("error");
      throw err;
    }
  }, [client]);

  /**
   * Full flow for generating a garment GLB.
   */
  const createGarment = useCallback(async (
    data: GarmentData, 
    frontImage: Blob, 
    backImage?: Blob,
    dimensions?: any
  ): Promise<string> => {
    setStatus("uploading");
    setError(null);
    try {
      // 1. Register
      const { id } = await client.registerGarment(data);
      
      // 2. Upload Front (Required)
      await client.uploadGarmentImage(id, frontImage, "front");
      
      // 3. Upload Back (Optional)
      if (backImage) {
        await client.uploadGarmentImage(id, backImage, "back");
      }

      // 4. Trigger Generation
      setStatus("processing");
      await client.generateGarment3D(id, dimensions);

      // 5. Poll for results (Promisified polling)
      return new Promise<string>((resolve, reject) => {
        const poll = async () => {
          try {
            const res: GarmentStatus = await client.getGarmentStatus(id);
            if (res.asset_status === "ready" && res.model_url) {
              setResultUrl(res.model_url);
              setStatus("ready");
              resolve(res.model_url);
            } else if (res.asset_status === "failed") {
              reject(new Error(res.error_message || "Generation failed on backend"));
            } else {
              // Poll every 2 seconds
              setTimeout(poll, 2000);
            }
          } catch (err) {
            reject(err);
          }
        };
        poll();
      });
    } catch (err: any) {
      setError(err.message || "Failed to generate garment");
      setStatus("error");
      throw err;
    }
  }, [client]);

  return {
    status,
    resultUrl,
    error,
    generateAvatar,
    createGarment,
    reset: () => {
      setStatus("idle");
      setResultUrl(null);
      setError(null);
    }
  };
}
