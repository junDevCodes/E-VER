import { useCallback, useMemo, useState } from "react";
import {
  EverClient,
  type BodyPresetMatchRequest,
  type GarmentData,
} from "../api/EverClient";

export type GenerationStatus = "idle" | "uploading" | "processing" | "ready" | "error";

const DEFAULT_AVATAR_MATCH: BodyPresetMatchRequest = {
  gender: "female",
};

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

/**
 * Coordinates backend-backed model acquisition for the SDK demo flows.
 *
 * `generateAvatar` keeps the legacy call signature for compatibility, but the
 * backend currently exposes body preset matching rather than photo-based avatar
 * synthesis. Blob input therefore resolves to a default preset match.
 */
export function useEverGeneration(baseUrl?: string) {
  const client = useMemo(() => new EverClient(baseUrl ?? "/api/v1"), [baseUrl]);

  const [status, setStatus] = useState<GenerationStatus>("idle");
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generateAvatar = useCallback(
    async (input: Blob | BodyPresetMatchRequest = DEFAULT_AVATAR_MATCH) => {
      setStatus("processing");
      setError(null);

      try {
        const matchRequest =
          input instanceof Blob ? DEFAULT_AVATAR_MATCH : input;
        const preset = await client.matchBodyPreset(matchRequest);

        if (!preset.model_url) {
          throw new Error("Matched body preset does not have a 3D model URL.");
        }

        setResultUrl(preset.model_url);
        setStatus("ready");
        return preset.model_url;
      } catch (err) {
        const message = getErrorMessage(err, "Failed to load avatar model");
        setError(message);
        setStatus("error");
        throw err;
      }
    },
    [client],
  );

  const createGarment = useCallback(
    async (
      data: GarmentData,
      frontImage: Blob,
      backImage?: Blob,
      dimensions?: Record<string, unknown>,
    ): Promise<string> => {
      setStatus("uploading");
      setError(null);

      try {
        const garment = await client.createGarment(data);

        await client.uploadGarmentImage(garment.id, frontImage, "front");

        if (backImage) {
          await client.uploadGarmentImage(garment.id, backImage, "back");
        }

        setStatus("processing");
        await client.generateGarment3D(garment.id, {
          include_measurements: Boolean(dimensions),
          target_fit_types: ["regular"],
        });

        const resolvedGarment = await client.waitForGarmentModel(garment.id);
        const modelUrl = client.pickGarmentModelUrl(resolvedGarment);

        if (!modelUrl) {
          throw new Error("Backend did not return a garment 3D model URL.");
        }

        setResultUrl(modelUrl);
        setStatus("ready");
        return modelUrl;
      } catch (err) {
        const message = getErrorMessage(err, "Failed to generate garment");
        setError(message);
        setStatus("error");
        throw err;
      }
    },
    [client],
  );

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
    },
  };
}
