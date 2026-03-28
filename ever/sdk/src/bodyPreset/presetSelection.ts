import { EverClient } from "../api/EverClient";
import type { BodyPreset } from "../api/EverClient";
import type { BodyMeasurements } from "../types/measurement";
import type {
  BodyPresetGender,
  BodyPresetMatchRequest,
  BodyPresetSelection,
  BodyPresetSummary,
} from "../types/bodyPreset";

const DEFAULT_SIZE_BAND = "M";
export const DEFAULT_MALE_BODY_PRESET_ID = "male-m-balanced-balanced";
export const DEFAULT_FEMALE_BODY_PRESET_ID = "female-m-balanced-balanced";
export const LEGACY_RIGGED_BODY_PRESET_ID = "rigged_avatar";

function resolveSdkAssetUrl(
  client: EverClient,
  assetPath?: string | null,
): string {
  if (!assetPath) {
    return "";
  }

  if (/^https?:\/\//.test(assetPath)) {
    return assetPath;
  }

  const normalizedPath = assetPath.startsWith("/") ? assetPath : `/${assetPath}`;
  if (normalizedPath.startsWith("/assets/") || normalizedPath.startsWith("/static/")) {
    return normalizedPath;
  }

  return client.resolveAssetUrl(normalizedPath) ?? normalizedPath;
}

export function normalizeBodyPresetGender(value?: string | null): BodyPresetGender {
  return value === "female" ? "female" : "male";
}

export function buildBodyPresetAssetUrl(
  presetId: string,
  options: {
    renderMode?: "rigged_avatar" | "preset-native";
    legacyPresetId?: string;
  } = {},
): string {
  const renderMode = options.renderMode ?? "rigged_avatar";
  const legacyPresetId = options.legacyPresetId ?? LEGACY_RIGGED_BODY_PRESET_ID;
  const legacyRiggedAssetUrl = `/assets/body-presets/${legacyPresetId}.glb`;

  if (presetId === legacyPresetId || renderMode !== "preset-native") {
    return legacyRiggedAssetUrl;
  }

  return `/assets/body-presets/archive/${presetId}.glb`;
}

export function getDefaultBodyPresetId(gender: BodyPresetGender): string {
  return gender === "female"
    ? DEFAULT_FEMALE_BODY_PRESET_ID
    : DEFAULT_MALE_BODY_PRESET_ID;
}

export function toBodyPresetSummary(
  preset: BodyPreset,
  client: EverClient,
): BodyPresetSummary {
  return {
    id: preset.id,
    presetId: preset.preset_id,
    baseGender: normalizeBodyPresetGender(preset.base_gender),
    sizeBand: preset.size_band,
    upperBodySilhouette: preset.upper_body_silhouette,
    torsoOrPelvisProfile: preset.torso_or_pelvis_profile,
    modelUrl: resolveSdkAssetUrl(client, preset.model_url),
    heightCm: preset.height_cm ?? null,
    chestCm: preset.chest_cm ?? null,
    waistCm: preset.waist_cm ?? null,
    hipCm: preset.hip_cm ?? null,
    shoulderWidthCm: preset.shoulder_width_cm ?? null,
    armLengthCm: preset.arm_length_cm ?? null,
    inseamCm: preset.inseam_cm ?? null,
    torsoLengthCm: preset.torso_length_cm ?? null,
    neckToHipCm: preset.neck_to_hip_cm ?? null,
  };
}

export function ensureBodyPresetModelUrl(
  preset: BodyPresetSummary,
  options: {
    renderMode?: "rigged_avatar" | "preset-native";
    legacyPresetId?: string;
  } = {},
): BodyPresetSummary {
  return {
    ...preset,
    modelUrl: preset.modelUrl || buildBodyPresetAssetUrl(preset.presetId, options),
  };
}

export function pickDefaultBodyPreset(
  presets: BodyPresetSummary[],
  options: {
    renderMode?: "rigged_avatar" | "preset-native";
    legacyPresetId?: string;
  } = {},
): BodyPresetSummary | null {
  if (presets.length === 0) {
    return null;
  }

  const preferredMedium = presets.find((preset) => preset.sizeBand === DEFAULT_SIZE_BAND);
  if (preferredMedium) {
    return ensureBodyPresetModelUrl(preferredMedium, options);
  }

  return ensureBodyPresetModelUrl(presets[Math.floor(presets.length / 2)], options);
}

export function createFallbackBodyPresetSelection(
  gender: BodyPresetGender,
  options: {
    renderMode?: "rigged_avatar" | "preset-native";
    legacyPresetId?: string;
  } = {},
): BodyPresetSelection {
  const presetId = getDefaultBodyPresetId(gender);

  return {
    id: null,
    presetId,
    label: `${gender === "female" ? "여성" : "남성"} 기본 ${DEFAULT_SIZE_BAND}`,
    modelUrl: buildBodyPresetAssetUrl(presetId, options),
    gender,
    source: "fallback",
    taxonomy: {
      sizeBand: DEFAULT_SIZE_BAND,
      upperBodySilhouette: "balanced",
      torsoOrPelvisProfile: "balanced",
    },
    metrics: {
      heightCm: null,
      chestCm: null,
      waistCm: null,
      hipCm: null,
      shoulderWidthCm: null,
      armLengthCm: null,
      inseamCm: null,
      torsoLengthCm: null,
      neckToHipCm: null,
    },
  };
}

export function toBodyPresetSelection(
  preset: BodyPresetSummary,
  source: BodyPresetSelection["source"],
  options: {
    renderMode?: "rigged_avatar" | "preset-native";
    legacyPresetId?: string;
  } = {},
): BodyPresetSelection {
  const normalizedPreset = ensureBodyPresetModelUrl(preset, options);
  return {
    id: normalizedPreset.id,
    presetId: normalizedPreset.presetId,
    label: `${normalizedPreset.baseGender === "female" ? "여성" : "남성"} ${normalizedPreset.sizeBand}`,
    modelUrl: normalizedPreset.modelUrl,
    gender: normalizedPreset.baseGender,
    source,
    taxonomy: {
      sizeBand: normalizedPreset.sizeBand,
      upperBodySilhouette: normalizedPreset.upperBodySilhouette,
      torsoOrPelvisProfile: normalizedPreset.torsoOrPelvisProfile,
    },
    metrics: {
      heightCm: normalizedPreset.heightCm,
      chestCm: normalizedPreset.chestCm,
      waistCm: normalizedPreset.waistCm,
      hipCm: normalizedPreset.hipCm,
      shoulderWidthCm: normalizedPreset.shoulderWidthCm,
      armLengthCm: normalizedPreset.armLengthCm,
      inseamCm: normalizedPreset.inseamCm,
      torsoLengthCm: normalizedPreset.torsoLengthCm,
      neckToHipCm: normalizedPreset.neckToHipCm,
    },
  };
}

export function buildBodyPresetMatchRequest(
  measurements: BodyMeasurements,
  gender: BodyPresetGender,
): BodyPresetMatchRequest {
  const payload: BodyPresetMatchRequest = { gender };

  if (Number.isFinite(measurements.heightCm)) {
    payload.height_cm = measurements.heightCm;
  }
  if (measurements.chestCircumferenceCm !== null) {
    payload.chest_cm = measurements.chestCircumferenceCm;
  }
  if (measurements.waistCircumferenceCm !== null) {
    payload.waist_cm = measurements.waistCircumferenceCm;
  }
  if (measurements.shoulderWidthCm !== null) {
    payload.shoulder_width_cm = measurements.shoulderWidthCm;
  }

  return payload;
}
